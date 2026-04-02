import { createReadStream, existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Readable } from 'node:stream'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rendererDir = path.resolve(__dirname, '../release/app/dist/renderer')
const approvedCatalogPath = path.resolve(__dirname, '../src/shared/chatbridge/approvedCatalogSnapshots.json')
const port = Number.parseInt(process.env.PORT || '3000', 10)

await loadLocalEnv()

const openRouterBaseUrl = normalizeOpenRouterBaseUrl(
  (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/$/, ''),
)
const openRouterKey = process.env.OPENROUTER_API_KEY || ''
const openRouterSiteName = process.env.OPENROUTER_SITE_NAME || 'ChatBridge'
const firebaseApiKey = process.env.FIREBASE_API_KEY || ''
const firebaseAuthDomain = process.env.FIREBASE_AUTH_DOMAIN || ''
const firebaseProjectId = process.env.FIREBASE_PROJECT_ID || ''
const firebaseStorageBucket = process.env.FIREBASE_STORAGE_BUCKET || ''
const firebaseMessagingSenderId = process.env.FIREBASE_MESSAGING_SENDER_ID || ''
const firebaseAppId = process.env.FIREBASE_APP_ID || ''
const googleClientId = process.env.GOOGLE_CLIENT_ID || ''
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET || ''
const googleRedirectUri = process.env.GOOGLE_OAUTH_REDIRECT_URI || ''
const cookieSecret = process.env.CHATBRIDGE_COOKIE_SECRET || googleClientSecret || openRouterKey || 'chatbridge-dev-secret'
const cookieKey = createHash('sha256').update(cookieSecret).digest()

const GOOGLE_SCOPES = ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/calendar.events']
const SHELL_SESSION_COOKIE = 'chatbridge_shell_session'
const GOOGLE_STATE_COOKIE = 'chatbridge_google_oauth_state'
const GOOGLE_TOKEN_COOKIE = 'chatbridge_google_tokens'

const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
}

async function loadLocalEnv() {
  const envPaths = [
    path.resolve(__dirname, '../.env.local'),
    path.resolve(__dirname, '../.env'),
  ]

  if (!envPaths.some((envPath) => existsSync(envPath))) {
    return
  }

  try {
    const dotenv = await import('dotenv')
    for (const envPath of envPaths) {
      if (existsSync(envPath)) {
        dotenv.config({ path: envPath, override: false })
      }
    }
  } catch (error) {
    console.warn('[web-server] dotenv unavailable, skipping local env file loading', error)
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

function sendHtml(res, statusCode, html) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
    'Cache-Control': 'no-store',
  })
  res.end(html)
}

function normalizeOpenRouterBaseUrl(value) {
  if (value === 'https://openrouter.ai') {
    return 'https://openrouter.ai/api/v1'
  }

  if (value === 'https://openrouter.ai/api') {
    return 'https://openrouter.ai/api/v1'
  }

  return value
}

function stripLeadingSlash(value) {
  return value.replace(/^\/+/, '')
}

function base64UrlEncode(buffer) {
  return Buffer.from(buffer)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function base64UrlDecode(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4))
  return Buffer.from(normalized + padding, 'base64')
}

function encryptJson(value) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', cookieKey, iv)
  const plaintext = Buffer.from(JSON.stringify(value), 'utf8')
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()
  return base64UrlEncode(Buffer.concat([iv, tag, encrypted]))
}

function decryptJson(value) {
  const payload = base64UrlDecode(value)
  const iv = payload.subarray(0, 12)
  const tag = payload.subarray(12, 28)
  const encrypted = payload.subarray(28)
  const decipher = createDecipheriv('aes-256-gcm', cookieKey, iv)
  decipher.setAuthTag(tag)
  const plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
  return JSON.parse(plaintext)
}

function decodeJwtPayload(token) {
  const parts = token.split('.')
  if (parts.length < 2) {
    return null
  }

  try {
    return JSON.parse(base64UrlDecode(parts[1]).toString('utf8'))
  } catch {
    return null
  }
}

function parseCookies(req) {
  const header = req.headers.cookie
  if (!header) {
    return {}
  }

  return Object.fromEntries(
    header.split(';').map((entry) => {
      const [rawKey, ...rest] = entry.trim().split('=')
      return [rawKey, decodeURIComponent(rest.join('='))]
    })
  )
}

function isSecureRequest(req) {
  const forwardedProto = req.headers['x-forwarded-proto']
  if (typeof forwardedProto === 'string') {
    return forwardedProto.split(',')[0].trim() === 'https'
  }
  const host = req.headers.host || ''
  return !/^localhost(?::\d+)?$/.test(host) && !/^127\.0\.0\.1(?::\d+)?$/.test(host)
}

function getRequestOrigin(req) {
  const protocol = isSecureRequest(req) ? 'https' : 'http'
  return `${protocol}://${req.headers.host || 'localhost'}`
}

function serializeCookie(name, value, req, overrides = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`]
  const secure = overrides.secure ?? isSecureRequest(req)
  const sameSite = overrides.sameSite || 'Lax'
  const pathName = overrides.path || '/'
  parts.push(`Path=${pathName}`)
  parts.push(`SameSite=${sameSite}`)
  if (overrides.httpOnly !== false) {
    parts.push('HttpOnly')
  }
  if (secure) {
    parts.push('Secure')
  }
  if (overrides.maxAge !== undefined) {
    parts.push(`Max-Age=${overrides.maxAge}`)
  }
  return parts.join('; ')
}

function appendSetCookie(res, cookieValue) {
  const existing = res.getHeader('Set-Cookie')
  if (!existing) {
    res.setHeader('Set-Cookie', cookieValue)
    return
  }
  if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieValue])
    return
  }
  res.setHeader('Set-Cookie', [existing, cookieValue])
}

function clearCookie(res, req, name) {
  appendSetCookie(res, serializeCookie(name, '', req, { maxAge: 0 }))
}

function getEncryptedCookie(req, name) {
  const cookies = parseCookies(req)
  const value = cookies[name]
  if (!value) {
    return null
  }
  try {
    return decryptJson(value)
  } catch {
    return null
  }
}

function setEncryptedCookie(res, req, name, value, maxAgeSeconds, overrides = {}) {
  const encoded = encryptJson(value)
  appendSetCookie(
    res,
    serializeCookie(name, encoded, req, {
      maxAge: maxAgeSeconds,
      ...overrides,
    })
  )
}

function isAllowedPluginOrigin(origin) {
  if (!origin) {
    return false
  }
  try {
    const url = new URL(origin)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return false
    }
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
      return true
    }
    return url.hostname.endsWith('.up.railway.app')
  } catch {
    return false
  }
}

function applyCors(req, res) {
  const origin = req.headers.origin
  if (!origin || !isAllowedPluginOrigin(origin)) {
    return false
  }
  res.setHeader('Access-Control-Allow-Origin', origin)
  res.setHeader('Access-Control-Allow-Credentials', 'true')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  return true
}

async function fetchGoogleToken(params) {
  const body = new URLSearchParams(params)
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  })

  if (!response.ok) {
    const text = await response.text()
    throw new Error(`Google token exchange failed: ${response.status} ${text}`)
  }

  return response.json()
}

async function refreshGoogleAccessToken(refreshToken) {
  const tokenResponse = await fetchGoogleToken({
    client_id: googleClientId,
    client_secret: googleClientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  })

  if (!tokenResponse.access_token) {
    throw new Error('Google refresh token response did not include an access token')
  }

  return tokenResponse
}

async function verifyFirebaseIdToken(idToken) {
  if (!firebaseApiKey || !firebaseProjectId) {
    throw new Error('Firebase shell sign-in is not configured on the platform')
  }

  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseApiKey}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ idToken }),
  })

  if (!response.ok) {
    const text = await response.text()
    throw new Error(`Firebase session verification failed: ${response.status} ${text}`)
  }

  const payload = await response.json()
  const user = payload.users?.[0]

  if (!user?.localId) {
    throw new Error('Firebase session verification did not return a user')
  }

  return {
    uid: user.localId,
    email: user.email || null,
    displayName: user.displayName || null,
    photoURL: user.photoUrl || null,
    projectId: firebaseProjectId,
  }
}

function getShellSession(req) {
  const session = getEncryptedCookie(req, SHELL_SESSION_COOKIE)
  if (!session?.uid) {
    return null
  }
  return session
}

function requireShellSession(req, res) {
  const session = getShellSession(req)
  if (!session) {
    sendJson(res, 401, { error: 'Sign in to ChatBridge first' })
    return null
  }
  return session
}

async function handleShellSession(req, res) {
  if (req.method === 'DELETE') {
    clearCookie(res, req, SHELL_SESSION_COOKIE)
    clearCookie(res, req, GOOGLE_STATE_COOKIE)
    clearCookie(res, req, GOOGLE_TOKEN_COOKIE)
    return sendJson(res, 200, { ok: true, signedIn: false })
  }

  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST,DELETE' })
    res.end()
    return
  }

  const requestBody = await readRequestBody(req)
  let payload
  try {
    payload = requestBody.length ? JSON.parse(requestBody.toString('utf8')) : {}
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON body' })
  }

  if (typeof payload.idToken !== 'string' || !payload.idToken) {
    return sendJson(res, 400, { error: 'Missing Firebase ID token' })
  }

  try {
    const user = await verifyFirebaseIdToken(payload.idToken)
    setEncryptedCookie(
      res,
      req,
      SHELL_SESSION_COOKIE,
      {
        ...user,
        connectedAt: Date.now(),
      },
      60 * 60 * 24 * 7
    )

    return sendJson(res, 200, {
      ok: true,
      signedIn: true,
      user: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
      },
    })
  } catch (error) {
    console.error('[shell-auth] session sync failed', error)
    clearCookie(res, req, SHELL_SESSION_COOKIE)
    return sendJson(res, 401, {
      error: error instanceof Error ? error.message : 'Failed to verify Firebase session',
    })
  }
}

async function handleShellSessionStatus(req, res) {
  const session = getShellSession(req)
  if (!session) {
    return sendJson(res, 200, { signedIn: false })
  }

  return sendJson(res, 200, {
    signedIn: true,
    user: {
      uid: session.uid,
      email: session.email || null,
      displayName: session.displayName || null,
      photoURL: session.photoURL || null,
    },
  })
}

function handlePublicConfig(_req, res) {
  const firebaseConfigured = Boolean(
    firebaseApiKey &&
      firebaseAuthDomain &&
      firebaseProjectId &&
      firebaseStorageBucket &&
      firebaseMessagingSenderId &&
      firebaseAppId
  )

  return sendJson(res, 200, {
    firebase: firebaseConfigured
      ? {
          apiKey: firebaseApiKey,
          authDomain: firebaseAuthDomain,
          projectId: firebaseProjectId,
          storageBucket: firebaseStorageBucket,
          messagingSenderId: firebaseMessagingSenderId,
          appId: firebaseAppId,
        }
      : null,
  })
}

function getSavedLoginProviders(req) {
  const googleTokens = getEncryptedCookie(req, GOOGLE_TOKEN_COOKIE)
  const googleConfigured = isGooglePlatformConfigured()
  const googleConnected = Boolean(googleTokens?.refreshToken)

  return [
    {
      id: 'google',
      name: 'Google',
      description: 'Use Google once for approved features like Calendar reminders today, with room for Drive and classroom workflows later.',
      availability: 'live',
      configured: googleConfigured,
      status: googleConfigured ? (googleConnected ? 'connected' : 'disconnected') : 'error',
      account: googleConnected
        ? {
            email: googleTokens?.email || null,
            displayName: googleTokens?.displayName || null,
            picture: googleTokens?.picture || null,
          }
        : null,
      message: googleConfigured
        ? googleConnected
          ? 'Saved on this browser for approved Google-backed tools.'
          : 'Save this login once, then approved apps can ask the platform to use it.'
        : 'Google is not configured on this deployment yet.',
      actionStartPath: `/api/google/start?appOrigin=${encodeURIComponent(getRequestOrigin(req))}`,
      actionDisconnectPath: '/api/google/connection',
    },
    {
      id: 'microsoft',
      name: 'Microsoft',
      description: 'Planned next for school workflows like Outlook, OneDrive, and Teams-connected tools.',
      availability: 'planned',
      configured: false,
      status: 'planned',
      account: null,
      message: 'Reserved now so platform auth grows by provider instead of becoming Google-specific.',
      actionStartPath: null,
      actionDisconnectPath: null,
    },
  ]
}

function handleAuthProviders(req, res) {
  return sendJson(res, 200, {
    providers: getSavedLoginProviders(req),
  })
}

function isGooglePlatformConfigured() {
  return Boolean(googleClientId && googleClientSecret && googleRedirectUri)
}

function buildGoogleAuthUrl(req, appOrigin) {
  const state = randomBytes(24).toString('hex')
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', googleClientId)
  url.searchParams.set('redirect_uri', googleRedirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', GOOGLE_SCOPES.join(' '))
  url.searchParams.set('access_type', 'offline')
  url.searchParams.set('include_granted_scopes', 'true')
  url.searchParams.set('prompt', 'consent')
  url.searchParams.set('state', state)

  return {
    state,
    appOrigin,
    authUrl: url.toString(),
  }
}

async function handleGoogleAuthStart(req, res, url) {
  const appOrigin = url.searchParams.get('appOrigin') || ''
  if (!isAllowedPluginOrigin(appOrigin)) {
    return sendJson(res, 400, { error: 'Missing or invalid app origin' })
  }

  if (!isGooglePlatformConfigured()) {
    return sendHtml(
      res,
      500,
      `<!doctype html><title>Auth failed</title><script>
        if (window.opener) {
          window.opener.postMessage(
            { type: 'chatbridge.google.auth.result', payload: { status: 'error', message: 'Google is not configured on the platform yet.' } },
            ${JSON.stringify(appOrigin)}
          );
        }
        window.close();
      </script><p>Google is not configured on the platform yet.</p>`
    )
  }

  const { state, authUrl } = buildGoogleAuthUrl(req, appOrigin)
  setEncryptedCookie(
    res,
    req,
    GOOGLE_STATE_COOKIE,
    {
      state,
      appOrigin,
      createdAt: Date.now(),
    },
    60 * 10
  )

  res.writeHead(302, { Location: authUrl })
  res.end()
}

async function handleGoogleAuthCallback(req, res, url) {
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  const storedState = getEncryptedCookie(req, GOOGLE_STATE_COOKIE)

  if (!code || !state || !storedState?.state) {
    clearCookie(res, req, GOOGLE_STATE_COOKIE)
    return sendHtml(res, 400, '<!doctype html><title>Auth failed</title><p>Missing Google auth state.</p>')
  }

  const expectedState = Buffer.from(storedState.state)
  const actualState = Buffer.from(state)
  if (expectedState.length !== actualState.length || !timingSafeEqual(expectedState, actualState)) {
    clearCookie(res, req, GOOGLE_STATE_COOKIE)
    return sendHtml(res, 400, '<!doctype html><title>Auth failed</title><p>Invalid Google auth state.</p>')
  }

  try {
    const previousTokens = getEncryptedCookie(req, GOOGLE_TOKEN_COOKIE)
    const tokenResponse = await fetchGoogleToken({
      code,
      client_id: googleClientId,
      client_secret: googleClientSecret,
      redirect_uri: googleRedirectUri,
      grant_type: 'authorization_code',
    })

    const reusableRefreshToken = previousTokens?.refreshToken
    const refreshToken = tokenResponse.refresh_token || reusableRefreshToken
    if (!refreshToken) {
      throw new Error('Google did not return a refresh token')
    }

    const identity = typeof tokenResponse.id_token === 'string' ? decodeJwtPayload(tokenResponse.id_token) : null

    setEncryptedCookie(
      res,
      req,
      GOOGLE_TOKEN_COOKIE,
      {
        refreshToken,
        scope: tokenResponse.scope || GOOGLE_SCOPES.join(' '),
        email: identity?.email || null,
        displayName: identity?.name || null,
        picture: identity?.picture || null,
        connectedAt: Date.now(),
      },
      60 * 60 * 24 * 30,
      {
        sameSite: 'None',
      }
    )
    clearCookie(res, req, GOOGLE_STATE_COOKIE)

    const targetOrigin = storedState.appOrigin
    const html = `<!doctype html>
<html>
  <body>
    <script>
      const message = { type: 'chatbridge.google.auth.result', payload: { status: 'connected' } };
      if (window.opener) {
        window.opener.postMessage(message, ${JSON.stringify(targetOrigin)});
      }
      window.close();
    </script>
    <p>Google Calendar connected. You can close this window.</p>
  </body>
</html>`
    return sendHtml(res, 200, html)
  } catch (error) {
    console.error('[google-oauth] callback failed', error)
    clearCookie(res, req, GOOGLE_STATE_COOKIE)
    const targetOrigin = storedState.appOrigin
    const html = `<!doctype html>
<html>
  <body>
    <script>
      const message = { type: 'chatbridge.google.auth.result', payload: { status: 'error', message: 'Google connection failed.' } };
      if (window.opener) {
        window.opener.postMessage(message, ${JSON.stringify(targetOrigin)});
      }
    </script>
    <p>Google connection failed. You can close this window.</p>
  </body>
</html>`
    return sendHtml(res, 500, html)
  }
}

async function handleGoogleStatus(req, res) {
  applyCors(req, res)
  const tokens = getEncryptedCookie(req, GOOGLE_TOKEN_COOKIE)
  return sendJson(res, 200, {
    configured: isGooglePlatformConfigured(),
    connected: Boolean(tokens?.refreshToken),
    email: tokens?.email || null,
    displayName: tokens?.displayName || null,
    picture: tokens?.picture || null,
  })
}

async function handleGoogleDisconnect(req, res) {
  if (req.method !== 'DELETE') {
    res.writeHead(405, { Allow: 'DELETE' })
    res.end()
    return
  }

  const tokens = getEncryptedCookie(req, GOOGLE_TOKEN_COOKIE)

  if (tokens?.refreshToken) {
    try {
      await fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ token: tokens.refreshToken }),
      })
    } catch (error) {
      console.warn('[google-oauth] revoke failed', error)
    }
  }

  clearCookie(res, req, GOOGLE_TOKEN_COOKIE)
  clearCookie(res, req, GOOGLE_STATE_COOKIE)
  return sendJson(res, 200, { ok: true, connected: false })
}

async function handleCalendarCreate(req, res) {
  if (req.method === 'OPTIONS') {
    applyCors(req, res)
    res.writeHead(204)
    res.end()
    return
  }

  if (!applyCors(req, res)) {
    return sendJson(res, 403, { error: 'Origin not allowed' })
  }

  const tokens = getEncryptedCookie(req, GOOGLE_TOKEN_COOKIE)
  if (!tokens?.refreshToken) {
    return sendJson(res, 401, { error: 'Google Calendar is not connected' })
  }

  const requestBody = req.method === 'POST' ? await readRequestBody(req) : Buffer.from('')
  let payload
  try {
    payload = requestBody.length ? JSON.parse(requestBody.toString('utf8')) : {}
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON body' })
  }

  const now = new Date()
  const startAt = payload.startAt || new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()
  const endAt = payload.endAt || new Date(new Date(startAt).getTime() + 30 * 60 * 1000).toISOString()

  try {
    const accessToken = await refreshGoogleAccessToken(tokens.refreshToken)
    const response = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: typeof payload.title === 'string' && payload.title.trim() ? payload.title.trim() : 'Study Session',
        description: [payload.description || 'Reminder created from ChatBridge.', payload.appUrl ? `Open ChatBridge: ${payload.appUrl}` : '']
          .filter(Boolean)
          .join('\n\n'),
        start: { dateTime: startAt },
        end: { dateTime: endAt },
      }),
    })

    if (!response.ok) {
      const text = await response.text()
      throw new Error(`Calendar event creation failed: ${response.status} ${text}`)
    }

    const event = await response.json()
    return sendJson(res, 200, {
      ok: true,
      eventId: event.id,
      htmlLink: event.htmlLink,
      summary: event.summary,
      startAt,
      endAt,
    })
  } catch (error) {
    console.error('[google-calendar] create failed', error)
    return sendJson(res, 500, { error: 'Failed to create Google Calendar reminder' })
  }
}

function getAssetPath(urlPath) {
  const cleanPath = decodeURIComponent(urlPath.split('?')[0])
  const relativePath = stripLeadingSlash(cleanPath || '/')
  const resolved = path.resolve(rendererDir, relativePath)
  if (!resolved.startsWith(rendererDir)) {
    return null
  }
  return resolved
}

async function readRequestBody(req) {
  const chunks = []
  for await (const chunk of req) {
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

function copyResponseHeaders(upstreamHeaders, res) {
  for (const [key, value] of upstreamHeaders.entries()) {
    if (key.toLowerCase() === 'content-encoding') {
      continue
    }
    res.setHeader(key, value)
  }
}

async function handleOpenAIProxy(req, res, url) {
  if (!openRouterKey) {
    return sendJson(res, 500, { error: 'OPENROUTER_API_KEY is not configured' })
  }

  const upstreamPath = (url.pathname.replace(/^\/api\/openai/, '') || '/').replace(/^\/v1(\/|$)/, '/')
  const upstreamUrl = `${openRouterBaseUrl}${upstreamPath}${url.search || ''}`
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readRequestBody(req)

  const upstreamHeaders = new Headers()
  upstreamHeaders.set('Authorization', `Bearer ${openRouterKey}`)
  upstreamHeaders.set('X-Title', openRouterSiteName)

  const inferredSiteUrl = process.env.OPENROUTER_SITE_URL || `https://${req.headers.host || 'localhost'}`
  upstreamHeaders.set('HTTP-Referer', inferredSiteUrl)

  const contentType = req.headers['content-type']
  if (contentType) {
    upstreamHeaders.set('Content-Type', contentType)
  }

  const accept = req.headers.accept
  if (accept) {
    upstreamHeaders.set('Accept', accept)
  }

  const openAIBeta = req.headers['openai-beta']
  if (openAIBeta) {
    upstreamHeaders.set('OpenAI-Beta', openAIBeta)
  }

  const response = await fetch(upstreamUrl, {
    method: req.method,
    headers: upstreamHeaders,
    body,
  })

  copyResponseHeaders(response.headers, res)
  res.writeHead(response.status)

  if (!response.body) {
    res.end()
    return
  }

  Readable.fromWeb(response.body).pipe(res)
}

async function serveFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase()
  const mimeType = MIME_TYPES[ext] || 'application/octet-stream'
  const stat = statSync(filePath)
  res.writeHead(200, {
    'Content-Type': mimeType,
    'Content-Length': stat.size,
    'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=31536000, immutable',
  })
  createReadStream(filePath).pipe(res)
}

async function serveIndex(res) {
  const indexPath = path.join(rendererDir, 'index.html')
  const html = await readFile(indexPath)
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': html.length,
    'Cache-Control': 'no-store',
  })
  res.end(html)
}

async function readApprovedCatalog() {
  const raw = JSON.parse(await readFile(approvedCatalogPath, 'utf8'))
  return raw
    .map((entry) => {
      const entryUrl = entry.productionUrl || entry.localUrl
      if (!entryUrl) {
        return null
      }
      const origin = new URL(entryUrl).origin
      return {
        id: entry.id,
        name: entry.name,
        description: entry.description,
        version: entry.version,
        authType: entry.authType,
        entryUrl,
        origin,
        allowedOrigins: [origin],
        suggestedDockHeight: entry.suggestedDockHeight,
        tools: entry.tools,
        toolDiscoveryEnabled: entry.toolDiscoveryEnabled ?? false,
      }
    })
    .filter(Boolean)
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)

    if (url.pathname === '/healthz') {
      return sendJson(res, 200, { ok: true })
    }

    if (url.pathname === '/api/google/start') {
      return await handleGoogleAuthStart(req, res, url)
    }

    if (url.pathname === '/api/auth/session') {
      return await handleShellSession(req, res)
    }

    if (url.pathname === '/api/auth/session/status') {
      return await handleShellSessionStatus(req, res)
    }

    if (url.pathname === '/api/public-config') {
      return handlePublicConfig(req, res)
    }

    if (url.pathname === '/api/auth/providers') {
      return handleAuthProviders(req, res)
    }

    if (url.pathname === '/api/chatbridge/catalog') {
      return sendJson(res, 200, { apps: await readApprovedCatalog() })
    }

    if (url.pathname === '/api/google/callback') {
      return await handleGoogleAuthCallback(req, res, url)
    }

    if (url.pathname === '/api/google/status') {
      return await handleGoogleStatus(req, res)
    }

    if (url.pathname === '/api/google/connection') {
      return await handleGoogleDisconnect(req, res)
    }

    if (url.pathname === '/api/google/calendar/create') {
      return await handleCalendarCreate(req, res)
    }

    if (url.pathname.startsWith('/api/openai/')) {
      return await handleOpenAIProxy(req, res, url)
    }

    const assetPath = getAssetPath(url.pathname)
    if (assetPath && existsSync(assetPath) && statSync(assetPath).isFile()) {
      return await serveFile(res, assetPath)
    }

    return await serveIndex(res)
  } catch (error) {
    console.error('[web-server] request failed', error)
    return sendJson(res, 500, { error: 'Internal server error' })
  }
})

server.listen(port, '0.0.0.0', () => {
  console.log(`[web-server] listening on http://0.0.0.0:${port}`)
  console.log(`[web-server] serving ${rendererDir}`)
  console.log(`[web-server] llm upstream ${openRouterBaseUrl}`)
})

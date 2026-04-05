import { createReadStream, existsSync, statSync } from 'node:fs'
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Readable } from 'node:stream'
import { createClient } from '@libsql/client'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rendererDir = path.resolve(__dirname, '../release/app/dist/renderer')
const publicDir = path.resolve(__dirname, '../public')
const approvedCatalogPath = path.resolve(__dirname, '../src/shared/chatbridge/approvedCatalogSnapshots.json')
const registrationStorageDir = process.env.CHATBRIDGE_REGISTRATION_STORAGE_DIR || path.resolve(__dirname, '../.chatbridge-data')
const registrationStorePath = path.join(registrationStorageDir, 'registration-requests.json')
const providerConnectionStorePath = path.join(registrationStorageDir, 'provider-connections.json')
const auditLogPath = path.join(registrationStorageDir, 'audit-log.jsonl')
const registrationDatabaseUrl = process.env.CHATBRIDGE_REGISTRATION_DATABASE_URL || ''
const registrationDatabaseAuthToken = process.env.CHATBRIDGE_REGISTRATION_DATABASE_AUTH_TOKEN || ''
const registrationAdminToken = process.env.CHATBRIDGE_ADMIN_TOKEN || ''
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
const langfusePublicKey = process.env.LANGFUSE_PUBLIC_KEY || ''
const langfuseSecretKey = process.env.LANGFUSE_SECRET_KEY || ''
const langfuseBaseUrl = process.env.LANGFUSE_BASE_URL || ''
const cookieSecret = process.env.CHATBRIDGE_COOKIE_SECRET || googleClientSecret || openRouterKey || 'chatbridge-dev-secret'
const cookieKey = createHash('sha256').update(cookieSecret).digest()

const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events'
const GOOGLE_SCOPES = ['openid', 'email', 'profile', GOOGLE_CALENDAR_SCOPE]
const SHELL_SESSION_COOKIE = 'chatbridge_shell_session'
const GOOGLE_STATE_COOKIE = 'chatbridge_google_oauth_state'
const GOOGLE_TOKEN_COOKIE = 'chatbridge_google_tokens'
const APP_SESSION_TOKEN_HEADER = 'x-chatbridge-app-session'
const REGISTRATION_ALLOWED_AUTH_TYPES = new Set(['external-public', 'external-authenticated'])
const REGISTRATION_ALLOWED_AUTH_PROVIDERS = new Set(['google', 'microsoft'])
const REGISTRATION_ALLOWED_CAPABILITIES = new Set(['google-calendar.create-reminder'])
const APP_SESSION_TOKEN_TTL_MS = 5 * 60 * 1000
const allowLocalRegistrationFallback =
  process.env.CHATBRIDGE_ALLOW_LOCAL_REGISTRATION_STORAGE === '1' ||
  (!process.env.RAILWAY_ENVIRONMENT_NAME && process.env.NODE_ENV !== 'production')

let registrationDbPromise = null
let langfuseTracingPromise = null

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

function sendOpenCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
}

function normalizeHeaderValue(value) {
  if (Array.isArray(value)) {
    return value[0] || ''
  }
  return typeof value === 'string' ? value : ''
}

function safeCompare(expected, provided) {
  const expectedBuffer = Buffer.from(expected, 'utf8')
  const providedBuffer = Buffer.from(provided, 'utf8')
  if (expectedBuffer.length !== providedBuffer.length) {
    return false
  }
  return timingSafeEqual(expectedBuffer, providedBuffer)
}

function getBearerToken(req) {
  const authorization = normalizeHeaderValue(req.headers.authorization)
  if (!authorization.startsWith('Bearer ')) {
    return null
  }
  const token = authorization.slice('Bearer '.length).trim()
  return token || null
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

function randomId() {
  return randomBytes(12).toString('hex')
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

function shortUid(value) {
  if (typeof value !== 'string' || !value) {
    return null
  }
  return value.slice(0, 8)
}

function traceUserId(value) {
  if (typeof value !== 'string' || !value) {
    return null
  }
  return createHash('sha256').update(`chatbridge:${value}`).digest('hex').slice(0, 24)
}

function hasLangfuseTracingConfig() {
  return Boolean(langfusePublicKey && langfuseSecretKey && langfuseBaseUrl)
}

async function getLangfuseTracing() {
  if (langfuseTracingPromise) {
    return langfuseTracingPromise
  }

  if (!hasLangfuseTracingConfig()) {
    langfuseTracingPromise = Promise.resolve(null)
    return langfuseTracingPromise
  }

  langfuseTracingPromise = (async () => {
    try {
      const [{ NodeSDK }, { LangfuseSpanProcessor }, tracingModule] = await Promise.all([
        import('@opentelemetry/sdk-node'),
        import('@langfuse/otel'),
        import('@langfuse/tracing'),
      ])

      const sdk = new NodeSDK({
        spanProcessors: [new LangfuseSpanProcessor()],
      })

      sdk.start()

      let shutdownStarted = false
      const shutdown = async () => {
        if (shutdownStarted) {
          return
        }
        shutdownStarted = true
        try {
          await sdk.shutdown()
        } catch (error) {
          console.warn('[langfuse] failed to flush tracing data', error)
        }
      }

      process.once('SIGTERM', () => {
        void shutdown()
      })
      process.once('SIGINT', () => {
        void shutdown()
      })

      return {
        sdk,
        shutdown,
        startActiveObservation: tracingModule.startActiveObservation,
        propagateAttributes: tracingModule.propagateAttributes,
      }
    } catch (error) {
      console.warn('[langfuse] tracing unavailable, continuing without export', error)
      return null
    }
  })()

  return langfuseTracingPromise
}

function sanitizeTraceString(value, maxLength = 160) {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }
  return trimmed.slice(0, maxLength)
}

function sanitizeTraceStringArray(value, maxItems = 12, maxItemLength = 80) {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((entry) => sanitizeTraceString(entry, maxItemLength))
    .filter((entry) => Boolean(entry))
    .slice(0, maxItems)
}

function sanitizeTraceMetadata(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(value)
      .map(([key, entryValue]) => {
        const safeKey = sanitizeTraceString(key, 80)
        if (!safeKey) {
          return null
        }

        if (typeof entryValue === 'string') {
          const safeValue = sanitizeTraceString(entryValue, 200)
          return safeValue ? [safeKey, safeValue] : null
        }

        if (typeof entryValue === 'number' || typeof entryValue === 'boolean') {
          return [safeKey, entryValue]
        }

        if (Array.isArray(entryValue)) {
          const safeValue = sanitizeTraceStringArray(entryValue, 12, 80)
          return safeValue.length ? [safeKey, safeValue] : null
        }

        return null
      })
      .filter((entry) => Boolean(entry))
  )
}

function sanitizeTraceInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined
  }
  const sanitized = sanitizeTraceMetadata(value)
  return Object.keys(sanitized).length ? sanitized : undefined
}

function parseChatbridgeTraceEvent(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null
  }

  const kind = sanitizeTraceString(payload.kind, 80)
  const chatSessionId = sanitizeTraceString(payload.chatSessionId, 120)

  if (!kind || !chatSessionId) {
    return null
  }

  const baseEvent = {
    kind,
    chatSessionId,
    appId: sanitizeTraceString(payload.appId, 80),
    appName: sanitizeTraceString(payload.appName, 120),
    appSessionId: sanitizeTraceString(payload.appSessionId, 120),
    toolName: sanitizeTraceString(payload.toolName, 120),
    invocationId: sanitizeTraceString(payload.invocationId, 120),
    source: sanitizeTraceString(payload.source, 80),
    summary: sanitizeTraceString(payload.summary, 200),
    argKeys: sanitizeTraceStringArray(payload.argKeys, 12, 80),
    metadata: sanitizeTraceMetadata(payload.metadata),
  }

  switch (kind) {
    case 'chatbridge.tools.discovered':
    case 'chatbridge.app.opened':
    case 'chatbridge.app.tool.requested':
    case 'chatbridge.app.tool.delivered':
    case 'chatbridge.app.ready':
    case 'chatbridge.app.complete':
      return baseEvent
    default:
      return null
  }
}

function buildTraceSessionId(event) {
  const metadataRequestId =
    event?.metadata && typeof event.metadata === 'object' && !Array.isArray(event.metadata) ? event.metadata.requestId : null

  if (typeof event?.chatSessionId === 'string' && event.chatSessionId) {
    return sanitizeTraceString(`chat:${event.chatSessionId}`, 160)
  }
  if (typeof event?.appSessionId === 'string' && event.appSessionId) {
    return sanitizeTraceString(`app:${event.appSessionId}`, 160)
  }
  if (typeof event?.invocationId === 'string' && event.invocationId) {
    return sanitizeTraceString(`invoke:${event.invocationId}`, 160)
  }
  if (typeof metadataRequestId === 'string' && metadataRequestId) {
    return sanitizeTraceString(`registration:${metadataRequestId}`, 160)
  }
  return null
}

function getTraceObservationType(kind) {
  switch (kind) {
    case 'chatbridge.app.tool.requested':
    case 'chatbridge.app.tool.delivered':
    case 'chatbridge.app-session-token.issued':
    case 'chatbridge.capability.google-calendar.requested':
    case 'chatbridge.capability.google-calendar.completed':
    case 'chatbridge.capability.google-calendar.failed':
      return 'tool'
    default:
      return 'event'
  }
}

async function recordChatbridgeTrace(req, event) {
  const tracing = await getLangfuseTracing()
  if (!tracing) {
    return false
  }

  const shellSession = getShellSession(req)
  const traceUser = traceUserId(shellSession?.uid)
  const traceSessionId = buildTraceSessionId(event)
  const observationType = getTraceObservationType(event.kind)
  const eventName = event.kind
  const observationMetadata = {
    platform: 'chatbridge',
    chatSessionId: event.chatSessionId,
    appId: event.appId,
    appName: event.appName,
    appSessionId: event.appSessionId,
    toolName: event.toolName,
    invocationId: event.invocationId,
    source: event.source,
    argKeys: event.argKeys,
    ...event.metadata,
  }
  const propagatedMetadata = Object.fromEntries(
    Object.entries({
      appId: event.appId,
      appSessionId: event.appSessionId,
      toolName: event.toolName,
      invocationId: event.invocationId,
      source: event.source,
    }).filter(([, value]) => typeof value === 'string' && value)
  )

  try {
    await tracing.startActiveObservation(
      eventName,
      async (observation) => {
        await tracing.propagateAttributes(
          {
            userId: traceUser || undefined,
            sessionId: traceSessionId || undefined,
            metadata: propagatedMetadata,
          },
          async () => {
            observation.update({
              input:
                sanitizeTraceInput({
                  appId: event.appId,
                  appName: event.appName,
                  appSessionId: event.appSessionId,
                  toolName: event.toolName,
                  invocationId: event.invocationId,
                  source: event.source,
                  argKeys: event.argKeys,
                }) || event.kind,
              output: event.summary ? { summary: event.summary } : { status: 'recorded' },
              metadata: observationMetadata,
              environment: process.env.RAILWAY_ENVIRONMENT_NAME || process.env.NODE_ENV || 'development',
            })
          }
        )
      },
      { asType: observationType }
    )
    return true
  } catch (error) {
    console.warn('[langfuse] failed to record chatbridge trace', { event: event.kind, error })
    return false
  }
}

async function handleChatbridgeTrace(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' })
    res.end()
    return
  }

  let payload
  try {
    const requestBody = await readRequestBody(req)
    payload = requestBody.length ? JSON.parse(requestBody.toString('utf8')) : {}
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON body' })
  }

  const event = parseChatbridgeTraceEvent(payload)
  if (!event) {
    return sendJson(res, 400, { error: 'Invalid trace payload' })
  }

  const traced = await recordChatbridgeTrace(req, event)
  return sendJson(res, 202, {
    ok: true,
    traced,
    enabled: hasLangfuseTracingConfig(),
  })
}

function logReminderDebug(tag, details = {}) {
  console.warn(`[chatbridge-reminder] ${tag}`, details)
  void appendAuditLog({
    type: tag,
    area: 'chatbridge-capability',
    details,
  })
}

async function appendAuditLog(entry) {
  const payload = {
    recordedAt: new Date().toISOString(),
    ...entry,
  }
  const payloadString = JSON.stringify(payload)

  try {
    const db = await getRegistrationDb()
    if (db) {
      await db.execute({
        sql: `
          INSERT INTO chatbridge_audit_events (event_id, recorded_at, type, area, payload)
          VALUES (?, ?, ?, ?, ?)
        `,
        args: [randomId(), payload.recordedAt, payload.type || 'unknown', payload.area || 'unknown', payloadString],
      })
      return
    }

    await mkdir(registrationStorageDir, { recursive: true })
    await appendFile(auditLogPath, `${payloadString}\n`, 'utf8')
  } catch (error) {
    console.warn('[chatbridge-audit] failed to persist audit event', error)
  }
}

function parseScopeList(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return new Set()
  }

  return new Set(
    value
      .split(/\s+/)
      .map((entry) => entry.trim())
      .filter(Boolean)
  )
}

function hasRequiredGoogleCalendarScope(scopeValue) {
  return parseScopeList(scopeValue).has(GOOGLE_CALENDAR_SCOPE)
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

async function getApprovedRemoteOrigins(originBase) {
  const catalog = await readApprovedCatalog(originBase)
  return new Set(
    catalog
      .filter((entry) => entry.runtime === 'remote')
      .map((entry) => entry.origin)
  )
}

async function isAllowedPluginOrigin(origin, originBase, options = {}) {
  if (!origin) {
    return false
  }

  try {
    const candidate = new URL(origin).origin
    const platformOrigin = new URL(originBase).origin
    if (options.allowPlatformOrigin && candidate === platformOrigin) {
      return true
    }

    const approvedOrigins = await getApprovedRemoteOrigins(originBase)
    return approvedOrigins.has(candidate)
  } catch {
    return false
  }
}

async function applyCors(req, res) {
  const origin = req.headers.origin
  const originBase = getRequestOrigin(req)
  if (!origin || !(await isAllowedPluginOrigin(origin, originBase))) {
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

async function fetchGoogleTokenInfo(accessToken) {
  if (typeof accessToken !== 'string' || !accessToken) {
    return null
  }

  const url = new URL('https://oauth2.googleapis.com/tokeninfo')
  url.searchParams.set('access_token', accessToken)

  const response = await fetch(url)
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    console.warn('[google-oauth] tokeninfo failed', response.status, text)
    return null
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
  if (session?.uid) {
    return session
  }

  return null
}

function ensureShellSession(req, res) {
  const derivedSession = getShellSession(req)
  if (!derivedSession) {
    return null
  }

  const explicitSession = getEncryptedCookie(req, SHELL_SESSION_COOKIE)
  if (!explicitSession?.uid || explicitSession.uid !== derivedSession.uid) {
    setEncryptedCookie(res, req, SHELL_SESSION_COOKIE, derivedSession, 60 * 60 * 24 * 7)
  }
  return derivedSession
}

function requireShellSession(req, res) {
  const session = ensureShellSession(req, res)
  if (!session) {
    sendJson(res, 401, { error: 'Sign in to ChatBridge first.' })
    return null
  }
  return session
}

async function handleShellSession(req, res) {
  if (req.method === 'DELETE') {
    clearCookie(res, req, SHELL_SESSION_COOKIE)
    clearCookie(res, req, GOOGLE_STATE_COOKIE)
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
  const session = ensureShellSession(req, res)
  if (!session) {
    return sendJson(res, 200, {
      configured: isGooglePlatformConfigured(),
      signedIn: false,
      provider: null,
      user: null,
    })
  }

  return sendJson(res, 200, {
    configured: isGooglePlatformConfigured(),
    signedIn: true,
    provider: session.provider || null,
    user: {
      uid: session.uid,
      email: session.email || null,
      displayName: session.displayName || null,
      photoURL: session.photoURL || null,
    },
  })
}

function buildGoogleShellUser(identity) {
  if (!identity?.sub) {
    throw new Error('Google sign-in did not return a stable user identity.')
  }

  return {
    uid: `google:${identity.sub}`,
    provider: 'google',
    email: identity.email || null,
    displayName: identity.name || identity.email || 'ChatBridge student',
    photoURL: identity.picture || null,
  }
}

async function handleShellSessionStart(req, res, url) {
  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET' })
    res.end()
    return
  }

  const returnTo = sanitizeReturnToPath(url.searchParams.get('returnTo')) || '/settings'
  const redirectUrl = new URL('/api/google/start', getRequestOrigin(req))
  redirectUrl.searchParams.set('platformSignIn', '1')
  redirectUrl.searchParams.set('appOrigin', getRequestOrigin(req))
  redirectUrl.searchParams.set('returnTo', returnTo)
  res.writeHead(302, { Location: redirectUrl.toString() })
  res.end()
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

async function getSavedLoginProviders(req) {
  const shellSession = getShellSession(req)
  const googleTokens = shellSession ? await getGoogleTokensForShellSession(shellSession) : null
  const googleConfigured = isGooglePlatformConfigured()
  const googleHasRefreshToken = Boolean(googleTokens?.refreshToken)
  const googleHasCalendarScope = hasRequiredGoogleCalendarScope(googleTokens?.scope)
  const googleConnected = googleHasRefreshToken && googleHasCalendarScope
  const accountRequired = !shellSession?.uid

  return [
    {
      id: 'google',
      name: 'Google',
      description: 'Use Google once for approved features like Calendar reminders today, with room for Drive and classroom workflows later.',
      availability: 'live',
      configured: googleConfigured,
      status: googleConfigured ? (googleConnected ? 'connected' : googleHasRefreshToken ? 'error' : 'disconnected') : 'error',
      account: googleConnected
        ? {
            email: googleTokens?.email || null,
            displayName: googleTokens?.displayName || null,
            picture: googleTokens?.picture || null,
          }
        : null,
      message: googleConfigured
        ? googleConnected
          ? 'Connected through your ChatBridge Google sign-in for approved Google-backed tools.'
          : accountRequired
            ? 'Sign in with Google in the Account section above. That also connects Google for approved reminder tools.'
          : googleHasRefreshToken
            ? 'Reconnect Google to grant Calendar access for approved reminder tools.'
          : 'Refresh Google access on this ChatBridge account, then approved apps can ask the platform to use it.'
        : 'Google is not configured on this deployment yet.',
      actionStartPath: `/api/google/start?appOrigin=${encodeURIComponent(getRequestOrigin(req))}`,
      actionDisconnectPath: '/api/google/connection',
      requiresAccount: accountRequired,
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

async function handleAuthProviders(req, res) {
  ensureShellSession(req, res)
  return sendJson(res, 200, {
    providers: await getSavedLoginProviders(req),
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

function sanitizeReturnToPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/')) {
    return null
  }

  try {
    const parsed = new URL(value, 'http://chatbridge.local')
    if (parsed.origin !== 'http://chatbridge.local') {
      return null
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return null
  }
}

async function handleGoogleAuthStart(req, res, url) {
  const appOrigin = url.searchParams.get('appOrigin') || ''
  const returnTo = sanitizeReturnToPath(url.searchParams.get('returnTo'))
  const platformSignIn = url.searchParams.get('platformSignIn') === '1'
  const shellSession = ensureShellSession(req, res)
  if (!shellSession && !platformSignIn) {
    if (returnTo) {
      res.writeHead(302, { Location: `${returnTo}${returnTo.includes('?') ? '&' : '?'}googleAuth=accountRequired` })
      res.end()
      return
    }
    return sendJson(res, 401, { error: 'Sign in to ChatBridge first.' })
  }

  if (!(await isAllowedPluginOrigin(appOrigin, getRequestOrigin(req), { allowPlatformOrigin: true }))) {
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

  const existingTokens = await getGoogleTokensForShellSession(shellSession)
  if (existingTokens?.refreshToken && !hasRequiredGoogleCalendarScope(existingTokens?.scope)) {
    await deleteProviderConnection(shellSession.uid, 'google')
  }

  const { state, authUrl } = buildGoogleAuthUrl(req, appOrigin)
  setEncryptedCookie(
    res,
    req,
    GOOGLE_STATE_COOKIE,
    {
      state,
      appOrigin,
      returnTo,
      shellUid: shellSession?.uid || null,
      platformSignIn,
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
    const existingShellSession =
      storedState.shellUid && typeof storedState.shellUid === 'string'
        ? { uid: storedState.shellUid }
        : null
    const previousTokens = existingShellSession ? await getGoogleTokensForShellSession(existingShellSession) : null
    const tokenResponse = await fetchGoogleToken({
      code,
      client_id: googleClientId,
      client_secret: googleClientSecret,
      redirect_uri: googleRedirectUri,
      grant_type: 'authorization_code',
    })

    const reusableRefreshToken =
      previousTokens?.refreshToken && hasRequiredGoogleCalendarScope(previousTokens?.scope)
        ? previousTokens.refreshToken
        : undefined
    const refreshToken = tokenResponse.refresh_token || reusableRefreshToken
    if (!refreshToken) {
      throw new Error('Google did not return a refresh token with Calendar access')
    }

    const identity = typeof tokenResponse.id_token === 'string' ? decodeJwtPayload(tokenResponse.id_token) : null
    const platformSignIn = Boolean(storedState.platformSignIn)
    if (!storedState.shellUid && !platformSignIn) {
      throw new Error('ChatBridge account session is required before connecting Google')
    }

    const shellUser = storedState.shellUid ? null : buildGoogleShellUser(identity)
    const shellUid = storedState.shellUid || shellUser?.uid
    if (!shellUid) {
      throw new Error('ChatBridge account session is required before connecting Google')
    }

    const tokenInfo = tokenResponse.access_token ? await fetchGoogleTokenInfo(tokenResponse.access_token) : null
    const grantedScope = Array.from(
      new Set([
        ...parseScopeList(tokenResponse.scope),
        ...parseScopeList(tokenInfo?.scope),
        ...parseScopeList(previousTokens?.scope),
      ])
    ).join(' ')
    if (!hasRequiredGoogleCalendarScope(grantedScope)) {
      throw new Error('Google did not grant Calendar event access')
    }

    await upsertProviderConnection(shellUid, 'google', {
      googleSubject: identity?.sub || previousTokens?.googleSubject || null,
      refreshToken,
      scope: grantedScope,
      email: identity?.email || previousTokens?.email || null,
      displayName: identity?.name || previousTokens?.displayName || null,
      picture: identity?.picture || previousTokens?.picture || null,
      connectedAt: Date.now(),
    })
    if (shellUser) {
      setEncryptedCookie(
        res,
        req,
        SHELL_SESSION_COOKIE,
        {
          ...shellUser,
          connectedAt: Date.now(),
        },
        60 * 60 * 24 * 7
      )
    }
    clearCookie(res, req, GOOGLE_TOKEN_COOKIE)
    clearCookie(res, req, GOOGLE_STATE_COOKIE)

    const targetOrigin = storedState.appOrigin
    const returnTo = sanitizeReturnToPath(storedState.returnTo)
    const redirectTarget = returnTo
      ? `${returnTo}${returnTo.includes('?') ? '&' : '?'}googleAuth=connected${platformSignIn ? '&chatbridgeAccount=connected' : ''}`
      : null
    const html = `<!doctype html>
<html>
  <body>
    <script>
      const message = { type: 'chatbridge.google.auth.result', payload: { status: 'connected' } };
      if (${JSON.stringify(Boolean(redirectTarget))}) {
        window.location.replace(${JSON.stringify(redirectTarget)});
      } else if (window.opener) {
        window.opener.postMessage(message, ${JSON.stringify(targetOrigin)});
        window.close();
      }
    </script>
    <p>Google Calendar connected. You can close this window.</p>
  </body>
</html>`
    return sendHtml(res, 200, html)
  } catch (error) {
    console.error('[google-oauth] callback failed', error)
    clearCookie(res, req, GOOGLE_STATE_COOKIE)
    const targetOrigin = storedState.appOrigin
    const returnTo = sanitizeReturnToPath(storedState.returnTo)
    const authErrorCode =
      error instanceof Error && error.message.includes('Calendar event access') ? 'scopeMissing' : 'error'
    const redirectTarget = returnTo
      ? `${returnTo}${returnTo.includes('?') ? '&' : '?'}googleAuth=${authErrorCode}${storedState.platformSignIn ? '&chatbridgeAccount=error' : ''}`
      : null
    const html = `<!doctype html>
<html>
  <body>
    <script>
      const message = { type: 'chatbridge.google.auth.result', payload: { status: 'error', message: ${JSON.stringify(
        error instanceof Error && error.message.includes('Calendar event access')
          ? 'Google did not grant Calendar access.'
          : 'Google connection failed.'
      )} } };
      if (${JSON.stringify(Boolean(redirectTarget))}) {
        window.location.replace(${JSON.stringify(redirectTarget)});
      } else if (window.opener) {
        window.opener.postMessage(message, ${JSON.stringify(targetOrigin)});
        window.close();
      }
    </script>
    <p>Google connection failed. You can close this window.</p>
  </body>
</html>`
    return sendHtml(res, 500, html)
  }
}

async function handleGoogleStatus(req, res) {
  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET' })
    res.end()
    return
  }

  const shellSession = ensureShellSession(req, res)
  if (!shellSession) {
    return sendJson(res, 200, {
      configured: isGooglePlatformConfigured(),
      connected: false,
      needsReconnect: false,
      accountRequired: true,
      email: null,
      displayName: null,
      picture: null,
    })
  }
  const tokens = await getGoogleTokensForShellSession(shellSession)
  const needsReconnect = Boolean(tokens?.refreshToken) && !hasRequiredGoogleCalendarScope(tokens?.scope)
  void recordChatbridgeTrace(req, {
    kind: 'chatbridge.auth.google.status',
    source: 'platform-route',
    metadata: {
      connected: Boolean(tokens?.refreshToken) && !needsReconnect,
      needsReconnect,
      accountRequired: false,
    },
  })
  return sendJson(res, 200, {
    configured: isGooglePlatformConfigured(),
    connected: Boolean(tokens?.refreshToken) && !needsReconnect,
    needsReconnect,
    accountRequired: false,
    email: tokens?.email || null,
    displayName: tokens?.displayName || null,
    picture: tokens?.picture || null,
  })
}

async function handleAppSessionToken(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' })
    res.end()
    return
  }

  const shellSession = requireShellSession(req, res)
  if (!shellSession) {
    logReminderDebug('app-session-token:no-shell-session', {
      origin: req.headers.origin || null,
      host: req.headers.host || null,
    })
    return
  }

  let payload
  try {
    const requestBody = await readRequestBody(req)
    payload = requestBody.length ? JSON.parse(requestBody.toString('utf8')) : {}
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON body' })
  }

  if (typeof payload.appId !== 'string' || !payload.appId.trim() || typeof payload.appSessionId !== 'string' || !payload.appSessionId.trim()) {
    logReminderDebug('app-session-token:bad-payload', {
      shellUid: shortUid(shellSession.uid),
      appId: payload?.appId || null,
      appSessionId: payload?.appSessionId || null,
    })
    return sendJson(res, 400, { error: 'Missing appId or appSessionId.' })
  }

  const manifest = await getApprovedCatalogEntryById(getRequestOrigin(req), payload.appId.trim())
  if (!manifest) {
    logReminderDebug('app-session-token:manifest-missing', {
      shellUid: shortUid(shellSession.uid),
      appId: payload.appId.trim(),
      appSessionId: payload.appSessionId.trim(),
    })
    return sendJson(res, 404, { error: 'Approved app not found.' })
  }

  logReminderDebug('app-session-token:issued', {
    shellUid: shortUid(shellSession.uid),
    appId: manifest.id,
    appSessionId: payload.appSessionId.trim(),
    manifestVersion: manifest.version,
  })

  const expiresAt = Date.now() + APP_SESSION_TOKEN_TTL_MS
  void recordChatbridgeTrace(req, {
    kind: 'chatbridge.app-session-token.issued',
    appId: manifest.id,
    appName: manifest.name,
    appSessionId: payload.appSessionId.trim(),
    source: 'platform-route',
    metadata: {
      manifestVersion: manifest.version,
      authProviders: manifest.authProviders || [],
      allowedCapabilities: manifest.allowedCapabilities || [],
      ttlMs: APP_SESSION_TOKEN_TTL_MS,
    },
  })
  return sendJson(res, 200, {
    token: buildAppSessionToken(shellSession, manifest, payload.appSessionId.trim()),
    expiresAt,
  })
}

async function handleAppScopedGoogleStatus(req, res) {
  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET' })
    res.end()
    return
  }

  const context = await requireApprovedAppSession(req, res, { requiredAuthProvider: 'google' })
  if (!context) {
    return
  }

  const tokens = await getGoogleTokensForShellSession(context.shellSession)
  const needsReconnect = Boolean(tokens?.refreshToken) && !hasRequiredGoogleCalendarScope(tokens?.scope)
  logReminderDebug('google-status', {
    shellUid: shortUid(context.shellSession.uid),
    appId: context.manifest.id,
    appSessionId: context.appSession.appSessionId,
    hasRefreshToken: Boolean(tokens?.refreshToken),
    hasCalendarScope: hasRequiredGoogleCalendarScope(tokens?.scope),
    email: tokens?.email || null,
  })
  void recordChatbridgeTrace(req, {
    kind: 'chatbridge.auth.google.status',
    appId: context.manifest.id,
    appName: context.manifest.name,
    appSessionId: context.appSession.appSessionId,
    source: 'app-scoped',
    metadata: {
      connected: Boolean(tokens?.refreshToken) && !needsReconnect,
      needsReconnect,
      accountRequired: false,
    },
  })
  return sendJson(res, 200, {
    configured: isGooglePlatformConfigured(),
    connected: Boolean(tokens?.refreshToken) && !needsReconnect,
    needsReconnect,
    accountRequired: false,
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

  const shellSession = requireShellSession(req, res)
  if (!shellSession) {
    return
  }

  const tokens = await getGoogleTokensForShellSession(shellSession)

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

  await deleteProviderConnection(shellSession.uid, 'google')
  clearCookie(res, req, GOOGLE_TOKEN_COOKIE)
  clearCookie(res, req, GOOGLE_STATE_COOKIE)
  return sendJson(res, 200, { ok: true, connected: false })
}

async function handleCalendarCreate(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' })
    res.end()
    return
  }

  const context = await requireApprovedAppSession(req, res, {
    requiredAuthProvider: 'google',
    requiredCapability: 'google-calendar.create-reminder',
  })
  if (!context) {
    return
  }

  const tokens = await getGoogleTokensForShellSession(context.shellSession)
  void recordChatbridgeTrace(req, {
    kind: 'chatbridge.capability.google-calendar.requested',
    appId: context.manifest.id,
    appName: context.manifest.name,
    appSessionId: context.appSession.appSessionId,
    source: 'platform-route',
  })
  logReminderDebug('calendar-create:request', {
    shellUid: shortUid(context.shellSession.uid),
    appId: context.manifest.id,
    appSessionId: context.appSession.appSessionId,
    hasRefreshToken: Boolean(tokens?.refreshToken),
    hasCalendarScope: hasRequiredGoogleCalendarScope(tokens?.scope),
    email: tokens?.email || null,
  })
  if (!tokens?.refreshToken) {
    logReminderDebug('calendar-create:no-google-token', {
      shellUid: shortUid(context.shellSession.uid),
      appId: context.manifest.id,
      appSessionId: context.appSession.appSessionId,
    })
    void recordChatbridgeTrace(req, {
      kind: 'chatbridge.capability.google-calendar.failed',
      appId: context.manifest.id,
      appName: context.manifest.name,
      appSessionId: context.appSession.appSessionId,
      source: 'platform-route',
      metadata: {
        reason: 'no-google-token',
      },
    })
    return sendJson(res, 401, { error: 'Google Calendar is not connected' })
  }

  if (!hasRequiredGoogleCalendarScope(tokens?.scope)) {
    clearCookie(res, req, GOOGLE_TOKEN_COOKIE)
    logReminderDebug('calendar-create:scope-missing', {
      shellUid: shortUid(context.shellSession.uid),
      appId: context.manifest.id,
      appSessionId: context.appSession.appSessionId,
      scope: tokens?.scope || null,
    })
    void recordChatbridgeTrace(req, {
      kind: 'chatbridge.capability.google-calendar.failed',
      appId: context.manifest.id,
      appName: context.manifest.name,
      appSessionId: context.appSession.appSessionId,
      source: 'platform-route',
      metadata: {
        reason: 'scope-missing',
      },
    })
    return sendJson(res, 401, {
      error: 'Reconnect Google in Saved Logins to grant Calendar access.',
      code: 'google_reconnect_required',
    })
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
    logReminderDebug('calendar-create:success', {
      shellUid: shortUid(context.shellSession.uid),
      appId: context.manifest.id,
      appSessionId: context.appSession.appSessionId,
      eventId: event.id || null,
    })
    void recordChatbridgeTrace(req, {
      kind: 'chatbridge.capability.google-calendar.completed',
      appId: context.manifest.id,
      appName: context.manifest.name,
      appSessionId: context.appSession.appSessionId,
      source: 'platform-route',
      metadata: {
        eventId: event.id || null,
      },
    })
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
    const message = error instanceof Error ? error.message : String(error)
    const needsReconnect =
      message.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT') || message.includes('insufficientPermissions')
    if (needsReconnect) {
      clearCookie(res, req, GOOGLE_TOKEN_COOKIE)
    }
    logReminderDebug('calendar-create:error', {
      shellUid: shortUid(context.shellSession.uid),
      appId: context.manifest.id,
      appSessionId: context.appSession.appSessionId,
      error: message,
      needsReconnect,
    })
    void recordChatbridgeTrace(req, {
      kind: 'chatbridge.capability.google-calendar.failed',
      appId: context.manifest.id,
      appName: context.manifest.name,
      appSessionId: context.appSession.appSessionId,
      source: 'platform-route',
      metadata: {
        reason: needsReconnect ? 'provider-reconnect-required' : 'provider-error',
      },
    })
    return sendJson(
      res,
      needsReconnect ? 401 : 500,
      needsReconnect
        ? {
            error: 'Reconnect Google in Saved Logins to grant Calendar access.',
            code: 'google_reconnect_required',
          }
        : { error: 'Failed to create Google Calendar reminder' }
    )
  }
}

function getAssetPath(urlPath) {
  const cleanPath = decodeURIComponent(urlPath.split('?')[0])
  const relativePath = stripLeadingSlash(cleanPath || '/')
  const candidateRoots = [rendererDir, publicDir]

  for (const root of candidateRoots) {
    const resolved = path.resolve(root, relativePath)
    if (!resolved.startsWith(root)) {
      continue
    }
    if (existsSync(resolved) && statSync(resolved).isFile()) {
      return resolved
    }
  }

  return null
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
  const headers = {
    'Content-Type': mimeType,
    'Content-Length': stat.size,
    'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=31536000, immutable',
  }

  const reviewedAppsRoot = path.join(publicDir, 'reviewed-apps')
  if (filePath.startsWith(reviewedAppsRoot)) {
    headers['Access-Control-Allow-Origin'] = '*'
    headers['Cross-Origin-Resource-Policy'] = 'cross-origin'
  }

  res.writeHead(200, headers)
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

async function readApprovedCatalog(originBase) {
  const raw = JSON.parse(await readFile(approvedCatalogPath, 'utf8'))
  const environment = getCatalogEnvironment(originBase)
  let runtimeCatalog = Array.isArray(raw) ? [...raw] : []

  try {
    const registrationRecords = await readRegistrationRecords()
    const publishedEntries = registrationRecords
      .filter(
        (record) =>
          record.status === 'published' &&
          record.publication?.environment === environment &&
          record.publication?.snapshotEntryPath
      )
      .map((record) => ({
        id: record.manifest.id,
        name: record.manifest.name,
        description: record.manifest.description,
        version: record.publication?.snapshotVersion || record.manifest.version,
        runtime: 'remote',
        authType: record.manifest.authType,
        authProviders: record.manifest.authProviders || [],
        allowedCapabilities: record.manifest.allowedCapabilities || [],
        localUrl: record.publication.snapshotEntryPath,
        productionUrl: record.publication.snapshotEntryPath,
        suggestedDockHeight: record.manifest.suggestedDockHeight,
        presentation: record.manifest.presentation,
        tools: record.manifest.tools,
        toolDiscoveryEnabled: true,
      }))

    runtimeCatalog = [
      ...runtimeCatalog.filter((entry) => !publishedEntries.some((publishedEntry) => publishedEntry.id === entry.id)),
      ...publishedEntries,
    ]
  } catch (error) {
    if (!(error instanceof Error) || error.message !== registrationStorageUnavailableError().message) {
      throw error
    }
  }

  return runtimeCatalog
    .map((entry) => {
      const sourceEntryUrl = entry.productionUrl || entry.localUrl
      if (!sourceEntryUrl) {
        return null
      }
      const entryUrl = new URL(sourceEntryUrl, originBase).toString()
      const origin = new URL(entryUrl).origin
      return {
        id: entry.id,
        name: entry.name,
        description: entry.description,
        version: entry.version,
        runtime: entry.runtime,
        authType: entry.authType,
        authProviders: entry.authProviders || [],
        allowedCapabilities: entry.allowedCapabilities || [],
        entryUrl,
        origin,
        allowedOrigins: [origin],
        suggestedDockHeight: entry.suggestedDockHeight,
        presentation: entry.presentation,
        tools: entry.tools,
        toolDiscoveryEnabled: entry.toolDiscoveryEnabled ?? false,
      }
    })
    .filter(Boolean)
}

async function getApprovedCatalogEntryById(originBase, appId) {
  const catalog = await readApprovedCatalog(originBase)
  return catalog.find((entry) => entry.id === appId) || null
}

async function getRegistrationDb() {
  if (!registrationDatabaseUrl) {
    return null
  }

  if (!registrationDbPromise) {
    registrationDbPromise = (async () => {
      const client = createClient({
        url: registrationDatabaseUrl,
        authToken: registrationDatabaseAuthToken || undefined,
      })

      await client.execute(`
        CREATE TABLE IF NOT EXISTS chatbridge_registration_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          payload TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `)

      await client.execute(`
        CREATE TABLE IF NOT EXISTS chatbridge_provider_connections (
          account_uid TEXT NOT NULL,
          provider TEXT NOT NULL,
          payload TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (account_uid, provider)
        )
      `)

      await client.execute(`
        CREATE TABLE IF NOT EXISTS chatbridge_audit_events (
          event_id TEXT PRIMARY KEY,
          recorded_at TEXT NOT NULL,
          type TEXT NOT NULL,
          area TEXT NOT NULL,
          payload TEXT NOT NULL
        )
      `)

      return client
    })()
  }

  return registrationDbPromise
}

function registrationStorageUnavailableError() {
  return new Error('Registration storage is not configured for this deployment.')
}

async function readRegistrationRecords() {
  const db = await getRegistrationDb()
  if (db) {
    const result = await db.execute('SELECT payload FROM chatbridge_registration_state WHERE id = 1')
    const payload = result.rows?.[0]?.payload
    if (!payload || typeof payload !== 'string') {
      return []
    }

    const parsed = JSON.parse(payload)
    return Array.isArray(parsed) ? parsed : []
  }

  if (!allowLocalRegistrationFallback) {
    throw registrationStorageUnavailableError()
  }

  try {
    const raw = await readFile(registrationStorePath, 'utf8')
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return []
    }
    throw error
  }
}

async function writeRegistrationRecords(records) {
  const db = await getRegistrationDb()
  if (db) {
    const payload = JSON.stringify(records)
    const updatedAt = new Date().toISOString()
    await db.execute({
      sql: `
        INSERT INTO chatbridge_registration_state (id, payload, updated_at)
        VALUES (1, ?, ?)
        ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
      `,
      args: [payload, updatedAt],
    })
    return
  }

  if (!allowLocalRegistrationFallback) {
    throw registrationStorageUnavailableError()
  }

  await mkdir(registrationStorageDir, { recursive: true })
  await writeFile(registrationStorePath, `${JSON.stringify(records, null, 2)}\n`, 'utf8')
}

function decodeStoredProviderPayload(value) {
  if (!value || typeof value !== 'string') {
    return null
  }

  try {
    return decryptJson(value)
  } catch {
    try {
      return JSON.parse(value)
    } catch {
      return null
    }
  }
}

async function readProviderConnectionRecords() {
  const db = await getRegistrationDb()
  if (db) {
    const result = await db.execute(
      'SELECT account_uid, provider, payload, updated_at FROM chatbridge_provider_connections'
    )

    return (result.rows || [])
      .map((row) => {
        const accountUid = typeof row.account_uid === 'string' ? row.account_uid : ''
        const provider = typeof row.provider === 'string' ? row.provider : ''
        const updatedAt = typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString()
        const payload = decodeStoredProviderPayload(typeof row.payload === 'string' ? row.payload : '')
        if (!accountUid || !provider || !payload) {
          return null
        }
        return { accountUid, provider, payload, updatedAt }
      })
      .filter(Boolean)
  }

  if (!allowLocalRegistrationFallback) {
    throw registrationStorageUnavailableError()
  }

  try {
    const raw = await readFile(providerConnectionStorePath, 'utf8')
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return []
    }
    throw error
  }
}

async function writeProviderConnectionRecords(records) {
  const db = await getRegistrationDb()
  if (db) {
    await db.execute('DELETE FROM chatbridge_provider_connections')

    for (const record of records) {
      await db.execute({
        sql: `
          INSERT INTO chatbridge_provider_connections (account_uid, provider, payload, updated_at)
          VALUES (?, ?, ?, ?)
        `,
        args: [record.accountUid, record.provider, encryptJson(record.payload), record.updatedAt || new Date().toISOString()],
      })
    }
    return
  }

  if (!allowLocalRegistrationFallback) {
    throw registrationStorageUnavailableError()
  }

  await mkdir(registrationStorageDir, { recursive: true })
  await writeFile(providerConnectionStorePath, `${JSON.stringify(records, null, 2)}\n`, 'utf8')
}

async function readProviderConnection(accountUid, provider) {
  if (!accountUid || !provider) {
    return null
  }

  const records = await readProviderConnectionRecords()
  return records.find((record) => record.accountUid === accountUid && record.provider === provider)?.payload || null
}

async function upsertProviderConnection(accountUid, provider, payload) {
  const records = await readProviderConnectionRecords()
  const now = new Date().toISOString()
  const nextRecords = [
    { accountUid, provider, payload, updatedAt: now },
    ...records.filter((record) => !(record.accountUid === accountUid && record.provider === provider)),
  ]
  await writeProviderConnectionRecords(nextRecords)
}

async function deleteProviderConnection(accountUid, provider) {
  const records = await readProviderConnectionRecords()
  const nextRecords = records.filter((record) => !(record.accountUid === accountUid && record.provider === provider))
  await writeProviderConnectionRecords(nextRecords)
}

async function getGoogleTokensForShellSession(shellSession) {
  if (!shellSession?.uid) {
    return null
  }

  return readProviderConnection(shellSession.uid, 'google')
}

function sanitizeRegistrationRecord(record) {
  return {
    id: record.id,
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    manifestUrl: record.manifestUrl,
    requestedEnvironment: record.requestedEnvironment,
    manifest: record.manifest,
    review: record.review,
    publication: record.publication,
    disablement: record.disablement,
  }
}

function requireRegistrationAdmin(req, res) {
  if (!registrationAdminToken) {
    sendJson(res, 503, { error: 'Registration admin access is not configured on this deployment.' })
    return false
  }

  const providedToken = getBearerToken(req)
  if (!providedToken || !safeCompare(registrationAdminToken, providedToken)) {
    res.setHeader('WWW-Authenticate', 'Bearer realm="ChatBridge Admin"')
    sendJson(res, 401, { error: 'Admin authorization required.' })
    return false
  }

  return true
}

function getCatalogEnvironment(originBase) {
  try {
    const url = new URL(originBase)
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
      return 'staging'
    }
  } catch {
    return 'production'
  }

  return 'production'
}

function resolveReviewedSnapshotAssetPath(snapshotPath) {
  if (typeof snapshotPath !== 'string' || !snapshotPath.startsWith('/reviewed-apps/')) {
    throw new Error('snapshotEntryPath must point to a reviewed app under /reviewed-apps/.')
  }

  const resolved = path.resolve(publicDir, stripLeadingSlash(snapshotPath))
  const reviewedAppsRoot = path.join(publicDir, 'reviewed-apps')
  if (!resolved.startsWith(reviewedAppsRoot)) {
    throw new Error('snapshotEntryPath must stay inside /reviewed-apps/.')
  }

  if (!existsSync(resolved) || !statSync(resolved).isFile()) {
    throw new Error('snapshotEntryPath does not exist in the reviewed app bundle.')
  }

  return resolved
}

async function readReviewedSnapshotManifest(snapshotEntryPath) {
  const manifestPath = new URL('./manifest.json', `http://chatbridge.local${snapshotEntryPath}`).pathname
  const resolvedPath = resolveReviewedSnapshotAssetPath(manifestPath)
  const payload = JSON.parse(await readFile(resolvedPath, 'utf8'))
  return {
    manifestPath,
    payload,
  }
}

function assertReviewedSnapshotMatchesRegistration(record, snapshotManifest) {
  const manifest = record.manifest
  const sameTools =
    JSON.stringify((snapshotManifest.tools || []).map((tool, index) => normalizeToolSchema(tool, index)).sort((a, b) => a.name.localeCompare(b.name))) ===
    JSON.stringify((manifest.tools || []).map((tool, index) => normalizeToolSchema(tool, index)).sort((a, b) => a.name.localeCompare(b.name)))

  if (
    snapshotManifest.id !== manifest.id ||
    snapshotManifest.name !== manifest.name ||
    snapshotManifest.version !== manifest.version ||
    snapshotManifest.authType !== manifest.authType ||
    snapshotManifest.runtime !== 'remote' ||
    JSON.stringify([...(snapshotManifest.authProviders || [])].sort()) !== JSON.stringify([...(manifest.authProviders || [])].sort()) ||
    JSON.stringify([...(snapshotManifest.allowedCapabilities || [])].sort()) !==
      JSON.stringify([...(manifest.allowedCapabilities || [])].sort()) ||
    !sameTools
  ) {
    throw new Error('Reviewed snapshot manifest no longer matches the approved registration manifest.')
  }
}

function buildAppSessionToken(shellSession, manifest, appSessionId) {
  const now = Date.now()
  return encryptJson({
    kind: 'chatbridge-app-session',
    shellUid: shellSession.uid,
    appId: manifest.id,
    appSessionId,
    manifestVersion: manifest.version,
    issuedAt: now,
    expiresAt: now + APP_SESSION_TOKEN_TTL_MS,
  })
}

async function requireApprovedAppSession(req, res, options = {}) {
  const shellSession = requireShellSession(req, res)
  if (!shellSession) {
    logReminderDebug('require-app-session:no-shell-session', {
      host: req.headers.host || null,
      origin: req.headers.origin || null,
    })
    return null
  }

  const encodedToken = normalizeHeaderValue(req.headers[APP_SESSION_TOKEN_HEADER])
  if (!encodedToken) {
    logReminderDebug('require-app-session:missing-header', {
      shellUid: shortUid(shellSession.uid),
      header: APP_SESSION_TOKEN_HEADER,
    })
    sendJson(res, 401, { error: 'Missing app session token.' })
    return null
  }

  let payload
  try {
    payload = decryptJson(encodedToken)
  } catch {
    logReminderDebug('require-app-session:invalid-token', {
      shellUid: shortUid(shellSession.uid),
    })
    sendJson(res, 401, { error: 'Invalid app session token.' })
    return null
  }

  if (
    payload?.kind !== 'chatbridge-app-session' ||
    typeof payload.appId !== 'string' ||
    typeof payload.appSessionId !== 'string' ||
    typeof payload.manifestVersion !== 'string' ||
    typeof payload.shellUid !== 'string' ||
    typeof payload.expiresAt !== 'number'
  ) {
    logReminderDebug('require-app-session:malformed-token', {
      shellUid: shortUid(shellSession.uid),
      payloadKind: payload?.kind || null,
      appId: payload?.appId || null,
      appSessionId: payload?.appSessionId || null,
      manifestVersion: payload?.manifestVersion || null,
      tokenShellUid: shortUid(payload?.shellUid),
    })
    sendJson(res, 401, { error: 'Malformed app session token.' })
    return null
  }

  if (payload.expiresAt < Date.now()) {
    logReminderDebug('require-app-session:expired', {
      shellUid: shortUid(shellSession.uid),
      tokenShellUid: shortUid(payload.shellUid),
      appId: payload.appId,
      appSessionId: payload.appSessionId,
    })
    sendJson(res, 401, { error: 'App session token expired.' })
    return null
  }

  if (payload.shellUid !== shellSession.uid) {
    logReminderDebug('require-app-session:shell-mismatch', {
      shellUid: shortUid(shellSession.uid),
      tokenShellUid: shortUid(payload.shellUid),
      appId: payload.appId,
      appSessionId: payload.appSessionId,
    })
    sendJson(res, 403, { error: 'App session token does not belong to the current saved login session.' })
    return null
  }

  const manifest = await getApprovedCatalogEntryById(getRequestOrigin(req), payload.appId)
  if (!manifest || manifest.version !== payload.manifestVersion) {
    logReminderDebug('require-app-session:manifest-mismatch', {
      shellUid: shortUid(shellSession.uid),
      appId: payload.appId,
      appSessionId: payload.appSessionId,
      tokenVersion: payload.manifestVersion,
      liveVersion: manifest?.version || null,
    })
    sendJson(res, 403, { error: 'App session token does not match an approved app version.' })
    return null
  }

  if (options.requiredAuthProvider && !(manifest.authProviders || []).includes(options.requiredAuthProvider)) {
    logReminderDebug('require-app-session:auth-provider-denied', {
      shellUid: shortUid(shellSession.uid),
      appId: manifest.id,
      appSessionId: payload.appSessionId,
      requiredAuthProvider: options.requiredAuthProvider,
      manifestAuthProviders: manifest.authProviders || [],
    })
    sendJson(res, 403, { error: `${manifest.name} is not approved to use ${options.requiredAuthProvider}.` })
    return null
  }

  if (options.requiredCapability && !(manifest.allowedCapabilities || []).includes(options.requiredCapability)) {
    logReminderDebug('require-app-session:capability-denied', {
      shellUid: shortUid(shellSession.uid),
      appId: manifest.id,
      appSessionId: payload.appSessionId,
      requiredCapability: options.requiredCapability,
      manifestCapabilities: manifest.allowedCapabilities || [],
    })
    sendJson(res, 403, { error: `${manifest.name} is not approved to use ${options.requiredCapability}.` })
    return null
  }

  return {
    shellSession,
    manifest,
    appSession: payload,
  }
}

function isAllowedRegistrationManifestUrl(value) {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:') {
      return true
    }
    if (url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) {
      return true
    }
    return false
  } catch {
    return false
  }
}

function requireNonEmptyString(value, fieldName) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Missing ${fieldName}`)
  }
  return value.trim()
}

function normalizeToolSchema(tool, index) {
  const name = requireNonEmptyString(tool?.name, `tools[${index}].name`)
  const description = requireNonEmptyString(tool?.description, `tools[${index}].description`)
  const parameters =
    tool?.parameters && typeof tool.parameters === 'object' && !Array.isArray(tool.parameters) ? tool.parameters : {}

  return {
    name,
    description,
    parameters,
  }
}

function normalizeRemoteRegistrationManifest(manifestUrl, payload) {
  const id = requireNonEmptyString(payload?.id, 'manifest.id')
  const name = requireNonEmptyString(payload?.name, 'manifest.name')
  const description = requireNonEmptyString(payload?.description, 'manifest.description')
  const version = requireNonEmptyString(payload?.version, 'manifest.version')
  const runtime = requireNonEmptyString(payload?.runtime, 'manifest.runtime')
  const authType = requireNonEmptyString(payload?.authType, 'manifest.authType')

  if (runtime !== 'remote') {
    throw new Error('Only remote third-party apps can use the registration API')
  }

  if (!REGISTRATION_ALLOWED_AUTH_TYPES.has(authType)) {
    throw new Error(`Unsupported manifest.authType: ${authType}`)
  }

  const entryUrl = new URL(requireNonEmptyString(payload?.entryUrl, 'manifest.entryUrl'), manifestUrl).toString()
  const manifestOrigin = new URL(manifestUrl).origin
  const entryOrigin = new URL(entryUrl).origin

  if (entryOrigin !== manifestOrigin) {
    throw new Error('manifest.entryUrl must resolve to the same origin as manifestUrl')
  }

  const authProviders = Array.isArray(payload?.authProviders) ? payload.authProviders : []
  for (const provider of authProviders) {
    if (!REGISTRATION_ALLOWED_AUTH_PROVIDERS.has(provider)) {
      throw new Error(`Unsupported auth provider: ${provider}`)
    }
  }

  const allowedCapabilities = Array.isArray(payload?.allowedCapabilities) ? payload.allowedCapabilities : []
  for (const capability of allowedCapabilities) {
    if (!REGISTRATION_ALLOWED_CAPABILITIES.has(capability)) {
      throw new Error(`Unsupported platform capability: ${capability}`)
    }
  }

  const suggestedDockHeight = Number(payload?.suggestedDockHeight)
  if (!Number.isFinite(suggestedDockHeight) || suggestedDockHeight <= 0) {
    throw new Error('manifest.suggestedDockHeight must be a positive number')
  }

  const tools = Array.isArray(payload?.tools) ? payload.tools.map((tool, index) => normalizeToolSchema(tool, index)) : []
  if (!tools.length) {
    throw new Error('manifest.tools must include at least one tool')
  }

  const presentation =
    payload?.presentation && typeof payload.presentation === 'object' && !Array.isArray(payload.presentation)
      ? {
          launchLabel:
            typeof payload.presentation.launchLabel === 'string' ? payload.presentation.launchLabel.trim() || undefined : undefined,
          iconLabel:
            typeof payload.presentation.iconLabel === 'string' ? payload.presentation.iconLabel.trim() || undefined : undefined,
          iconBackground:
            typeof payload.presentation.iconBackground === 'string'
              ? payload.presentation.iconBackground.trim() || undefined
              : undefined,
          iconForeground:
            typeof payload.presentation.iconForeground === 'string'
              ? payload.presentation.iconForeground.trim() || undefined
              : undefined,
          categoryLabel:
            typeof payload.presentation.categoryLabel === 'string'
              ? payload.presentation.categoryLabel.trim() || undefined
              : undefined,
          artworkPath:
            typeof payload.presentation.artworkPath === 'string' ? payload.presentation.artworkPath.trim() || undefined : undefined,
          artworkAlt:
            typeof payload.presentation.artworkAlt === 'string' ? payload.presentation.artworkAlt.trim() || undefined : undefined,
        }
      : undefined

  return {
    id,
    name,
    description,
    version,
    runtime: 'remote',
    authType,
    authProviders,
    allowedCapabilities,
    entryUrl,
    origin: entryOrigin,
    allowedOrigins: [entryOrigin],
    suggestedDockHeight,
    presentation,
    tools,
  }
}

async function handleRegistrationCollection(req, res) {
  if (req.method === 'OPTIONS') {
    sendOpenCors(res)
    res.writeHead(204)
    res.end()
    return
  }

  if (req.method === 'GET') {
    if (!requireRegistrationAdmin(req, res)) {
      return
    }
    try {
      const requests = await readRegistrationRecords()
      return sendJson(res, 200, { requests })
    } catch (error) {
      if (error instanceof Error && error.message === registrationStorageUnavailableError().message) {
        return sendJson(res, 503, { error: error.message })
      }
      throw error
    }
  }

  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'GET,POST,OPTIONS' })
    res.end()
    return
  }

  sendOpenCors(res)

  let payload
  try {
    const requestBody = await readRequestBody(req)
    payload = requestBody.length ? JSON.parse(requestBody.toString('utf8')) : {}
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON body' })
  }

  if (!isAllowedRegistrationManifestUrl(payload?.manifestUrl)) {
    return sendJson(res, 400, {
      error: 'manifestUrl must be https, or http on localhost during development',
    })
  }

  const requestedEnvironment = payload?.requestedEnvironment === 'production' ? 'production' : 'staging'
  const submitterName = typeof payload?.submitterName === 'string' ? payload.submitterName.trim() : ''
  const submitterEmail = typeof payload?.submitterEmail === 'string' ? payload.submitterEmail.trim() : ''
  const notes = typeof payload?.notes === 'string' ? payload.notes.trim() : ''

  try {
    const manifestResponse = await fetch(payload.manifestUrl, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })

    if (!manifestResponse.ok) {
      return sendJson(res, 400, {
        error: `Could not fetch manifestUrl (${manifestResponse.status})`,
      })
    }

    const manifestPayload = await manifestResponse.json()
    const normalizedManifest = normalizeRemoteRegistrationManifest(payload.manifestUrl, manifestPayload)
    const requests = await readRegistrationRecords()
    const existing = requests.find(
      (request) =>
        request.manifestUrl === payload.manifestUrl &&
        request.manifest?.id === normalizedManifest.id &&
        request.manifest?.version === normalizedManifest.version &&
        request.status === 'pending'
    )

    if (existing) {
      return sendJson(res, 409, {
        error: 'A pending registration already exists for this manifest version',
        request: sanitizeRegistrationRecord(existing),
      })
    }

    const now = new Date().toISOString()
    const record = {
      id: randomId(),
      status: 'pending',
      createdAt: now,
      updatedAt: now,
      manifestUrl: payload.manifestUrl,
      requestedEnvironment,
      manifest: normalizedManifest,
      submitterName: submitterName || undefined,
      submitterEmail: submitterEmail || undefined,
      notes: notes || undefined,
    }

    requests.unshift(record)
    await writeRegistrationRecords(requests)
    void recordChatbridgeTrace(req, {
      kind: 'chatbridge.registration.submitted',
      appId: normalizedManifest.id,
      appName: normalizedManifest.name,
      source: 'registration-intake',
      metadata: {
        requestId: record.id,
        requestedEnvironment,
        manifestVersion: normalizedManifest.version,
        authType: normalizedManifest.authType,
        authProviders: normalizedManifest.authProviders,
        toolNames: normalizedManifest.tools.map((tool) => tool.name),
      },
    })
    return sendJson(res, 201, { ok: true, request: sanitizeRegistrationRecord(record) })
  } catch (error) {
    console.error('[chatbridge-registration] submission failed', error)
    const message = error instanceof Error ? error.message : 'Registration failed'
    const statusCode = message === registrationStorageUnavailableError().message ? 503 : 400
    return sendJson(res, statusCode, { error: message })
  }
}

async function handleRegistrationItem(req, res, url) {
  if (req.method === 'OPTIONS') {
    sendOpenCors(res)
    res.writeHead(204)
    res.end()
    return
  }

  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET,OPTIONS' })
    res.end()
    return
  }

  if (!requireRegistrationAdmin(req, res)) {
    return
  }

  const requestId = url.pathname.split('/').filter(Boolean).at(-1)
  let requests
  try {
    requests = await readRegistrationRecords()
  } catch (error) {
    if (error instanceof Error && error.message === registrationStorageUnavailableError().message) {
      return sendJson(res, 503, { error: error.message })
    }
    throw error
  }
  const request = requests.find((entry) => entry.id === requestId)

  if (!request) {
    return sendJson(res, 404, { error: 'Registration request not found' })
  }

  return sendJson(res, 200, { request })
}

async function handleRegistrationReviewAction(req, res, url) {
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' })
    res.end()
    return
  }

  if (!requireRegistrationAdmin(req, res)) {
    return
  }

  const requestId = url.pathname.split('/').filter(Boolean).at(-2)
  let payload
  try {
    const requestBody = await readRequestBody(req)
    payload = requestBody.length ? JSON.parse(requestBody.toString('utf8')) : {}
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON body' })
  }

  const decision = payload?.decision === 'reject' ? 'rejected' : payload?.decision === 'approve' ? 'approved' : null
  if (!decision) {
    return sendJson(res, 400, { error: 'decision must be approve or reject.' })
  }

  const requests = await readRegistrationRecords()
  const index = requests.findIndex((entry) => entry.id === requestId)
  if (index === -1) {
    return sendJson(res, 404, { error: 'Registration request not found' })
  }

  const now = new Date().toISOString()
  const current = requests[index]
  const nextRecord = {
    ...current,
    status: decision,
    updatedAt: now,
    review: {
      decision,
      reviewedAt: now,
      reviewerId: typeof payload?.reviewerId === 'string' ? payload.reviewerId.trim() || undefined : undefined,
      reviewerName: typeof payload?.reviewerName === 'string' ? payload.reviewerName.trim() || undefined : undefined,
      notes: typeof payload?.reviewNotes === 'string' ? payload.reviewNotes.trim() || undefined : undefined,
    },
    publication: decision === 'rejected' ? undefined : current.publication,
  }

  requests[index] = nextRecord
  await writeRegistrationRecords(requests)
  void recordChatbridgeTrace(req, {
    kind: 'chatbridge.registration.reviewed',
    appId: current.manifest.id,
    appName: current.manifest.name,
    source: 'registration-review',
    metadata: {
      requestId,
      decision,
      status: nextRecord.status,
    },
  })
  await appendAuditLog({
    type: 'registration.review',
    area: 'chatbridge-registration',
    details: {
      requestId,
      appId: current.manifest.id,
      decision,
      reviewerId: nextRecord.review?.reviewerId || null,
      reviewerName: nextRecord.review?.reviewerName || null,
    },
  })
  return sendJson(res, 200, { ok: true, request: nextRecord })
}

async function handleRegistrationPublishAction(req, res, url) {
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' })
    res.end()
    return
  }

  if (!requireRegistrationAdmin(req, res)) {
    return
  }

  const requestId = url.pathname.split('/').filter(Boolean).at(-2)
  let payload
  try {
    const requestBody = await readRequestBody(req)
    payload = requestBody.length ? JSON.parse(requestBody.toString('utf8')) : {}
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON body' })
  }

  const environment = payload?.environment === 'production' ? 'production' : payload?.environment === 'staging' ? 'staging' : null
  const snapshotEntryPath = typeof payload?.snapshotEntryPath === 'string' ? payload.snapshotEntryPath.trim() : ''
  if (!environment || !snapshotEntryPath) {
    return sendJson(res, 400, { error: 'environment and snapshotEntryPath are required.' })
  }

  const requests = await readRegistrationRecords()
  const index = requests.findIndex((entry) => entry.id === requestId)
  if (index === -1) {
    return sendJson(res, 404, { error: 'Registration request not found' })
  }

  const current = requests[index]
  if (current.status !== 'approved' && current.status !== 'published' && current.status !== 'disabled') {
    return sendJson(res, 409, { error: 'Only approved apps can be published.' })
  }

  try {
    resolveReviewedSnapshotAssetPath(snapshotEntryPath)
    const { manifestPath, payload: snapshotManifest } = await readReviewedSnapshotManifest(snapshotEntryPath)
    assertReviewedSnapshotMatchesRegistration(current, snapshotManifest)

    const now = new Date().toISOString()
    const nextRecord = {
      ...current,
      status: 'published',
      updatedAt: now,
      disablement: undefined,
      publication: {
        environment,
        publishedAt: now,
        reviewerId: typeof payload?.reviewerId === 'string' ? payload.reviewerId.trim() || undefined : undefined,
        reviewerName: typeof payload?.reviewerName === 'string' ? payload.reviewerName.trim() || undefined : undefined,
        notes: typeof payload?.publishNotes === 'string' ? payload.publishNotes.trim() || undefined : undefined,
        snapshotEntryPath,
        snapshotManifestPath: manifestPath,
        snapshotVersion: current.manifest.version,
      },
    }

    requests[index] = nextRecord
    await writeRegistrationRecords(requests)
    void recordChatbridgeTrace(req, {
      kind: 'chatbridge.registration.published',
      appId: current.manifest.id,
      appName: current.manifest.name,
      source: 'registration-publish',
      metadata: {
        requestId,
        environment,
        snapshotEntryPath,
        snapshotVersion: current.manifest.version,
      },
    })
    await appendAuditLog({
      type: 'registration.publish',
      area: 'chatbridge-registration',
      details: {
        requestId,
        appId: current.manifest.id,
        environment,
        snapshotEntryPath,
        reviewerId: nextRecord.publication?.reviewerId || null,
        reviewerName: nextRecord.publication?.reviewerName || null,
      },
    })
    return sendJson(res, 200, { ok: true, request: nextRecord })
  } catch (error) {
    return sendJson(res, 400, {
      error: error instanceof Error ? error.message : 'Failed to publish registration.',
    })
  }
}

async function handleRegistrationDisableAction(req, res, url) {
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' })
    res.end()
    return
  }

  if (!requireRegistrationAdmin(req, res)) {
    return
  }

  const requestId = url.pathname.split('/').filter(Boolean).at(-2)
  let payload
  try {
    const requestBody = await readRequestBody(req)
    payload = requestBody.length ? JSON.parse(requestBody.toString('utf8')) : {}
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON body' })
  }

  const requests = await readRegistrationRecords()
  const index = requests.findIndex((entry) => entry.id === requestId)
  if (index === -1) {
    return sendJson(res, 404, { error: 'Registration request not found' })
  }

  const current = requests[index]
  if (current.status !== 'published' && current.status !== 'disabled') {
    return sendJson(res, 409, { error: 'Only published apps can be disabled.' })
  }

  const now = new Date().toISOString()
  const nextRecord = {
    ...current,
    status: 'disabled',
    updatedAt: now,
    disablement: {
      disabledAt: now,
      reviewerId: typeof payload?.reviewerId === 'string' ? payload.reviewerId.trim() || undefined : undefined,
      reviewerName: typeof payload?.reviewerName === 'string' ? payload.reviewerName.trim() || undefined : undefined,
      notes: typeof payload?.disableNotes === 'string' ? payload.disableNotes.trim() || undefined : undefined,
    },
  }

  requests[index] = nextRecord
  await writeRegistrationRecords(requests)
  void recordChatbridgeTrace(req, {
    kind: 'chatbridge.registration.disabled',
    appId: current.manifest.id,
    appName: current.manifest.name,
    source: 'registration-disable',
    metadata: {
      requestId,
      status: nextRecord.status,
    },
  })
  await appendAuditLog({
    type: 'registration.disable',
    area: 'chatbridge-registration',
    details: {
      requestId,
      appId: current.manifest.id,
      reviewerId: nextRecord.disablement?.reviewerId || null,
      reviewerName: nextRecord.disablement?.reviewerName || null,
    },
  })
  return sendJson(res, 200, { ok: true, request: nextRecord })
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

    if (url.pathname === '/api/auth/session/start') {
      return await handleShellSessionStart(req, res, url)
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

    if (url.pathname === '/api/chatbridge/registrations') {
      return await handleRegistrationCollection(req, res)
    }

    if (url.pathname.startsWith('/api/chatbridge/registrations/')) {
      if (url.pathname.endsWith('/review')) {
        return await handleRegistrationReviewAction(req, res, url)
      }

      if (url.pathname.endsWith('/publish')) {
        return await handleRegistrationPublishAction(req, res, url)
      }

      if (url.pathname.endsWith('/disable')) {
        return await handleRegistrationDisableAction(req, res, url)
      }

      return await handleRegistrationItem(req, res, url)
    }

    if (url.pathname === '/api/chatbridge/catalog') {
      const forwardedProtoHeader = req.headers['x-forwarded-proto']
      const forwardedProto = Array.isArray(forwardedProtoHeader) ? forwardedProtoHeader[0] : forwardedProtoHeader
      const protocol = forwardedProto || 'http'
      const apps = await readApprovedCatalog(`${protocol}://${req.headers.host || 'localhost'}`)
      void recordChatbridgeTrace(req, {
        kind: 'chatbridge.catalog.served',
        source: 'platform-route',
        metadata: {
          appCount: apps.length,
          appIds: apps.map((app) => app.id),
        },
      })
      return sendJson(res, 200, { apps })
    }

    if (url.pathname === '/api/chatbridge/app-session-token') {
      return await handleAppSessionToken(req, res)
    }

    if (url.pathname === '/api/chatbridge/trace') {
      return await handleChatbridgeTrace(req, res)
    }

    if (url.pathname === '/api/chatbridge/auth/google/status') {
      return await handleAppScopedGoogleStatus(req, res)
    }

    if (url.pathname === '/api/chatbridge/capabilities/google-calendar/create') {
      return await handleCalendarCreate(req, res)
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
    if (assetPath) {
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

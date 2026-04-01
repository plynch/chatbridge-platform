import { createReadStream, existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Readable } from 'node:stream'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rendererDir = path.resolve(__dirname, '../release/app/dist/renderer')
const port = Number.parseInt(process.env.PORT || '3000', 10)

await loadLocalEnv()

const openRouterBaseUrl = normalizeOpenRouterBaseUrl(
  (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/$/, ''),
)
const openRouterKey = process.env.OPENROUTER_API_KEY || ''
const openRouterSiteName = process.env.OPENROUTER_SITE_NAME || 'ChatBridge'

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

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)

    if (url.pathname === '/healthz') {
      return sendJson(res, 200, { ok: true })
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

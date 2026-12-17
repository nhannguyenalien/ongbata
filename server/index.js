// Standalone Node HTTP server that replays the Cloudflare Pages Functions
// file-based routing under functions/api/** (same onRequestGet/Post/... and
// context.{request,env,params,data,next} contract) plus static serving of
// the Vite build output — so this app can run in a plain Docker container
// instead of on Cloudflare Pages.
import http from 'node:http'
import { readdirSync, existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, join, dirname, normalize, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Readable } from 'node:stream'
import { createFsPhotoStore } from '../lib/storage-node.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const DIST_DIR = join(ROOT, 'dist')
const API_DIR = join(ROOT, 'functions', 'api')
const PORT = Number(process.env.PORT) || 8080

const env = {
  DATABASE_URL: process.env.DATABASE_URL,
  SESSION_SECRET: process.env.SESSION_SECRET,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  RESEND_FROM: process.env.RESEND_FROM,
  WHOP_WEBHOOK_SECRET: process.env.WHOP_WEBHOOK_SECRET,
  WHOP_PLAN_ID_PREMIUM: process.env.WHOP_PLAN_ID_PREMIUM,
  WHOP_PLAN_ID_PREMIUM_MONTHLY: process.env.WHOP_PLAN_ID_PREMIUM_MONTHLY,
  WHOP_CHECKOUT_URL_PREMIUM: process.env.WHOP_CHECKOUT_URL_PREMIUM,
  WHOP_CHECKOUT_URL_PREMIUM_MONTHLY: process.env.WHOP_CHECKOUT_URL_PREMIUM_MONTHLY,
  WHOP_PORTAL_URL: process.env.WHOP_PORTAL_URL,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  PHOTOS: createFsPhotoStore(process.env.PHOTOS_DIR || join(ROOT, 'data', 'photos')),
}

// --- Route table, built once from functions/api/** at startup ---

function scanRoutes() {
  const files = readdirSync(API_DIR, { recursive: true }).filter(
    (f) => f.endsWith('.js') && !f.endsWith('_middleware.js')
  )
  const routes = []
  for (const relPath of files) {
    const noExt = relPath.slice(0, -3)
    const segments = noExt.split(sep).filter(Boolean)
    if (segments[segments.length - 1] === 'index') segments.pop()
    const isCatchAll = segments.some((s) => s.startsWith('[['))
    routes.push({ segments, filePath: join(API_DIR, relPath), isCatchAll })
  }
  routes.sort((a, b) => (a.isCatchAll === b.isCatchAll ? 0 : a.isCatchAll ? 1 : -1))
  return routes
}

function matchRoute(routes, reqSegments) {
  for (const route of routes) {
    if (route.isCatchAll) continue
    if (route.segments.length !== reqSegments.length) continue
    const params = {}
    let ok = true
    for (let i = 0; i < route.segments.length; i++) {
      const seg = route.segments[i]
      if (seg.startsWith('[') && seg.endsWith(']')) {
        params[seg.slice(1, -1)] = decodeURIComponent(reqSegments[i])
      } else if (seg !== reqSegments[i]) {
        ok = false
        break
      }
    }
    if (ok) return { route, params }
  }
  const catchAll = routes.find((r) => r.isCatchAll)
  return catchAll ? { route: catchAll, params: {} } : null
}

const routes = scanRoutes()
const middlewarePath = join(API_DIR, '_middleware.js')
const middlewareModule = existsSync(middlewarePath)
  ? await import(pathToFileURL(middlewarePath).href)
  : null

const moduleCache = new Map()
async function loadModule(filePath) {
  if (!moduleCache.has(filePath)) {
    moduleCache.set(filePath, await import(pathToFileURL(filePath).href))
  }
  return moduleCache.get(filePath)
}

const METHOD_EXPORT = {
  GET: 'onRequestGet',
  POST: 'onRequestPost',
  PATCH: 'onRequestPatch',
  PUT: 'onRequestPut',
  DELETE: 'onRequestDelete',
}

async function handleApi(req, res, url) {
  const reqSegments = url.pathname
    .replace(/^\/api\/?/, '')
    .split('/')
    .filter(Boolean)
  const matched = matchRoute(routes, reqSegments)
  if (!matched) {
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Không tìm thấy.' }))
    return
  }

  const mod = await loadModule(matched.route.filePath)
  const handlerName = matched.route.isCatchAll ? 'onRequest' : METHOD_EXPORT[req.method]
  const handler = mod[handlerName]

  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const bodyBuffer = chunks.length ? Buffer.concat(chunks) : undefined

  const fetchRequest = new Request(url, {
    method: req.method,
    headers: req.headers,
    body: ['GET', 'HEAD'].includes(req.method) ? undefined : bodyBuffer,
  })

  const context = {
    request: fetchRequest,
    env,
    params: matched.params,
    data: {},
    next: async () => {
      if (!handler) {
        return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
          status: 405,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return handler(context)
    },
  }

  const response = middlewareModule?.onRequest
    ? await middlewareModule.onRequest(context)
    : await context.next()

  await sendResponse(res, response)
}

async function sendResponse(res, response) {
  const headers = {}
  for (const [k, v] of response.headers) headers[k] = v
  res.writeHead(response.status, headers)
  if (response.body) {
    Readable.fromWeb(response.body).pipe(res)
  } else {
    res.end()
  }
}

// --- Static file serving (Vite build output) ---

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
}

async function handleStatic(req, res, url) {
  let pathname = url.pathname === '/' ? '/index.html' : url.pathname
  const resolved = normalize(join(DIST_DIR, pathname))
  if (!resolved.startsWith(DIST_DIR)) {
    res.writeHead(400)
    res.end()
    return
  }

  try {
    const st = statSync(resolved)
    if (st.isDirectory()) throw Object.assign(new Error('is a directory'), { code: 'ENOENT' })
    const body = await readFile(resolved)
    res.writeHead(200, {
      'Content-Type': MIME[extname(resolved)] || 'application/octet-stream',
      'Cache-Control': resolved.endsWith('.html') ? 'no-cache' : 'public, max-age=31536000, immutable',
    })
    res.end(body)
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' })
    res.end('Not found')
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
  const run = url.pathname.startsWith('/api/') ? handleApi : handleStatic
  run(req, res, url).catch((err) => {
    console.error(err)
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Lỗi máy chủ.' }))
    } else {
      res.end()
    }
  })
})

server.listen(PORT, () => {
  console.log(`giaphaongbata server listening on :${PORT}`)
})

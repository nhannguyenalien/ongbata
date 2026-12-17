import { hash as bcryptHash, compare as bcryptCompare } from 'bcryptjs'
import { base64UrlEncode, base64UrlDecode } from './base64url.js'

const BCRYPT_COST = 10
export const SESSION_COOKIE = 'gp_session'
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60 // 30 days

export function hashPassword(password) {
  return bcryptHash(password, BCRYPT_COST)
}

export function verifyPassword(password, hash) {
  return bcryptCompare(password, hash)
}

export function randomPasswordHash() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const random = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  return hashPassword(random) // account can only ever be reached via a linked login (e.g. Google), never a guessed password
}

async function getHmacKey(secret) {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  )
}

export async function signSession(payload, secret) {
  return signScopedToken(payload, secret, SESSION_MAX_AGE_SECONDS)
}

export async function verifySession(cookieValue, secret) {
  return verifyScopedToken(cookieValue, secret)
}

export async function signScopedToken(payload, secret, ttlSeconds) {
  const body = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds }
  const bodyB64 = base64UrlEncode(new TextEncoder().encode(JSON.stringify(body)))
  const key = await getHmacKey(secret)
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(bodyB64))
  const sigB64 = base64UrlEncode(new Uint8Array(signature))
  return `${bodyB64}.${sigB64}`
}

export async function verifyScopedToken(token, secret, expectedPurpose) {
  if (!token || !secret) return null

  try {
    const [bodyB64, sigB64] = token.split('.')
    if (!bodyB64 || !sigB64) return null

    const key = await getHmacKey(secret)
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      base64UrlDecode(sigB64),
      new TextEncoder().encode(bodyB64)
    )
    if (!valid) return null

    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(bodyB64)))
    if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null
    if (expectedPurpose && payload.purpose !== expectedPurpose) return null
    return payload
  } catch {
    // Malformed/tampered token (bad base64, corrupt JSON, wrong length, etc) — treat as invalid.
    return null
  }
}

export function serializeSessionCookie(value) {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SECONDS}`
}

export function serializeLogoutCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
}

export function parseCookies(request) {
  const header = request.headers.get('Cookie') || ''
  const cookies = {}
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (!name) continue
    cookies[name] = decodeURIComponent(rest.join('='))
  }
  return cookies
}

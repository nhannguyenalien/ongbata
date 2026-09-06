import { base64UrlDecode, base64UrlDecodeToString } from './base64url.js'

const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs'
const VALID_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com'])

async function importGoogleKey(jwk) {
  return crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
}

/**
 * Verifies a Google "Sign In With Google" ID token (a signed JWT) against
 * Google's public keys. Returns the verified payload, or null if the token
 * is malformed, unsigned by Google, expired, for the wrong client, or the
 * email on it isn't Google-verified.
 */
export async function verifyGoogleIdToken(idToken, clientId) {
  try {
    const [headerB64, payloadB64, sigB64] = idToken.split('.')
    if (!headerB64 || !payloadB64 || !sigB64) return null

    const header = JSON.parse(base64UrlDecodeToString(headerB64))
    if (header.alg !== 'RS256') return null

    const jwksRes = await fetch(JWKS_URL)
    if (!jwksRes.ok) return null
    const { keys } = await jwksRes.json()
    const jwk = keys.find((k) => k.kid === header.kid)
    if (!jwk) return null

    const key = await importGoogleKey(jwk)
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      base64UrlDecode(sigB64),
      new TextEncoder().encode(`${headerB64}.${payloadB64}`)
    )
    if (!valid) return null

    const payload = JSON.parse(base64UrlDecodeToString(payloadB64))
    if (!VALID_ISSUERS.has(payload.iss)) return null
    if (payload.aud !== clientId) return null
    if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null
    if (!payload.email || !payload.email_verified) return null

    return payload
  } catch {
    return null
  }
}

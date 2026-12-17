import { HttpError } from './http.js'

const DEFAULT_WHOP_PLANS = {
  premium: {
    year: 'plan_K1YY1M32AdWcO',
    month: 'plan_kUYoxupg7qFAm',
  },
}

const DEFAULT_WHOP_PORTAL_URL = 'https://whop.com/hub'
const WEBHOOK_TOLERANCE_SECONDS = 300

export function resolveWhopCheckoutUrl(env, { planId, billingInterval = 'year', whopPlanId, customerEmail }) {
  const key = planId.toUpperCase()
  const isMonthly = billingInterval === 'month'
  const explicitUrl = isMonthly
    ? env[`WHOP_CHECKOUT_URL_${key}_MONTHLY`]
    : env[`WHOP_CHECKOUT_URL_${key}`]
  const resolvedPlanId = isMonthly
    ? env[`WHOP_PLAN_ID_${key}_MONTHLY`] || DEFAULT_WHOP_PLANS[planId]?.month
    : env[`WHOP_PLAN_ID_${key}`] || whopPlanId || DEFAULT_WHOP_PLANS[planId]?.year

  const baseUrl = explicitUrl || (resolvedPlanId ? `https://whop.com/checkout/${resolvedPlanId}` : null)
  if (!baseUrl) {
    throw new HttpError('Gói cước này chưa được cấu hình để thanh toán.', 503)
  }

  const url = new URL(baseUrl)
  if (customerEmail) {
    url.searchParams.set('email', customerEmail)
    url.searchParams.set('email.disabled', '1')
  }
  return url.toString()
}

export function getWhopPortalUrl(env) {
  return env.WHOP_PORTAL_URL || DEFAULT_WHOP_PORTAL_URL
}

function decodeBase64ToBytes(b64) {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function encodeBytesToBase64(bytes) {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

function constantTimeEquals(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function getSecretKeyBytes(secret) {
  if (secret.startsWith('whsec_')) {
    return decodeBase64ToBytes(secret.slice('whsec_'.length))
  }
  // Whop Standard Webhooks secrets start with `ws_` and are used as raw UTF-8 bytes.
  return new TextEncoder().encode(secret)
}

async function computeHmacSha256Base64(secretBytes, message) {
  const key = await crypto.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return encodeBytesToBase64(new Uint8Array(sig))
}

/**
 * Verifies Whop Standard Webhooks headers (`webhook-id`, `webhook-timestamp`, `webhook-signature`).
 */
export async function verifyWhopWebhookSignature(rawBody, headers, secret) {
  if (!secret) return false

  const webhookId = headers.get('webhook-id')
  const webhookTimestamp = headers.get('webhook-timestamp')
  const webhookSignature = headers.get('webhook-signature')
  if (!webhookId || !webhookTimestamp || !webhookSignature) return false

  const ts = Number(webhookTimestamp)
  if (!Number.isFinite(ts)) return false
  const nowSec = Math.floor(Date.now() / 1000)
  if (Math.abs(nowSec - ts) > WEBHOOK_TOLERANCE_SECONDS) return false

  const signedContent = `${webhookId}.${webhookTimestamp}.${rawBody}`
  const expected = await computeHmacSha256Base64(getSecretKeyBytes(secret), signedContent)

  const candidates = webhookSignature
    .trim()
    .split(/\s+/)
    .map((part) => {
      if (part.startsWith('v1,')) return part.slice(3)
      if (part.startsWith('v1=')) return part.slice(3)
      return null
    })
    .filter(Boolean)

  return candidates.some((sig) => constantTimeEquals(expected, sig))
}

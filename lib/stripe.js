import { HttpError } from './http.js'

const API_BASE = 'https://api.stripe.com/v1'

export function isStripeConfigured(env) {
  return Boolean(env.STRIPE_SECRET_KEY)
}

// Stripe's form-encoded API expects nested params as bracket-notation keys,
// e.g. {line_items: [{price: 'x', quantity: 1}]} -> "line_items[0][price]=x&line_items[0][quantity]=1".
function flattenParams(params, prefix = '', out = new URLSearchParams()) {
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue
    const paramKey = prefix ? `${prefix}[${key}]` : key
    if (Array.isArray(value)) {
      value.forEach((item, i) => flattenParams({ [i]: item }, paramKey, out))
    } else if (typeof value === 'object') {
      flattenParams(value, paramKey, out)
    } else {
      out.append(paramKey, String(value))
    }
  }
  return out
}

async function stripeRequest(env, path, params) {
  if (!isStripeConfigured(env)) {
    throw new HttpError('Thanh toán chưa được cấu hình (thiếu STRIPE_SECRET_KEY).', 503)
  }

  const res = await fetch(`${API_BASE}/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: flattenParams(params),
  })

  const body = await res.json()
  if (!res.ok) {
    throw new HttpError(body?.error?.message || `Yêu cầu Stripe thất bại (${res.status}).`, 502)
  }
  return body
}

export function createCheckoutSession(env, { priceId, customerEmail, clientReferenceId, successUrl, cancelUrl }) {
  return stripeRequest(env, 'checkout/sessions', {
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: 1 }],
    customer_email: customerEmail,
    client_reference_id: clientReferenceId,
    success_url: successUrl,
    cancel_url: cancelUrl,
  })
}

export function createPortalSession(env, { customerId, returnUrl }) {
  return stripeRequest(env, 'billing_portal/sessions', {
    customer: customerId,
    return_url: returnUrl,
  })
}

async function hmacSha256Hex(secret, message) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function constantTimeEquals(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Verifies a Stripe webhook `Stripe-Signature` header against the raw request body. */
export async function verifyStripeWebhookSignature(rawBody, signatureHeader, secret) {
  if (!signatureHeader) return false

  const parts = Object.fromEntries(
    signatureHeader.split(',').map((kv) => {
      const [k, v] = kv.split('=')
      return [k, v]
    })
  )
  if (!parts.t || !parts.v1) return false

  const expected = await hmacSha256Hex(secret, `${parts.t}.${rawBody}`)
  return constantTimeEquals(expected, parts.v1)
}

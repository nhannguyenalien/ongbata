import { getDb } from '../../../lib/db.js'
import { verifyWhopWebhookSignature } from '../../../lib/whop.js'
import { errorResponse, json } from '../../../lib/http.js'

const ACTIVATE_EVENTS = new Set(['membership.activated', 'membership.went_valid', 'payment.succeeded'])
const DEACTIVATE_EVENTS = new Set(['membership.deactivated', 'membership.went_invalid', 'refund.created'])
const UPDATE_EVENTS = new Set(['membership.updated', 'membership.cancel_at_period_end_changed'])
const DOWNGRADE_STATUSES = new Set(['canceled', 'cancelled', 'expired', 'past_due', 'unpaid', 'revoked', 'refunded'])

function extractEmail(data) {
  const raw =
    data?.user?.email ||
    data?.member?.email ||
    data?.customer?.email ||
    data?.email ||
    null
  return typeof raw === 'string' && raw.includes('@') ? raw.trim().toLowerCase() : null
}

function extractPeriodEnd(data) {
  const raw = data?.current_period_end || data?.renewal_period_end || data?.expires_at || null
  if (!raw) return null
  if (typeof raw === 'number') {
    const ms = raw > 1e12 ? raw : raw * 1000
    return new Date(ms).toISOString()
  }
  const parsed = Date.parse(raw)
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString()
}

async function findTargetUser(sql, { userId, membershipId, whopUserId, email }) {
  if (userId) {
    const rows = await sql`select id from users where id = ${userId} limit 1`
    if (rows.length > 0) return rows[0].id
  }
  if (membershipId) {
    try {
      const rows = await sql`select id from users where whop_membership_id = ${membershipId} limit 1`
      if (rows.length > 0) return rows[0].id
    } catch {
      // Column may not exist yet if migration 0008 isn't applied.
    }
  }
  if (whopUserId) {
    try {
      const rows = await sql`select id from users where whop_user_id = ${whopUserId} limit 1`
      if (rows.length > 0) return rows[0].id
    } catch {
      // Ignore if column doesn't exist yet.
    }
  }
  if (email) {
    const rows = await sql`select id from users where lower(email) = ${email} limit 1`
    if (rows.length > 0) return rows[0].id
  }
  return null
}

async function updateUserSubscription(sql, targetUserId, { planId, status, membershipId, whopUserId, periodEnd }) {
  try {
    await sql`
      update users set
        plan_id = ${planId},
        subscription_status = ${status},
        whop_membership_id = coalesce(${membershipId}, whop_membership_id),
        whop_user_id = coalesce(${whopUserId}, whop_user_id),
        current_period_end = coalesce(${periodEnd}::timestamptz, current_period_end)
      where id = ${targetUserId}
    `
  } catch {
    await sql`
      update users set
        plan_id = ${planId},
        subscription_status = ${status},
        current_period_end = coalesce(${periodEnd}::timestamptz, current_period_end)
      where id = ${targetUserId}
    `
  }
}

export async function onRequestPost(context) {
  const { request, env } = context

  if (!env.WHOP_WEBHOOK_SECRET) {
    return errorResponse('Webhook Whop chưa được cấu hình.', 503)
  }

  const rawBody = await request.text()
  const valid = await verifyWhopWebhookSignature(rawBody, request.headers, env.WHOP_WEBHOOK_SECRET)
  if (!valid) {
    return errorResponse('Chữ ký webhook Whop không hợp lệ.', 400)
  }

  let event
  try {
    event = JSON.parse(rawBody)
  } catch {
    return errorResponse('Nội dung webhook không hợp lệ.', 400)
  }

  const eventType = event.type || event.action || ''
  const data = event.data || {}
  const membershipId =
    (typeof data.membership_id === 'string' && data.membership_id) ||
    (typeof data.id === 'string' && data.id.startsWith('mem_') ? data.id : null)
  const whopUserId = data.user_id || data.user?.id || null
  const email = extractEmail(data)
  const userId = data.metadata?.user_id || null
  const periodEnd = extractPeriodEnd(data)

  const sql = getDb(context)

  try {
    const targetUserId = await findTargetUser(sql, { userId, membershipId, whopUserId, email })
    if (!targetUserId) {
      return json({ received: true, matched: false })
    }

    if (ACTIVATE_EVENTS.has(eventType)) {
      await updateUserSubscription(sql, targetUserId, {
        planId: 'premium',
        status: data.status || 'active',
        membershipId,
        whopUserId,
        periodEnd,
      })
    } else if (DEACTIVATE_EVENTS.has(eventType)) {
      await updateUserSubscription(sql, targetUserId, {
        planId: 'free',
        status: 'canceled',
        membershipId,
        whopUserId,
        periodEnd,
      })
    } else if (UPDATE_EVENTS.has(eventType)) {
      const status = String(data.status || 'active').toLowerCase()
      const planId = DOWNGRADE_STATUSES.has(status) ? 'free' : 'premium'
      await updateUserSubscription(sql, targetUserId, {
        planId,
        status,
        membershipId,
        whopUserId,
        periodEnd,
      })
    } else if (eventType === 'payment.failed') {
      await sql`update users set subscription_status = 'past_due' where id = ${targetUserId}`
    }
  } catch (err) {
    console.error('Whop webhook handling failed:', err)
    return errorResponse('Lỗi xử lý webhook Whop.', 500)
  }

  return json({ received: true, matched: true })
}

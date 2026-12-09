import { getDb } from '../../../lib/db.js'
import { verifyStripeWebhookSignature } from '../../../lib/stripe.js'
import { errorResponse, json } from '../../../lib/http.js'

const DOWNGRADE_STATUSES = new Set(['canceled', 'unpaid', 'incomplete_expired'])

export async function onRequestPost(context) {
  const { request, env } = context

  if (!env.STRIPE_WEBHOOK_SECRET) return errorResponse('Webhook chưa được cấu hình.', 503)

  const rawBody = await request.text()
  const signature = request.headers.get('Stripe-Signature')
  const valid = await verifyStripeWebhookSignature(rawBody, signature, env.STRIPE_WEBHOOK_SECRET)
  if (!valid) return errorResponse('Chữ ký webhook không hợp lệ.', 400)

  let event
  try {
    event = JSON.parse(rawBody)
  } catch {
    return errorResponse('Nội dung webhook không hợp lệ.', 400)
  }

  const sql = getDb(context)
  const obj = event.data?.object

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        if (obj.client_reference_id) {
          await sql`
            update users set
              stripe_customer_id = ${obj.customer},
              stripe_subscription_id = ${obj.subscription},
              plan_id = 'premium',
              subscription_status = 'active'
            where id = ${obj.client_reference_id}
          `
        }
        break
      }
      case 'customer.subscription.updated': {
        const planId = DOWNGRADE_STATUSES.has(obj.status) ? 'free' : 'premium'
        await sql`
          update users set
            subscription_status = ${obj.status},
            plan_id = ${planId},
            current_period_end = to_timestamp(${obj.current_period_end})
          where stripe_customer_id = ${obj.customer}
        `
        break
      }
      case 'customer.subscription.deleted': {
        await sql`
          update users set
            plan_id = 'free',
            subscription_status = 'canceled',
            stripe_subscription_id = null
          where stripe_customer_id = ${obj.customer}
        `
        break
      }
      default:
        break // ignore events we don't act on
    }
  } catch (err) {
    console.error('Stripe webhook handling failed:', err)
    return errorResponse('Lỗi xử lý webhook.', 500)
  }

  return json({ received: true })
}

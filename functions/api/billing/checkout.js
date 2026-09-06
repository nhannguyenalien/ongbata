import { getDb } from '../../../lib/db.js'
import { createCheckoutSession } from '../../../lib/stripe.js'
import { CheckoutSchema } from '../../../lib/validation.js'
import { withErrorHandling, readJson, json, requireUser, HttpError } from '../../../lib/http.js'

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const body = CheckoutSchema.parse(await readJson(context.request))
  const sql = getDb(context.env)

  const planRows = await sql`select id, name from plans where id = ${body.planId}`
  if (planRows.length === 0) throw new HttpError('Không tìm thấy gói cước.', 404)
  if (body.planId === 'free') throw new HttpError('Gói miễn phí không cần thanh toán.', 400)

  const priceId = context.env[`STRIPE_PRICE_ID_${body.planId.toUpperCase()}`]
  if (!priceId) throw new HttpError('Gói cước này chưa được cấu hình để thanh toán.', 503)

  const origin = new URL(context.request.url).origin
  const session = await createCheckoutSession(context.env, {
    priceId,
    customerEmail: user.email,
    clientReferenceId: user.id,
    successUrl: `${origin}/account.html?checkout=success`,
    cancelUrl: `${origin}/account.html?checkout=cancel`,
  })

  return json({ url: session.url })
})

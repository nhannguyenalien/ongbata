import { getDb } from '../../../lib/db.js'
import { createPortalSession } from '../../../lib/stripe.js'
import { withErrorHandling, json, requireUser, HttpError } from '../../../lib/http.js'

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const sql = getDb(context.env)

  const rows = await sql`select stripe_customer_id from users where id = ${user.id}`
  const customerId = rows[0]?.stripe_customer_id
  if (!customerId) throw new HttpError('Bạn chưa có gói trả phí nào để quản lý.', 400)

  const origin = new URL(context.request.url).origin
  const session = await createPortalSession(context.env, {
    customerId,
    returnUrl: `${origin}/account.html`,
  })

  return json({ url: session.url })
})

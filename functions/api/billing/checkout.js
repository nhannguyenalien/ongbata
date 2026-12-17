import { getDb } from '../../../lib/db.js'
import { resolveWhopCheckoutUrl } from '../../../lib/whop.js'
import { CheckoutSchema } from '../../../lib/validation.js'
import { withErrorHandling, readJson, json, requireUser, HttpError } from '../../../lib/http.js'

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const body = CheckoutSchema.parse(await readJson(context.request))
  const sql = getDb(context)

  let planRows
  try {
    planRows = await sql`select id, name, whop_plan_id from plans where id = ${body.planId}`
  } catch {
    planRows = await sql`select id, name from plans where id = ${body.planId}`
  }
  if (planRows.length === 0) throw new HttpError('Không tìm thấy gói cước.', 404)
  if (body.planId === 'free') throw new HttpError('Gói miễn phí không cần thanh toán.', 400)

  const url = resolveWhopCheckoutUrl(context.env, {
    planId: body.planId,
    billingInterval: body.billingInterval,
    whopPlanId: planRows[0].whop_plan_id,
    customerEmail: user.email,
  })

  return json({ url })
})

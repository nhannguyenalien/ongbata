import { getDb } from '../../../../lib/db.js'
import { withErrorHandling, json, requireAdmin } from '../../../../lib/http.js'

export const onRequestGet = withErrorHandling(async (context) => {
  requireAdmin(context)
  const sql = getDb(context.env)

  const params = new URL(context.request.url).searchParams
  const limit = Math.min(Number(params.get('limit')) || 50, 200)
  const offset = Number(params.get('offset')) || 0

  const rows = await sql`
    select id, email, display_name, plan_id, subscription_status, is_admin, created_at
    from users
    order by created_at desc
    limit ${limit} offset ${offset}
  `

  return json({
    users: rows.map((u) => ({
      id: u.id,
      email: u.email,
      displayName: u.display_name,
      planId: u.plan_id,
      subscriptionStatus: u.subscription_status,
      isAdmin: u.is_admin,
      createdAt: u.created_at,
    })),
  })
})

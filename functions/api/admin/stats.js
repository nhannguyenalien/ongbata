import { getDb } from '../../../lib/db.js'
import { withErrorHandling, json, requireAdmin } from '../../../lib/http.js'

export const onRequestGet = withErrorHandling(async (context) => {
  requireAdmin(context)
  const sql = getDb(context.env)

  const [users, families, persons, planBreakdown] = await Promise.all([
    sql`select count(*)::int as count from users`,
    sql`select count(*)::int as count from families`,
    sql`select count(*)::int as count from persons`,
    sql`select plan_id, count(*)::int as count from users group by plan_id`,
  ])

  return json({
    totalUsers: users[0].count,
    totalFamilies: families[0].count,
    totalPersons: persons[0].count,
    planBreakdown: Object.fromEntries(planBreakdown.map((r) => [r.plan_id, r.count])),
  })
})

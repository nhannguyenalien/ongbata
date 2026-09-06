import { getDb } from '../../../lib/db.js'
import { withErrorHandling, json, requireUser } from '../../../lib/http.js'

export const onRequestGet = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const sql = getDb(context.env)

  const rows = await sql`
    select id, type, message, family_id, person_id, is_read, created_at
    from notifications
    where user_id = ${user.id}
    order by created_at desc
    limit 50
  `
  const unreadCount = rows.filter((r) => !r.is_read).length

  return json({
    notifications: rows.map((r) => ({
      id: r.id,
      type: r.type,
      message: r.message,
      familyId: r.family_id,
      personId: r.person_id,
      isRead: r.is_read,
      createdAt: r.created_at,
    })),
    unreadCount,
  })
})

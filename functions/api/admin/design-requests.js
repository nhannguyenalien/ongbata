import { getDb } from '../../../lib/db.js'
import { withErrorHandling, json, requireAdmin } from '../../../lib/http.js'

export const onRequestGet = withErrorHandling(async (context) => {
  requireAdmin(context)
  const sql = getDb(context)

  try {
    const rows = await sql`
      select dr.id, dr.contact_name, dr.phone, dr.clan_name, dr.package_tier, dr.notes, dr.status, dr.created_at,
             u.email as user_email
      from design_requests dr
      left join users u on u.id = dr.user_id
      order by dr.created_at desc
      limit 100
    `
    return json({
      requests: rows.map((r) => ({
        id: r.id,
        contactName: r.contact_name,
        phone: r.phone,
        clanName: r.clan_name,
        packageTier: r.package_tier,
        notes: r.notes,
        status: r.status,
        userEmail: r.user_email || '',
        createdAt: r.created_at,
      })),
    })
  } catch {
    return json({ requests: [] })
  }
})

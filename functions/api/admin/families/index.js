import { getDb } from '../../../../lib/db.js'
import { withErrorHandling, json, requireAdmin } from '../../../../lib/http.js'

export const onRequestGet = withErrorHandling(async (context) => {
  requireAdmin(context)
  const sql = getDb(context.env)

  const params = new URL(context.request.url).searchParams
  const limit = Math.min(Number(params.get('limit')) || 50, 200)
  const offset = Number(params.get('offset')) || 0

  const rows = await sql`
    select f.id, f.name, f.visibility, f.created_at, u.email as owner_email,
      (select count(*)::int from persons p where p.family_id = f.id) as person_count
    from families f
    join users u on u.id = f.owner_user_id
    order by f.created_at desc
    limit ${limit} offset ${offset}
  `

  return json({
    families: rows.map((f) => ({
      id: f.id,
      name: f.name,
      visibility: f.visibility,
      ownerEmail: f.owner_email,
      personCount: f.person_count,
      createdAt: f.created_at,
    })),
  })
})

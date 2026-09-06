import { getDb } from '../../../../lib/db.js'
import { AdminUserPatchSchema } from '../../../../lib/validation.js'
import { withErrorHandling, readJson, json, requireAdmin, HttpError } from '../../../../lib/http.js'

export const onRequestPatch = withErrorHandling(async (context) => {
  const admin = requireAdmin(context)
  const targetId = context.params.id
  const body = AdminUserPatchSchema.parse(await readJson(context.request))
  const sql = getDb(context.env)

  if (body.planId) {
    const planRows = await sql`select id from plans where id = ${body.planId}`
    if (planRows.length === 0) throw new HttpError('Không tìm thấy gói cước.', 404)
  }

  const rows = await sql`
    update users set
      plan_id = coalesce(${body.planId ?? null}, plan_id),
      is_admin = coalesce(${body.isAdmin ?? null}, is_admin)
    where id = ${targetId}
    returning id, email, display_name, plan_id, is_admin
  `
  if (rows.length === 0) throw new HttpError('Không tìm thấy người dùng.', 404)

  await sql`
    insert into audit_logs (user_id, action, entity_type, entity_id, metadata)
    values (${admin.id}, 'admin_update_user', 'user', ${targetId}, ${JSON.stringify(body)})
  `

  const updated = rows[0]
  return json({
    user: {
      id: updated.id,
      email: updated.email,
      displayName: updated.display_name,
      planId: updated.plan_id,
      isAdmin: updated.is_admin,
    },
  })
})

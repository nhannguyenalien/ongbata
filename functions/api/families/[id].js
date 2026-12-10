import { getDb } from '../../../lib/db.js'
import { hashPassword } from '../../../lib/auth.js'
import { FamilyPatchSchema } from '../../../lib/validation.js'
import { withErrorHandling, readJson, json, requireUser, requireFamilyRole } from '../../../lib/http.js'

export const onRequestPatch = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const familyId = context.params.id
  const body = FamilyPatchSchema.parse(await readJson(context.request))
  const sql = getDb(context)

  await requireFamilyRole(sql, familyId, user.id, ['owner'])

  const viewPasswordHash =
    body.viewPassword === undefined ? undefined : body.viewPassword === null ? null : await hashPassword(body.viewPassword)

  const rows = await sql`
    update families set
      name = coalesce(${body.name ?? null}, name),
      visibility = coalesce(${body.visibility ?? null}, visibility),
      kinship_settings = coalesce(${body.kinshipSettings ? JSON.stringify(body.kinshipSettings) : null}::jsonb, kinship_settings),
      view_password_hash = case when ${viewPasswordHash === undefined} then view_password_hash else ${viewPasswordHash ?? null} end
    where id = ${familyId}
    returning id, name, slug, visibility
  `
  if (rows.length === 0) return json({ error: 'Không tìm thấy gia phả.' }, { status: 404 })

  await sql`
    insert into audit_logs (family_id, user_id, action, entity_type, entity_id, metadata)
    values (${familyId}, ${user.id}, 'update', 'family', ${familyId}, ${JSON.stringify({ ...body, viewPassword: undefined })})
  `

  return json({ family: rows[0] })
})

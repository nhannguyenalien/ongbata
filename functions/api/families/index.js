import { getDb } from '../../../lib/db.js'
import { slugify, randomSlugSuffix } from '../../../lib/slug.js'
import { FamilyCreateSchema } from '../../../lib/validation.js'
import { withErrorHandling, readJson, json, requireUser } from '../../../lib/http.js'
import { assertFamilyQuota } from '../../../lib/quota.js'

export const onRequestGet = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const sql = getDb(context.env)

  const rows = await sql`
    select f.id, f.name, f.slug, f.visibility, fm.role
    from families f
    join family_members fm on fm.family_id = f.id
    where fm.user_id = ${user.id}
    order by f.created_at desc
  `
  return json({ families: rows })
})

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const body = FamilyCreateSchema.parse(await readJson(context.request))
  const sql = getDb(context.env)

  await assertFamilyQuota(sql, user.id)

  const familyId = crypto.randomUUID()
  const slug = `${slugify(body.name)}-${randomSlugSuffix()}`

  await sql.transaction((tx) => [
    tx`
      insert into families (id, owner_user_id, name, slug)
      values (${familyId}, ${user.id}, ${body.name}, ${slug})
    `,
    tx`
      insert into family_members (family_id, user_id, role)
      values (${familyId}, ${user.id}, 'owner')
    `,
    tx`
      insert into audit_logs (family_id, user_id, action, entity_type, entity_id)
      values (${familyId}, ${user.id}, 'create', 'family', ${familyId})
    `,
  ])

  return json(
    { family: { id: familyId, name: body.name, slug, visibility: 'private', role: 'owner' } },
    { status: 201 }
  )
})

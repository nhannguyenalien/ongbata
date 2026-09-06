import { getDb } from '../../../../../lib/db.js'
import { personRowToApi } from '../../../../../lib/tree.js'
import { PersonCreateSchema } from '../../../../../lib/validation.js'
import { withErrorHandling, readJson, json, requireUser, requireFamilyRole } from '../../../../../lib/http.js'
import { assertPersonQuota } from '../../../../../lib/quota.js'

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const familyId = context.params.id
  const body = PersonCreateSchema.parse(await readJson(context.request))
  const sql = getDb(context.env)

  await requireFamilyRole(sql, familyId, user.id)
  await assertPersonQuota(sql, familyId, 1)

  const fatherOk = body.fatherId ? (await sql`select 1 from persons where id = ${body.fatherId} and family_id = ${familyId}`).length > 0 : true
  const motherOk = body.motherId ? (await sql`select 1 from persons where id = ${body.motherId} and family_id = ${familyId}`).length > 0 : true

  const rows = await sql`
    insert into persons (
      family_id, first_name, last_name, gender,
      birth_date, birth_date_text, death_date, death_date_text, is_alive,
      birthplace, deathplace, profession, bio, photo_url,
      father_id, mother_id
    ) values (
      ${familyId}, ${body.firstName}, ${body.lastName ?? ''}, ${body.gender},
      ${body.birthDate ?? null}, ${body.birthDateText ?? null}, ${body.deathDate ?? null}, ${body.deathDateText ?? null}, ${body.isAlive ?? true},
      ${body.birthplace ?? null}, ${body.deathplace ?? null}, ${body.profession ?? null}, ${body.bio ?? null}, ${body.photoUrl ?? null},
      ${fatherOk ? body.fatherId ?? null : null}, ${motherOk ? body.motherId ?? null : null}
    )
    returning *
  `
  const person = rows[0]

  await sql`
    insert into audit_logs (family_id, user_id, action, entity_type, entity_id)
    values (${familyId}, ${user.id}, 'create', 'person', ${person.id})
  `

  return json({ person: personRowToApi(person) }, { status: 201 })
})

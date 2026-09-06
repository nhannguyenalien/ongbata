import { getDb } from '../../../../lib/db.js'
import { personRowToApi } from '../../../../lib/tree.js'
import { PersonPatchSchema } from '../../../../lib/validation.js'
import { withErrorHandling, readJson, json, requireUser, requireFamilyRole, HttpError } from '../../../../lib/http.js'

async function loadPersonFamily(sql, personId) {
  const rows = await sql`select family_id from persons where id = ${personId}`
  if (rows.length === 0) throw new HttpError('Không tìm thấy người này.', 404)
  return rows[0].family_id
}

export const onRequestPatch = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const personId = context.params.id
  const body = PersonPatchSchema.parse(await readJson(context.request))
  const sql = getDb(context.env)

  const familyId = await loadPersonFamily(sql, personId)
  await requireFamilyRole(sql, familyId, user.id)

  const rows = await sql`
    update persons set
      first_name = coalesce(${body.firstName ?? null}, first_name),
      last_name = coalesce(${body.lastName ?? null}, last_name),
      gender = coalesce(${body.gender ?? null}, gender),
      birth_date = case when ${'birthDate' in body} then ${body.birthDate ?? null} else birth_date end,
      birth_date_text = case when ${'birthDateText' in body} then ${body.birthDateText ?? null} else birth_date_text end,
      death_date = case when ${'deathDate' in body} then ${body.deathDate ?? null} else death_date end,
      death_date_text = case when ${'deathDateText' in body} then ${body.deathDateText ?? null} else death_date_text end,
      is_alive = coalesce(${body.isAlive ?? null}, is_alive),
      birthplace = case when ${'birthplace' in body} then ${body.birthplace ?? null} else birthplace end,
      deathplace = case when ${'deathplace' in body} then ${body.deathplace ?? null} else deathplace end,
      profession = case when ${'profession' in body} then ${body.profession ?? null} else profession end,
      bio = case when ${'bio' in body} then ${body.bio ?? null} else bio end,
      photo_url = case when ${'photoUrl' in body} then ${body.photoUrl ?? null} else photo_url end,
      longitude = case when ${'longitude' in body} then ${body.longitude ?? null} else longitude end,
      latitude = case when ${'latitude' in body} then ${body.latitude ?? null} else latitude end,
      updated_at = now()
    where id = ${personId}
    returning *
  `

  await sql`
    insert into audit_logs (family_id, user_id, action, entity_type, entity_id, metadata)
    values (${familyId}, ${user.id}, 'update', 'person', ${personId}, ${JSON.stringify(body)})
  `

  return json({ person: personRowToApi(rows[0]) })
})

export const onRequestDelete = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const personId = context.params.id
  const sql = getDb(context.env)

  const familyId = await loadPersonFamily(sql, personId)
  await requireFamilyRole(sql, familyId, user.id)

  await sql`delete from persons where id = ${personId}`

  await sql`
    insert into audit_logs (family_id, user_id, action, entity_type, entity_id)
    values (${familyId}, ${user.id}, 'delete', 'person', ${personId})
  `

  return json({ ok: true })
})

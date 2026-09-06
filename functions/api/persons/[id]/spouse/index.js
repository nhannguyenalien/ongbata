import { getDb } from '../../../../../lib/db.js'
import { orderPair } from '../../../../../lib/tree.js'
import { SpouseSchema } from '../../../../../lib/validation.js'
import { withErrorHandling, readJson, json, requireUser, requireFamilyRole, HttpError } from '../../../../../lib/http.js'

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const personId = context.params.id
  const body = SpouseSchema.parse(await readJson(context.request))
  const sql = getDb(context.env)

  const rows = await sql`
    select p1.family_id as family_a, p2.family_id as family_b
    from persons p1, persons p2
    where p1.id = ${personId} and p2.id = ${body.spouseId}
  `
  if (rows.length === 0) throw new HttpError('Không tìm thấy người này.', 404)
  const { family_a: familyA, family_b: familyB } = rows[0]
  if (familyA !== familyB) throw new HttpError('Cả hai người phải thuộc cùng gia phả.', 400)

  await requireFamilyRole(sql, familyA, user.id)

  const [a, b] = orderPair(personId, body.spouseId)
  await sql`
    insert into spouses (person_a, person_b, status)
    values (${a}, ${b}, ${body.status})
    on conflict (person_a, person_b) do update set status = excluded.status
  `

  await sql`
    insert into audit_logs (family_id, user_id, action, entity_type, metadata)
    values (${familyA}, ${user.id}, 'add_spouse', 'spouse', ${JSON.stringify({ a, b, status: body.status })})
  `

  return json({ ok: true }, { status: 201 })
})

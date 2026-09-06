import { getDb } from '../../../../../lib/db.js'
import { orderPair } from '../../../../../lib/tree.js'
import { withErrorHandling, json, requireUser, requireFamilyRole, HttpError } from '../../../../../lib/http.js'

export const onRequestDelete = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const personId = context.params.id
  const spouseId = context.params.spouseId
  const sql = getDb(context.env)

  const rows = await sql`select family_id from persons where id = ${personId}`
  if (rows.length === 0) throw new HttpError('Không tìm thấy người này.', 404)
  const familyId = rows[0].family_id

  await requireFamilyRole(sql, familyId, user.id)

  const [a, b] = orderPair(personId, spouseId)
  await sql`delete from spouses where person_a = ${a} and person_b = ${b}`

  await sql`
    insert into audit_logs (family_id, user_id, action, entity_type, metadata)
    values (${familyId}, ${user.id}, 'remove_spouse', 'spouse', ${JSON.stringify({ a, b })})
  `

  return json({ ok: true })
})

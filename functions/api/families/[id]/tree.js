import { getDb } from '../../../../lib/db.js'
import { assembleFamilyChartData, orderPair } from '../../../../lib/tree.js'
import { authorizeFamilyRead } from '../../../../lib/access.js'
import { BulkTreeOperationsSchema } from '../../../../lib/validation.js'
import { withErrorHandling, readJson, json, HttpError, getFamilyRole, requireFamilyRole } from '../../../../lib/http.js'
import { assertPersonQuota } from '../../../../lib/quota.js'

export const onRequestGet = withErrorHandling(async (context) => {
  const familyId = context.params.id
  const sql = getDb(context)
  const viewPassword = new URL(context.request.url).searchParams.get('vp')

  const familyRows = await sql`select id, name, visibility, view_password_hash, kinship_settings from families where id = ${familyId}`
  const family = familyRows[0]
  if (!family) return json({ error: 'Không tìm thấy gia phả.' }, { status: 404 })

  await authorizeFamilyRead(sql, family, context.data.user, viewPassword)

  const persons = await sql`select * from persons where family_id = ${familyId}`
  const personIds = persons.map((p) => p.id)
  const spousePairs =
    personIds.length === 0
      ? []
      : await sql`select person_a, person_b, status from spouses where person_a = any(${personIds}) or person_b = any(${personIds})`

  const role = context.data.user ? await getFamilyRole(sql, familyId, context.data.user.id) : null
  return json({
    kinshipSettings: family.kinship_settings,
    canEditKinship: role === 'owner',
    canManageContributions: role === 'owner' || role === 'moderator',
    family: { id: family.id, name: family.name, visibility: family.visibility },
    viewerPersonId: context.data.user
      ? persons.find((person) => person.linked_user_id === context.data.user.id)?.id ?? null
      : null,
    data: assembleFamilyChartData(persons, spousePairs),
  })
})

function applyOperation(tx, op, familyId, personIdsInFamily) {
  const inFamily = (id) => personIdsInFamily.has(id)

  switch (op.type) {
    case 'create_person': {
      personIdsInFamily.add(op.id)
      return tx`
        insert into persons (
          id, family_id, first_name, last_name, gender,
          birth_date, birth_date_text, death_date, death_date_text, is_alive,
          birthplace, deathplace, profession, bio, photo_url,
          latitude, longitude, father_id, mother_id
        ) values (
          ${op.id}, ${familyId}, ${op.firstName}, ${op.lastName ?? ''}, ${op.gender},
          ${op.birthDate ?? null}, ${op.birthDateText ?? null}, ${op.deathDate ?? null}, ${op.deathDateText ?? null}, ${op.isAlive ?? true},
          ${op.birthplace ?? null}, ${op.deathplace ?? null}, ${op.profession ?? null}, ${op.bio ?? null}, ${op.photoUrl ?? null},
          ${op.latitude ?? null}, ${op.longitude ?? null},
          ${op.fatherId && inFamily(op.fatherId) ? op.fatherId : null}, ${op.motherId && inFamily(op.motherId) ? op.motherId : null}
        )
      `
    }
    case 'update_person': {
      if (!inFamily(op.id)) throw new HttpError(`Person ${op.id} không thuộc gia phả này.`, 400)
      return tx`
        update persons set
          first_name = coalesce(${op.firstName ?? null}, first_name),
          last_name = coalesce(${op.lastName ?? null}, last_name),
          gender = coalesce(${op.gender ?? null}, gender),
          birth_date = case when ${'birthDate' in op} then ${op.birthDate ?? null} else birth_date end,
          birth_date_text = case when ${'birthDateText' in op} then ${op.birthDateText ?? null} else birth_date_text end,
          death_date = case when ${'deathDate' in op} then ${op.deathDate ?? null} else death_date end,
          death_date_text = case when ${'deathDateText' in op} then ${op.deathDateText ?? null} else death_date_text end,
          is_alive = coalesce(${op.isAlive ?? null}, is_alive),
          birthplace = case when ${'birthplace' in op} then ${op.birthplace ?? null} else birthplace end,
          deathplace = case when ${'deathplace' in op} then ${op.deathplace ?? null} else deathplace end,
          profession = case when ${'profession' in op} then ${op.profession ?? null} else profession end,
          bio = case when ${'bio' in op} then ${op.bio ?? null} else bio end,
          photo_url = case when ${'photoUrl' in op} then ${op.photoUrl ?? null} else photo_url end,
          latitude = case when ${'latitude' in op} then ${op.latitude ?? null} else latitude end,
          longitude = case when ${'longitude' in op} then ${op.longitude ?? null} else longitude end,
          updated_at = now()
        where id = ${op.id} and family_id = ${familyId}
      `
    }
    case 'delete_person': {
      if (!inFamily(op.id)) throw new HttpError(`Person ${op.id} không thuộc gia phả này.`, 400)
      return tx`delete from persons where id = ${op.id} and family_id = ${familyId}`
    }
    case 'set_parents': {
      if (!inFamily(op.id)) throw new HttpError(`Person ${op.id} không thuộc gia phả này.`, 400)
      return tx`
        update persons set
          father_id = ${op.fatherId && inFamily(op.fatherId) ? op.fatherId : null},
          mother_id = ${op.motherId && inFamily(op.motherId) ? op.motherId : null},
          updated_at = now()
        where id = ${op.id} and family_id = ${familyId}
      `
    }
    case 'add_spouse': {
      if (!inFamily(op.personA) || !inFamily(op.personB)) throw new HttpError('Cả hai người phải thuộc cùng gia phả.', 400)
      const [a, b] = orderPair(op.personA, op.personB)
      return tx`
        insert into spouses (person_a, person_b, status)
        values (${a}, ${b}, ${op.status ?? 'current'})
        on conflict (person_a, person_b) do update set status = excluded.status
      `
    }
    case 'remove_spouse': {
      if (!inFamily(op.personA) || !inFamily(op.personB)) throw new HttpError('Cả hai người phải thuộc cùng gia phả.', 400)
      const [a, b] = orderPair(op.personA, op.personB)
      return tx`delete from spouses where person_a = ${a} and person_b = ${b}`
    }
    default:
      throw new HttpError(`Loại thao tác không xác định: ${op.type}`, 400)
  }
}

export const onRequestPatch = withErrorHandling(async (context) => {
  const user = context.data.user
  if (!user) throw new HttpError('Chưa đăng nhập.', 401)
  const familyId = context.params.id
  const body = BulkTreeOperationsSchema.parse(await readJson(context.request))
  const sql = getDb(context)

  await requireFamilyRole(sql, familyId, user.id)

  const createCount = body.operations.filter((op) => op.type === 'create_person').length
  const deleteCount = body.operations.filter((op) => op.type === 'delete_person').length
  const netNewPersons = createCount - deleteCount
  if (netNewPersons > 0) await assertPersonQuota(sql, familyId, netNewPersons)

  const existing = await sql`select id from persons where family_id = ${familyId}`
  const personIdsInFamily = new Set(existing.map((p) => p.id))

  await sql.transaction((tx) => [
    ...body.operations.map((op) => applyOperation(tx, op, familyId, personIdsInFamily)),
    tx`
      insert into audit_logs (family_id, user_id, action, entity_type, metadata)
      values (${familyId}, ${user.id}, 'bulk_update', 'tree', ${JSON.stringify({ opCount: body.operations.length })})
    `,
  ])

  return json({ ok: true })
})

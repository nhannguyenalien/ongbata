import { z } from 'zod'
import { getDb } from '../../../lib/db.js'
import { canViewHeritage, heritageGraveCounts, isPrivateClientOwner, isPrivateSite } from '../../../lib/heritage.js'
import { computeDisplayGenerations } from '../../../lib/tree.js'
import { HttpError, json, readJson, requireUser, withErrorHandling } from '../../../lib/http.js'

const privateResponse = { headers: { 'Cache-Control': 'private, no-store' } }
const assignment = z.object({ grave: z.number().int().positive(), personId: z.string().uuid().nullable() })

function parseSite(query) {
  const site = query.get('site') ?? 'temple'
  if (!Object.hasOwn(heritageGraveCounts, site)) throw new HttpError('Mẫu không gian 3D không hợp lệ.', 400)
  return site
}

async function resolveFamilyScope(sql, user, familyId, allowPublic) {
  if (!familyId) return null
  if (user) {
    const owned = await sql`
      select f.id, f.name, f.visibility
      from families f
      join family_members fm on fm.family_id = f.id and fm.user_id = ${user.id}
      where f.id = ${familyId}
      limit 1
    `
    if (owned.length > 0) return { ...owned[0], canEdit: true }
  }
  if (allowPublic) {
    const pub = await sql`
      select id, name, visibility
      from families
      where id = ${familyId}
        and visibility in ('public', 'unlisted')
      limit 1
    `
    if (pub.length > 0) return { ...pub[0], canEdit: false }
  }
  throw new HttpError('Không có quyền truy cập gia phả này.', 403)
}

export function memberRows(sql, userId, ids, search, familyId = null) {
  return sql`
    select p.id,
           concat_ws(' ', nullif(p.last_name, ''), p.first_name) as name,
           f.name as "familyName",
           p.family_id as "familyId",
           p.birth_date::text as "birthDate",
           p.birth_date_text as "birthDateText",
           p.death_date::text as "deathDate",
           p.death_date_text as "deathDateText",
           p.is_alive as "isLiving"
    from persons p
    join families f on f.id = p.family_id
    join family_members fm on fm.family_id = f.id and fm.user_id = ${userId}
    where (${familyId}::uuid is null or p.family_id = ${familyId}::uuid)
      and (${ids}::uuid[] is null or p.id = any(${ids}::uuid[]))
      and (${search}::text is null or strpos(
        lower(translate(regexp_replace(normalize(concat_ws(' ', p.last_name, p.first_name), NFD),
          '[̀-ͯ]', '', 'g'), 'Đđ', 'Dd')), ${search}
      ) > 0)
    order by p.is_alive asc, p.birth_date asc nulls last, name asc, p.id asc
    limit 200
  `
}

async function familyPeopleRows(sql, familyId) {
  const rows = await sql`
    select p.id,
           concat_ws(' ', nullif(p.last_name, ''), p.first_name) as name,
           f.name as "familyName",
           p.family_id as "familyId",
           p.father_id,
           p.mother_id,
           p.birth_date::text as "birthDate",
           p.birth_date_text as "birthDateText",
           p.death_date::text as "deathDate",
           p.death_date_text as "deathDateText",
           p.is_alive as "isAlive",
           p.created_at as "createdAt"
    from persons p
    join families f on f.id = p.family_id
    where p.family_id = ${familyId}::uuid
    limit 200
  `
  if (!rows.length) return []

  const personIds = rows.map((r) => r.id)
  const spousePairs = await sql`
    select person_a, person_b
    from spouses
    where person_a = any(${personIds}) or person_b = any(${personIds})
  `
  const genMap = computeDisplayGenerations(rows, spousePairs)

  return rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      familyName: r.familyName,
      familyId: r.familyId,
      birthDate: r.birthDate,
      birthDateText: r.birthDateText,
      deathDate: r.deathDate,
      deathDateText: r.deathDateText,
      isLiving: Boolean(r.isAlive),
      generation: genMap.get(r.id) ?? 99,
      _createdAt: r.createdAt,
    }))
    .sort((a, b) => {
      // Strictly highest generation (Đời 1) first -> lower generations (Đời 2, 3, 4...)
      if (a.generation !== b.generation) return a.generation - b.generation
      if (a.isLiving !== b.isLiving) return a.isLiving ? 1 : -1
      const ba = a.birthDate || a.birthDateText || '9999'
      const bb = b.birthDate || b.birthDateText || '9999'
      if (ba !== bb) return ba.localeCompare(bb)
      return a.name.localeCompare(b.name, 'vi')
    })
    .map(({ _createdAt, ...rest }) => rest)
}

function buildAutoLinks(manualLinks, people, slotCount) {
  const combined = { ...manualLinks }
  const assignedIds = new Set(Object.values(combined).map((p) => p.id))
  const remaining = people.filter((p) => !assignedIds.has(p.id))

  let idx = 0
  for (let slot = 1; slot <= slotCount && idx < remaining.length; slot++) {
    if (!combined[slot]) {
      combined[slot] = { ...remaining[idx], autoMapped: true }
      idx++
    }
  }
  return combined
}

export const onRequestGet = withErrorHandling(async (context) => {
  const query = new URL(context.request.url).searchParams
  const site = parseSite(query)
  if (isPrivateSite(site) && !isPrivateClientOwner(user)) {
    throw new HttpError('Thiết kế 3D riêng này không thuộc tài khoản của bạn.', 403)
  }
  const familyId = query.get('family') || null
  const isShare = query.get('share') === '1' || query.get('share') === 'clan-plot'
  const demoClan = isShare ? (query.get('demoClan') || '').trim().slice(0, 60) : ''
  const user = context.data?.user || null
  const sql = getDb(context)
  const store = context.env.PHOTOS

  if (!user && !isShare) {
    throw new HttpError('Vui lòng đăng nhập.', 401)
  }
  if (user && !canViewHeritage(user)) {
    throw new HttpError('Không có quyền truy cập.', 403)
  }
  if (isPrivateSite(site) && !isPrivateClientOwner(user)) {
    throw new HttpError('Thiết kế 3D riêng này không thuộc tài khoản của bạn.', 403)
  }

  // Public landing-page demo mode: populate sample ancestral members ordered by generation (Đời 1 -> Đời 3)
  if (isShare && !familyId && demoClan) {
    const surname = demoClan.replace(/^(họ|gia phả|dòng họ|tộc)\s+/i, '').trim().split(/\s+/)[0] || 'Nguyễn'
    const samplePeople = [
      { id: 'demo-1', name: `${surname} Công Tổ`, generation: 1, birthDateText: '1885', deathDateText: '1958', familyName: demoClan },
      { id: 'demo-2', name: `Trần Thị Mẫu`, generation: 1, birthDateText: '1890', deathDateText: '1964', familyName: demoClan },
      { id: 'demo-3', name: `${surname} Văn Minh`, generation: 2, birthDateText: '1918', deathDateText: '1992', familyName: demoClan },
      { id: 'demo-4', name: `Lê Thị Hoa`, generation: 2, birthDateText: '1922', deathDateText: '1999', familyName: demoClan },
      { id: 'demo-5', name: `${surname} Văn Thành`, generation: 2, birthDateText: '1925', deathDateText: '2003', familyName: demoClan },
      { id: 'demo-6', name: `Phạm Thị Mai`, generation: 2, birthDateText: '1928', deathDateText: '2008', familyName: demoClan },
      { id: 'demo-7', name: `${surname} Văn Hùng`, generation: 3, birthDateText: '1948', deathDateText: '2019', familyName: demoClan },
      { id: 'demo-8', name: `Vũ Thị Lan`, generation: 3, birthDateText: '1951', deathDateText: '2022', familyName: demoClan },
    ]
    const demoLinks = Object.fromEntries(samplePeople.map((p, idx) => [idx + 1, p]))
    return json({ links: demoLinks, manualSlots: [], familyMembers: samplePeople, canEdit: false }, privateResponse)
  }

  const familyScope = familyId ? await resolveFamilyScope(sql, user, familyId, isShare) : null

  if (query.has('q')) {
    if (!user) return json({ people: [] }, privateResponse)
    const search = query
      .get('q')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replaceAll('đ', 'd')
      .replace(/\s+/g, ' ')
    if (search.length < 2 || search.length > 100) return json({ people: [] }, privateResponse)
    return json({ people: await memberRows(sql, user.id, null, search, familyScope?.id || null) }, privateResponse)
  }

  const allFamilyPeople = familyScope ? await familyPeopleRows(sql, familyScope.id) : []
  const isDynamicSite = site === 'temple' || site === 'standard-plot' || site === 'grand-plot'
  const slotCount = isDynamicSite
    ? Math.min(200, Math.max(heritageGraveCounts[site], allFamilyPeople.length))
    : heritageGraveCounts[site]
  const prefix = familyScope
    ? `heritage-grave-members/family/${familyScope.id}/${site}/`
    : `heritage-grave-members/${user.id}/${site}/`

  let entries = []
  if (store) {
    try {
      const { objects } = await store.list({ prefix, limit: slotCount })
      entries = await Promise.all(
        objects.map(async ({ key }) => {
          const object = await store.get(key)
          return [Number(key.slice(prefix.length)), object ? (await object.json()).personId : null]
        })
      )
    } catch {
      entries = []
    }
  }

  let byId = new Map(allFamilyPeople.map((p) => [p.id, p]))

  if (!familyScope && user) {
    const ids = [...new Set(entries.map(([, id]) => id).filter(Boolean))]
    const people = ids.length ? await memberRows(sql, user.id, ids, null, null) : []
    byId = new Map(people.map((person) => [person.id, person]))
  }

  const manualLinks = Object.fromEntries(
    entries.filter(([, id]) => byId.has(id)).map(([grave, id]) => [grave, byId.get(id)])
  )

  const links = familyScope ? buildAutoLinks(manualLinks, allFamilyPeople, slotCount) : manualLinks

  return json(
    {
      links,
      manualSlots: Object.keys(manualLinks).map(Number),
      familyMembers: allFamilyPeople,
      canEdit: Boolean(user && (!familyScope || familyScope.canEdit)),
    },
    privateResponse
  )
})

export const onRequestPut = withErrorHandling(async (context) => {
  const user = requireUser(context)
  if (!canViewHeritage(user)) throw new HttpError('Không có quyền truy cập.', 403)
  const query = new URL(context.request.url).searchParams
  const site = parseSite(query)
  if (isPrivateSite(site) && !isPrivateClientOwner(user)) {
    throw new HttpError('Thiết kế 3D riêng này không thuộc tài khoản của bạn.', 403)
  }
  const familyId = query.get('family') || null
  const sql = getDb(context)
  const store = context.env.PHOTOS

  const familyScope = familyId ? await resolveFamilyScope(sql, user, familyId, false) : null
  const { grave, personId } = assignment.parse(await readJson(context.request))
  const maxAllowed =
    site === 'temple' || site === 'standard-plot' || site === 'grand-plot' ? 200 : heritageGraveCounts[site]
  if (grave > maxAllowed) throw new HttpError('Vị trí không hợp lệ.', 400)

  const key = familyScope
    ? `heritage-grave-members/family/${familyScope.id}/${site}/${grave}`
    : `heritage-grave-members/${user.id}/${site}/${grave}`

  if (!personId) {
    if (store) await store.delete(key)
    return json({ person: null }, privateResponse)
  }

  const [person] = await memberRows(sql, user.id, [personId], null, familyScope?.id || null)
  if (!person) throw new HttpError('Không tìm thấy người này trong gia phả.', 404)
  if (store) await store.put(key, JSON.stringify({ personId }))
  return json({ person }, privateResponse)
})

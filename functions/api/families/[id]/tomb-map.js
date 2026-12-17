import { getDb } from '../../../../lib/db.js'
import { authorizeFamilyRead } from '../../../../lib/access.js'
import { signScopedToken } from '../../../../lib/auth.js'
import { computeDisplayGenerations } from '../../../../lib/tree.js'
import { withErrorHandling, json, getFamilyRole, requireFamilyRole, requireUser, HttpError } from '../../../../lib/http.js'
import {
  FAMILY_SHARE_PURPOSE,
  FAMILY_SHARE_TTL_SECONDS,
  verifyFamilyShareToken,
  saveProposal,
  proposalPrefix,
} from './proposals.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function formatPerson(g, generation = null) {
  return {
    id: g.id,
    name: `${g.last_name || ''} ${g.first_name || ''}`.trim() || 'Chưa có tên',
    generation,
    birthDate: g.birth_date,
    deathDate: g.death_date,
    deathDateText: g.death_date_text,
    longitude: g.longitude,
    latitude: g.latitude,
    photoUrl: g.photo_url,
    hasLocation: g.latitude != null && g.longitude != null,
  }
}

export const onRequestGet = withErrorHandling(async (context) => {
  const familyId = context.params.id
  const sql = getDb(context)
  const bucket = context.env.PHOTOS
  const searchParams = new URL(context.request.url).searchParams
  const viewPassword = searchParams.get('vp')
  const shareToken = searchParams.get('t')

  const familyRows = await sql`select id, name, visibility, view_password_hash from families where id = ${familyId}`
  const family = familyRows[0]
  if (!family) return json({ error: 'Không tìm thấy gia phả.' }, { status: 404 })

  const hasValidShareToken = await verifyFamilyShareToken(shareToken, familyId, context.env.SESSION_SECRET)
  const userRole = context.data.user ? await getFamilyRole(sql, familyId, context.data.user.id) : null

  if (!hasValidShareToken) {
    await authorizeFamilyRead(sql, family, context.data.user, viewPassword)
  }

  const allPersons = await sql`
    select id, first_name, last_name, is_alive, death_date, death_date_text, birth_date, longitude, latitude, photo_url, father_id, mother_id
    from persons
    where family_id = ${familyId}
    order by (latitude is null) asc, death_date nulls last, first_name asc
  `
  const spousePairs = await sql`
    select s.person_a, s.person_b
    from spouses s
    join persons pa on pa.id = s.person_a
    where pa.family_id = ${familyId}
  `
  const generations = computeDisplayGenerations(allPersons, spousePairs)

  const deceased = allPersons
    .filter((p) => !p.is_alive)
    .map((p) => formatPerson(p, generations.get(p.id) ?? null))
  const graves = deceased.filter((person) => person.hasLocation)

  // If manager, also return pending grave-location proposals for 1-click confirmation
  let pendingProposals = []
  if (userRole && bucket) {
    try {
      const page = await bucket.list({ prefix: proposalPrefix(familyId), limit: 50 })
      const items = await Promise.all(
        page.objects.map(async ({ key }) => {
          try {
            return (await bucket.get(key))?.json()
          } catch {
            return null
          }
        })
      )
      pendingProposals = items.filter((p) => p && p.status === 'pending' && p.kind === 'grave-location')
    } catch {
      pendingProposals = []
    }
  }

  return json({
    family: { id: family.id, name: family.name },
    graves,
    deceased,
    canPinLocation: Boolean(userRole || hasValidShareToken),
    canApprove: Boolean(userRole),
    canCreateShare: Boolean(userRole),
    isGuestLink: Boolean(!context.data.user && hasValidShareToken),
    pendingProposals,
  })
})

export const onRequestPost = withErrorHandling(async (context) => {
  const familyId = context.params.id
  const sql = getDb(context)
  const bucket = context.env.PHOTOS
  const searchParams = new URL(context.request.url).searchParams
  const body = await context.request.json().catch(() => {
    throw new HttpError('Dữ liệu gửi lên không hợp lệ.', 400)
  })

  if (body?.action === 'create-share') {
    const user = requireUser(context)
    await requireFamilyRole(sql, familyId, user.id)
    if (!context.env.SESSION_SECRET) {
      throw new HttpError('Máy chủ chưa cấu hình khóa chia sẻ.', 500)
    }
    const token = await signScopedToken(
      { purpose: FAMILY_SHARE_PURPOSE, familyId },
      context.env.SESSION_SECRET,
      FAMILY_SHARE_TTL_SECONDS
    )
    return json({ token, expiresAt: Date.now() + FAMILY_SHARE_TTL_SECONDS * 1000 }, { status: 201 })
  }

  if (body?.action === 'pin-location') {
    const shareToken = searchParams.get('t') || body.token
    const hasValidShareToken = await verifyFamilyShareToken(shareToken, familyId, context.env.SESSION_SECRET)
    const userRole = context.data.user ? await getFamilyRole(sql, familyId, context.data.user.id) : null

    if (!userRole && !hasValidShareToken) {
      throw new HttpError('Bạn cần dùng liên kết chia sẻ của gia đình hoặc đăng nhập để gửi vị trí mộ.', 403)
    }

    const personId = String(body.personId || '')
    const latitude = Number(body.latitude)
    const longitude = Number(body.longitude)

    if (!UUID_RE.test(personId)) {
      throw new HttpError('Vui lòng chọn đúng tên người thân.', 400)
    }
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new HttpError('Tọa độ GPS không hợp lệ. Vui lòng lấy lại vị trí.', 400)
    }

    // If logged-in owner/moderator: apply immediately
    if (userRole) {
      const updated = await sql`
        update persons
        set latitude = ${latitude}, longitude = ${longitude}, updated_at = now()
        where id = ${personId} and family_id = ${familyId} and is_alive = false
        returning id, first_name, last_name, death_date, death_date_text, birth_date, longitude, latitude, photo_url
      `
      if (!updated[0]) {
        throw new HttpError('Không tìm thấy hồ sơ người đã mất trong gia phả này.', 404)
      }
      return json({ grave: formatPerson(updated[0]), pendingApproval: false })
    }

    // Guest via share link: MUST go to pending approval queue for admin/owner to confirm!
    const [person] = await sql`
      select id, first_name, last_name, latitude, longitude
      from persons
      where id = ${personId} and family_id = ${familyId} and is_alive = false
    `
    if (!person) {
      throw new HttpError('Không tìm thấy hồ sơ người đã mất trong gia phả này.', 404)
    }

    const personName = `${person.last_name || ''} ${person.first_name || ''}`.trim() || 'Chưa có tên'
    const senderName = typeof body.senderName === 'string' ? body.senderName.trim().slice(0, 100) : ''
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : ''
    const accuracy = body.accuracy != null && Number.isFinite(Number(body.accuracy)) ? Math.round(Number(body.accuracy)) : undefined

    const proposal = await saveProposal(bucket, sql, familyId, {
      kind: 'grave-location',
      personId,
      personName,
      senderName,
      note,
      changes: { latitude, longitude, ...(accuracy != null && { accuracy }) },
      current: { latitude: person.latitude, longitude: person.longitude },
    })

    return json({ proposal, pendingApproval: true }, { status: 201 })
  }

  throw new HttpError('Hành động không được hỗ trợ.', 400)
})

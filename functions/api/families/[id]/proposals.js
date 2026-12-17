import { getDb } from '../../../../lib/db.js'
import { signScopedToken, verifyScopedToken } from '../../../../lib/auth.js'
import { assertPersonQuota } from '../../../../lib/quota.js'
import { assembleFamilyChartData, computeDisplayGenerations } from '../../../../lib/tree.js'
import { withErrorHandling, json, getFamilyRole, requireFamilyRole, requireUser, HttpError } from '../../../../lib/http.js'

const RELATION_LABELS = {
  father: 'Cha',
  mother: 'Mẹ',
  child: 'Con',
  spouse: 'Vợ / Chồng',
}

export const FAMILY_SHARE_PURPOSE = 'tomb-map-share'
export const FAMILY_SHARE_TTL_SECONDS = 365 * 24 * 60 * 60 // 1 year
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PROPOSAL_ID_RE = /^\d{13}-[0-9a-f-]{36}$/i
const MAX_MEDIA_BYTES = 20 * 1024 * 1024 // 20 MB for regular attachments
const MAX_3D_MEDIA_BYTES = 80 * 1024 * 1024 // 80 MB for 3D reference video footage

const MEDIA_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-m4a': 'm4a',
}

export const proposalPrefix = (familyId) => `proposals/${familyId}/`
export const proposalKey = (familyId, id) => `proposals/${familyId}/${id}`
export const proposalMediaKey = (familyId, id) => `proposals-media/${familyId}/${id}`

export async function verifyFamilyShareToken(token, familyId, secret) {
  if (!token || !secret) return false
  const payload = await verifyScopedToken(token, secret, FAMILY_SHARE_PURPOSE)
  return Boolean(payload && payload.familyId === familyId)
}

export async function notifyFamilyManagers(sql, familyId, personId, message) {
  try {
    const managers = await sql`select user_id from family_members where family_id = ${familyId}`
    for (const m of managers) {
      await sql`
        insert into notifications (user_id, type, message, family_id, person_id)
        values (${m.user_id}, 'proposal_submitted', ${message}, ${familyId}, ${personId || null})
      `
    }
  } catch (err) {
    console.error('Failed to insert proposal notification:', err)
  }
}

export async function saveProposal(bucket, sql, familyId, proposalData, mediaFile = null) {
  if (!bucket) {
    throw new HttpError('Hệ thống lưu trữ đề xuất chưa sẵn sàng.', 503)
  }
  const now = Date.now()
  const id = `${String(9_999_999_999_999 - now)}-${crypto.randomUUID()}`
  const mediaMeta = mediaFile
    ? {
        type: mediaFile.type,
        size: mediaFile.size,
        name: mediaFile.name || `tu-lieu.${MEDIA_EXTENSIONS[mediaFile.type] || 'bin'}`,
      }
    : null

  const proposal = {
    id,
    familyId,
    status: 'pending',
    createdAt: new Date(now).toISOString(),
    ...proposalData,
    media: mediaMeta,
  }

  if (mediaFile) {
    await bucket.put(proposalMediaKey(familyId, id), mediaFile, {
      httpMetadata: { contentType: mediaFile.type },
    })
  }
  try {
    await bucket.put(proposalKey(familyId, id), JSON.stringify(proposal))
  } catch (err) {
    if (mediaFile) await bucket.delete(proposalMediaKey(familyId, id)).catch(() => {})
    throw err
  }

  const senderPart = proposal.senderName ? ` từ ${proposal.senderName}` : ''
  const parts = []
  if (proposal.kind === 'add-relative') {
    const relLabel = RELATION_LABELS[proposal.relation] || 'người thân'
    parts.push(`thêm ${relLabel} (${proposal.newPersonName || 'thành viên mới'})`)
  } else if (proposal.kind === '3d-reference') {
    const spaceDesc = [proposal.spaceType, proposal.spaceName].filter(Boolean).join(' – ') || 'không gian di sản'
    parts.push(`tư liệu dựng 3D (${spaceDesc})`)
  } else {
    if (proposal.kind === 'grave-location' || (proposal.changes?.latitude != null && proposal.changes?.longitude != null)) {
      parts.push('vị trí mộ')
    }
    if (proposal.kind !== 'grave-location' && Object.keys(proposal.changes || {}).some((k) => k !== 'latitude' && k !== 'longitude' && k !== 'accuracy')) {
      parts.push('thông tin thành viên')
    }
    if (mediaMeta) {
      parts.push(mediaMeta.type.startsWith('image/') ? 'hình ảnh' : mediaMeta.type.startsWith('video/') ? 'video' : 'ghi âm')
    }
  }
  const summary = parts.length ? parts.join(', ') : 'tư liệu'
  const msg = `Đề xuất ${summary} cho ${proposal.personName || 'gia phả'}${senderPart} đang chờ bạn duyệt.`
  await notifyFamilyManagers(sql, familyId, proposal.personId, msg)
  return proposal
}

function cleanText(value, maxLen = 200) {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed
}

function normalizeNameKey(lastName, firstName) {
  return `${lastName || ''} ${firstName || ''}`
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd')
    .replace(/\s+/g, ' ')
}

export const onRequestGet = withErrorHandling(async (context) => {
  const familyId = context.params.id
  const sql = getDb(context)
  const bucket = context.env.PHOTOS
  const searchParams = new URL(context.request.url).searchParams
  const shareToken = searchParams.get('t')

  const [family] = await sql`select id, name, kinship_settings from families where id = ${familyId}`
  if (!family) return json({ error: 'Không tìm thấy gia phả.' }, { status: 404 })

  const userRole = context.data.user ? await getFamilyRole(sql, familyId, context.data.user.id) : null
  const hasShareToken = await verifyFamilyShareToken(shareToken, familyId, context.env.SESSION_SECRET)

  if (!userRole && !hasShareToken) {
    throw new HttpError('Liên kết không hợp lệ hoặc đã hết hạn.', 403)
  }

  // Manager downloading/previewing a proposal attachment
  if (searchParams.has('attachment')) {
    if (!userRole) throw new HttpError('Chỉ quản trị viên mới được xem tệp đính kèm.', 403)
    const id = searchParams.get('attachment')
    if (!PROPOSAL_ID_RE.test(id || '')) throw new HttpError('Không tìm thấy tệp đính kèm.', 404)
    const proposal = (await bucket?.get(proposalKey(familyId, id)))?.json()
    const file = proposal?.media && (await bucket.get(proposalMediaKey(familyId, id)))
    if (!file) throw new HttpError('Không tìm thấy tệp đính kèm.', 404)

    const mime = proposal.media.type || 'application/octet-stream'
    const ext = MEDIA_EXTENSIONS[mime] || 'bin'
    const inline = searchParams.get('download') !== '1' && (mime.startsWith('image/') || mime.startsWith('video/') || mime.startsWith('audio/'))
    return new Response(file.body, {
      headers: {
        'Content-Type': mime,
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="tu-lieu-gia-pha.${ext}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  }

  // Form data for relatives (or managers previewing the form)
  if (searchParams.get('mode') === 'form' || !userRole) {
    const rows = await sql`
      select id, family_id, first_name, last_name, gender, is_alive,
             birth_date, birth_date_text, death_date, death_date_text,
             birthplace, deathplace, profession, bio, photo_url,
             latitude, longitude, father_id, mother_id
      from persons
      where family_id = ${familyId}
      order by last_name asc, first_name asc
    `
    const spousePairs = await sql`
      select s.person_a, s.person_b
      from spouses s
      join persons pa on pa.id = s.person_a
      where pa.family_id = ${familyId}
    `
    const treeData = assembleFamilyChartData(rows, spousePairs)
    const generations = computeDisplayGenerations(rows, spousePairs)

    // Load live pending add-relative proposals so every contributor sees them across sessions/devices
    let pendingAdditions = []
    if (bucket) {
      try {
        const page = await bucket.list({ prefix: proposalPrefix(familyId), limit: 60 })
        const items = await Promise.all(
          page.objects.map(async ({ key }) => {
            try {
              return (await bucket.get(key))?.json()
            } catch {
              return null
            }
          })
        )
        pendingAdditions = items
          .filter((p) => p && p.status === 'pending' && p.kind === 'add-relative' && p.personId)
          .map((p) => ({
            tempId: `pending-${p.id}`,
            anchorId: p.personId,
            relation: p.relation,
            lastName: p.changes?.lastName || '',
            firstName: p.changes?.firstName || '',
            gender: p.changes?.gender || 'M',
            birthDateText: p.changes?.birthDateText || '',
            deathDateText: p.changes?.deathDateText || '',
            senderName: p.senderName || '',
          }))
      } catch {
        pendingAdditions = []
      }
    }

    return json({
      family: { id: family.id, name: family.name },
      kinshipSettings: family.kinship_settings || { style: 'confucian', labels: {} },
      isManager: Boolean(userRole),
      treeData,
      pendingAdditions,
      persons: rows.map((p) => ({
        id: p.id,
        firstName: p.first_name || '',
        lastName: p.last_name || '',
        name: `${p.last_name || ''} ${p.first_name || ''}`.trim() || 'Chưa có tên',
        generation: generations.get(p.id) ?? null,
        gender: p.gender,
        isAlive: p.is_alive,
        birthDateText: p.birth_date_text || (p.birth_date ? String(p.birth_date).slice(0, 10) : ''),
        deathDateText: p.death_date_text || (p.death_date ? String(p.death_date).slice(0, 10) : ''),
        birthplace: p.birthplace || '',
        deathplace: p.deathplace || '',
        profession: p.profession || '',
        bio: p.bio || '',
        latitude: p.latitude,
        longitude: p.longitude,
      })),
    })
  }

  // Manager view: list proposals from R2
  let proposals = []
  if (bucket) {
    const page = await bucket.list({ prefix: proposalPrefix(familyId), limit: 60 })
    const items = await Promise.all(
      page.objects.map(async ({ key }) => {
        try {
          return (await bucket.get(key))?.json()
        } catch {
          return null
        }
      })
    )
    proposals = items.filter(Boolean)
  }

  const filterStatus = searchParams.get('status')
  if (filterStatus) {
    proposals = proposals.filter((p) => p.status === filterStatus)
  }

  return json({
    family,
    proposals,
    pendingCount: proposals.filter((p) => p.status === 'pending').length,
  })
})

async function handleSubmitProposal(context, sql, bucket, familyId, searchParams, body, mediaFile) {
  const shareToken = searchParams.get('t') || body.token
  const userRole = context.data.user ? await getFamilyRole(sql, familyId, context.data.user.id) : null
  const hasShareToken = await verifyFamilyShareToken(shareToken, familyId, context.env.SESSION_SECRET)

  if (!userRole && !hasShareToken) {
    throw new HttpError('Liên kết không hợp lệ hoặc đã hết hạn.', 403)
  }

  const kind = body.kind === 'grave-location'
    ? 'grave-location'
    : body.kind === '3d-reference'
      ? '3d-reference'
      : body.kind === 'add-relative'
        ? 'add-relative'
        : 'member-info'
  const maxBytes = kind === '3d-reference' ? MAX_3D_MEDIA_BYTES : MAX_MEDIA_BYTES

  if (mediaFile) {
    if (mediaFile.size > maxBytes) {
      const mb = Math.round(maxBytes / (1024 * 1024))
      throw new HttpError(`Tệp quá lớn. Vui lòng chọn tệp tối đa ${mb} MB.`, 413)
    }
    const baseMime = (mediaFile.type || '').split(';')[0].trim().toLowerCase()
    if (!Object.hasOwn(MEDIA_EXTENSIONS, baseMime)) {
      throw new HttpError('Định dạng tệp chưa được hỗ trợ. Vui lòng chọn ảnh (JPG/PNG/WEBP/HEIC), video (MP4/MOV) hoặc ghi âm.', 400)
    }
  }

  const personId = String(body.personId || '')
  let person = null
  if (personId) {
    if (!UUID_RE.test(personId)) {
      throw new HttpError('Mã thành viên không hợp lệ.', 400)
    }
    const [found] = await sql`
      select id, first_name, last_name, gender, is_alive, birth_date_text, death_date_text,
             birthplace, deathplace, profession, bio, latitude, longitude, father_id, mother_id
      from persons
      where id = ${personId} and family_id = ${familyId}
    `
    if (!found) {
      throw new HttpError('Không tìm thấy thành viên này trong gia phả.', 404)
    }
    person = found
  } else if (!mediaFile && !cleanText(body.note, 1000)) {
    throw new HttpError('Vui lòng chọn thành viên hoặc gửi ảnh/video/ghi chú.', 400)
  }

  const senderName = cleanText(body.senderName, 100) || ''
  const note = cleanText(body.note, 1000) || ''
  const angleLabel = cleanText(body.angleLabel, 120) || ''
  const spaceType = cleanText(body.spaceType, 80) || ''
  const spaceName = cleanText(body.spaceName, 140) || ''
  const personName = person
    ? `${person.last_name || ''} ${person.first_name || ''}`.trim() || 'Chưa có tên'
    : kind === '3d-reference'
      ? [spaceType, spaceName].filter(Boolean).join(' — ') || 'Không gian di sản (Dựng 3D)'
      : 'Tư liệu chung của gia phả'

  const changes = {}
  const current = {}
  let extraMeta = {}

  if (kind === 'add-relative') {
    if (!person) throw new HttpError('Vui lòng chọn thành viên có sẵn trong gia phả.', 400)
    const relation = String(body.relation || '')
    if (!Object.hasOwn(RELATION_LABELS, relation)) {
      throw new HttpError('Vui lòng chọn mối quan hệ (Cha, Mẹ, Con hoặc Vợ/Chồng).', 400)
    }
    if (relation === 'father' && person.father_id) {
      throw new HttpError('Thành viên này đã có Cha trong cây gia phả. Hãy chọn sửa hồ sơ Cha thay vì thêm mới.', 409)
    }
    if (relation === 'mother' && person.mother_id) {
      throw new HttpError('Thành viên này đã có Mẹ trong cây gia phả. Hãy chọn sửa hồ sơ Mẹ thay vì thêm mới.', 409)
    }
    const np = body.newPerson || {}
    const firstName = cleanText(String(np.firstName ?? ''), 120)
    const lastName = cleanText(String(np.lastName ?? ''), 120) || ''
    if (!firstName) {
      throw new HttpError('Vui lòng nhập Tên của người thân mới.', 400)
    }
    const gender = relation === 'father' ? 'M' : relation === 'mother' ? 'F' : String(np.gender || '')
    if (gender !== 'M' && gender !== 'F') {
      throw new HttpError('Vui lòng chọn giới tính (Nam hoặc Nữ).', 400)
    }
    const birthDateText = cleanText(String(np.birthDateText ?? ''), 100) || ''
    const deathDateText = cleanText(String(np.deathDateText ?? ''), 100) || ''
    const newPersonName = `${lastName} ${firstName}`.trim()
    const targetNameKey = normalizeNameKey(lastName, firstName)

    // Guard against duplicate child or spouse with identical name already in tree
    if (relation === 'child') {
      const existingChildren = await sql`
        select first_name, last_name from persons
        where family_id = ${familyId} and (father_id = ${person.id} or mother_id = ${person.id})
      `
      if (existingChildren.some((c) => normalizeNameKey(c.last_name, c.first_name) === targetNameKey)) {
        throw new HttpError(`Người con tên “${newPersonName}” đã có trong nhánh của ${personName} rồi.`, 409)
      }
    } else if (relation === 'spouse') {
      const existingSpouses = await sql`
        select p.first_name, p.last_name
        from spouses s
        join persons p on p.id = case when s.person_a = ${person.id} then s.person_b else s.person_a end
        where (s.person_a = ${person.id} or s.person_b = ${person.id}) and p.family_id = ${familyId}
      `
      if (existingSpouses.some((s) => normalizeNameKey(s.last_name, s.first_name) === targetNameKey)) {
        throw new HttpError(`Người vợ/chồng tên “${newPersonName}” đã có trong hồ sơ của ${personName} rồi.`, 409)
      }
    }

    changes.firstName = firstName
    if (lastName) changes.lastName = lastName
    changes.gender = gender
    if (birthDateText) changes.birthDateText = birthDateText
    if (deathDateText) changes.deathDateText = deathDateText
    extraMeta = {
      relation,
      relationLabel: RELATION_LABELS[relation],
      newPersonName,
    }
  } else if (kind === '3d-reference') {
    if (!mediaFile) {
      throw new HttpError('Vui lòng quay video hoặc chọn ảnh khu mộ để gửi làm tư liệu dựng 3D.', 400)
    }
    if (body.latitude != null && body.longitude != null) {
      const lat = Number(body.latitude)
      const lng = Number(body.longitude)
      if (Number.isFinite(lat) && lat >= -90 && lat <= 90 && Number.isFinite(lng) && lng >= -180 && lng <= 180) {
        changes.latitude = lat
        changes.longitude = lng
        if (body.accuracy != null && Number.isFinite(Number(body.accuracy))) {
          changes.accuracy = Math.round(Number(body.accuracy))
        }
      }
    }
  } else if (kind === 'grave-location') {
    if (!person) throw new HttpError('Vui lòng chọn thành viên cần cập nhật vị trí mộ.', 400)
    const latitude = Number(body.latitude)
    const longitude = Number(body.longitude)
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new HttpError('Tọa độ GPS không hợp lệ.', 400)
    }
    changes.latitude = latitude
    changes.longitude = longitude
    if (body.accuracy != null && Number.isFinite(Number(body.accuracy))) {
      changes.accuracy = Math.round(Number(body.accuracy))
    }
    current.latitude = person.latitude
    current.longitude = person.longitude
  } else if (person) {
    const fieldMap = [
      ['lastName', 'last_name', 120],
      ['firstName', 'first_name', 120],
      ['birthDateText', 'birth_date_text', 100],
      ['deathDateText', 'death_date_text', 100],
      ['birthplace', 'birthplace', 200],
      ['deathplace', 'deathplace', 200],
      ['profession', 'profession', 200],
      ['bio', 'bio', 2000],
    ]
    for (const [key, col, maxLen] of fieldMap) {
      if (body.changes && Object.prototype.hasOwnProperty.call(body.changes, key)) {
        const nextVal = cleanText(String(body.changes[key] ?? ''), maxLen)
        const curVal = String(person[col] ?? '').trim()
        if (nextVal !== curVal) {
          changes[key] = nextVal
          current[key] = curVal
        }
      }
    }
    if (body.changes?.latitude != null && body.changes?.longitude != null) {
      const lat = Number(body.changes.latitude)
      const lng = Number(body.changes.longitude)
      if (Number.isFinite(lat) && lat >= -90 && lat <= 90 && Number.isFinite(lng) && lng >= -180 && lng <= 180) {
        changes.latitude = lat
        changes.longitude = lng
        if (body.changes.accuracy != null && Number.isFinite(Number(body.changes.accuracy))) {
          changes.accuracy = Math.round(Number(body.changes.accuracy))
        }
        current.latitude = person.latitude
        current.longitude = person.longitude
      }
    }
  }

  if (!Object.keys(changes).length && !note && !mediaFile) {
    throw new HttpError('Bạn chưa thay đổi thông tin nào, chưa lấy vị trí mộ và chưa đính kèm ảnh/video/ghi chú.', 400)
  }

  const proposal = await saveProposal(
    bucket,
    sql,
    familyId,
    {
      kind,
      ...extraMeta,
      ...(spaceType && { spaceType }),
      ...(spaceName && { spaceName }),
      ...(angleLabel && { angleLabel }),
      personId: person?.id || null,
      personName,
      senderName,
      note,
      changes,
      current,
    },
    mediaFile
  )

  return json({ proposal, pendingApproval: true }, { status: 201 })
}

export const onRequestPost = withErrorHandling(async (context) => {
  const familyId = context.params.id
  const sql = getDb(context)
  const bucket = context.env.PHOTOS
  const searchParams = new URL(context.request.url).searchParams
  const contentType = (context.request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase()

  // Support multipart/form-data for unified submissions with optional photo/video/audio
  if (contentType === 'multipart/form-data') {
    const form = await context.request.formData().catch(() => {
      throw new HttpError('Không đọc được dữ liệu biểu mẫu.', 400)
    })
    let payload = {}
    const rawPayload = form.get('payload')
    if (typeof rawPayload === 'string' && rawPayload) {
      try {
        payload = JSON.parse(rawPayload)
      } catch {
        throw new HttpError('Dữ liệu gửi lên không hợp lệ.', 400)
      }
    }
    const mediaValue = form.get('media')
    const mediaFile = mediaValue instanceof File && mediaValue.size > 0 ? mediaValue : null
    return handleSubmitProposal(context, sql, bucket, familyId, searchParams, payload, mediaFile)
  }

  const body = await context.request.json().catch(() => {
    throw new HttpError('Dữ liệu gửi lên không hợp lệ.', 400)
  })

  if (body?.action === 'bulk-anniversaries') {
    const user = requireUser(context)
    await requireFamilyRole(sql, familyId, user.id)
    const items = Array.isArray(body.items) ? body.items : []
    if (!items.length || items.length > 300) {
      throw new HttpError('Danh sách ngày giỗ không hợp lệ.', 400)
    }
    let updatedCount = 0
    for (const item of items) {
      const pid = String(item?.personId || '')
      if (!UUID_RE.test(pid)) continue
      const deathText = cleanText(String(item?.deathDateText ?? ''), 100)
      const isAlive = !deathText
      const res = await sql`
        update persons
        set death_date_text = ${deathText || null},
            is_alive = ${isAlive},
            updated_at = now()
        where id = ${pid} and family_id = ${familyId}
        returning id
      `
      if (res.length > 0) updatedCount += 1
    }
    return json({ ok: true, updatedCount })
  }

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

  if (body?.action === 'submit') {
    return handleSubmitProposal(context, sql, bucket, familyId, searchParams, body, null)
  }

  if (body?.action === 'approve' || body?.action === 'reject') {
    const user = requireUser(context)
    await requireFamilyRole(sql, familyId, user.id)
    if (!bucket) throw new HttpError('Hệ thống lưu trữ đề xuất chưa sẵn sàng.', 503)

    const id = String(body.id || '')
    if (!PROPOSAL_ID_RE.test(id)) {
      throw new HttpError('Mã đề xuất không hợp lệ.', 400)
    }

    const key = proposalKey(familyId, id)
    const proposalObj = await bucket.get(key)
    const proposal = await proposalObj?.json()
    if (!proposal || proposal.familyId !== familyId) {
      throw new HttpError('Không tìm thấy đề xuất này.', 404)
    }
    if (proposal.status !== 'pending') {
      throw new HttpError('Đề xuất này đã được xử lý trước đó.', 409)
    }

    if (body.action === 'reject') {
      await bucket.put(
        key,
        JSON.stringify({
          ...proposal,
          status: 'rejected',
          reviewedBy: user.email,
          reviewedAt: new Date().toISOString(),
        })
      )
      return json({ ok: true, status: 'rejected' })
    }

    let updated = null
    if (proposal.kind === 'add-relative') {
      await assertPersonQuota(sql, familyId, 1)
      const [anchor] = await sql`
        select id, first_name, last_name, gender, father_id, mother_id
        from persons
        where id = ${proposal.personId} and family_id = ${familyId}
      `
      if (!anchor) {
        throw new HttpError('Thành viên gốc không còn tồn tại trong gia phả.', 404)
      }

      const c = proposal.changes || {}
      const rel = proposal.relation
      const newFirst = c.firstName || 'Chưa có tên'
      const newLast = c.lastName || ''
      const newGender = rel === 'father' ? 'M' : rel === 'mother' ? 'F' : (c.gender === 'F' ? 'F' : 'M')
      const newBirth = c.birthDateText || null
      const newDeath = c.deathDateText || null
      const newIsAlive = !newDeath
      const targetNameKey = normalizeNameKey(newLast, newFirst)

      // Strict tree-integrity checks before merging!
      if (rel === 'father' && anchor.father_id) {
        throw new HttpError('Thành viên này đã có Cha trong cây gia phả. Không thể gộp đè để tránh làm hỏng nhánh cũ — hãy từ chối đề xuất này.', 409)
      }
      if (rel === 'mother' && anchor.mother_id) {
        throw new HttpError('Thành viên này đã có Mẹ trong cây gia phả. Không thể gộp đè để tránh làm hỏng nhánh cũ — hãy từ chối đề xuất này.', 409)
      }
      if (rel === 'child') {
        const existingChildren = await sql`
          select first_name, last_name from persons
          where family_id = ${familyId} and (father_id = ${anchor.id} or mother_id = ${anchor.id})
        `
        if (existingChildren.some((ch) => normalizeNameKey(ch.last_name, ch.first_name) === targetNameKey)) {
          throw new HttpError(`Đã có người con tên “${proposal.newPersonName || newFirst}” trong nhánh này. Hãy kiểm tra lại để tránh trùng lặp.`, 409)
        }
      }
      if (rel === 'spouse') {
        const existingSpouses = await sql`
          select p.first_name, p.last_name
          from spouses s
          join persons p on p.id = case when s.person_a = ${anchor.id} then s.person_b else s.person_a end
          where (s.person_a = ${anchor.id} or s.person_b = ${anchor.id}) and p.family_id = ${familyId}
        `
        if (existingSpouses.some((sp) => normalizeNameKey(sp.last_name, sp.first_name) === targetNameKey)) {
          throw new HttpError(`Đã có người vợ/chồng tên “${proposal.newPersonName || newFirst}” trong hồ sơ này.`, 409)
        }
      }

      // Claim proposal atomically in R2 before inserting into DB so concurrent double-clicks cannot duplicate
      const claimed = await bucket.put(
        key,
        JSON.stringify({
          ...proposal,
          status: 'approved',
          reviewedBy: user.email,
          reviewedAt: new Date().toISOString(),
        }),
        { onlyIf: { etagMatches: proposalObj.etag } }
      )
      if (!claimed) {
        throw new HttpError('Đề xuất này vừa được xử lý ở nơi khác. Hãy tải lại danh sách.', 409)
      }

      let fatherId = null
      let motherId = null
      if (rel === 'child') {
        if (anchor.gender === 'M') fatherId = anchor.id
        else motherId = anchor.id

        // If anchor has exactly one opposite-gender spouse, link them as the other parent too
        const spouseRows = await sql`
          select p.id, p.gender
          from spouses s
          join persons p on p.id = case when s.person_a = ${anchor.id} then s.person_b else s.person_a end
          where (s.person_a = ${anchor.id} or s.person_b = ${anchor.id})
            and p.family_id = ${familyId}
            and p.gender <> ${anchor.gender}
        `
        if (spouseRows.length === 1) {
          if (spouseRows[0].gender === 'M' && !fatherId) fatherId = spouseRows[0].id
          if (spouseRows[0].gender === 'F' && !motherId) motherId = spouseRows[0].id
        }
      }

      const [inserted] = await sql`
        insert into persons (
          family_id, first_name, last_name, gender,
          birth_date_text, death_date_text, is_alive,
          father_id, mother_id
        )
        values (
          ${familyId}, ${newFirst}, ${newLast}, ${newGender},
          ${newBirth}, ${newDeath}, ${newIsAlive},
          ${fatherId}, ${motherId}
        )
        returning id, first_name, last_name, death_date, death_date_text, birth_date, longitude, latitude, photo_url
      `

      const newId = inserted.id
      if (rel === 'father') {
        await sql`update persons set father_id = ${newId}, updated_at = now() where id = ${anchor.id} and family_id = ${familyId} and father_id is null`
        if (anchor.mother_id) {
          const [a, b] = newId < anchor.mother_id ? [newId, anchor.mother_id] : [anchor.mother_id, newId]
          await sql`insert into spouses (person_a, person_b) values (${a}, ${b}) on conflict do nothing`
        }
      } else if (rel === 'mother') {
        await sql`update persons set mother_id = ${newId}, updated_at = now() where id = ${anchor.id} and family_id = ${familyId} and mother_id is null`
        if (anchor.father_id) {
          const [a, b] = newId < anchor.father_id ? [newId, anchor.father_id] : [anchor.father_id, newId]
          await sql`insert into spouses (person_a, person_b) values (${a}, ${b}) on conflict do nothing`
        }
      } else if (rel === 'spouse') {
        const [a, b] = newId < anchor.id ? [newId, anchor.id] : [anchor.id, newId]
        await sql`insert into spouses (person_a, person_b) values (${a}, ${b}) on conflict do nothing`
      }
      updated = inserted
      return json({ ok: true, status: 'approved', newPersonId: newId })
    } else if (proposal.personId) {
      const [existing] = await sql`
        select id, first_name, last_name, birth_date_text, death_date_text,
               birthplace, deathplace, profession, bio, latitude, longitude, is_alive, photo_url
        from persons
        where id = ${proposal.personId} and family_id = ${familyId}
      `
      if (!existing) {
        throw new HttpError('Thành viên này không còn tồn tại trong gia phả.', 404)
      }

      const c = proposal.changes || {}
      const nextFirst = c.firstName !== undefined && c.firstName !== '' ? c.firstName : existing.first_name
      const nextLast = c.lastName !== undefined ? c.lastName : existing.last_name
      const nextBirth = c.birthDateText !== undefined ? (c.birthDateText || null) : existing.birth_date_text
      const nextDeath = c.deathDateText !== undefined ? (c.deathDateText || null) : existing.death_date_text
      const nextBirthplace = c.birthplace !== undefined ? (c.birthplace || null) : existing.birthplace
      const nextDeathplace = c.deathplace !== undefined ? (c.deathplace || null) : existing.deathplace
      const nextProfession = c.profession !== undefined ? (c.profession || null) : existing.profession
      const nextBio = c.bio !== undefined ? (c.bio || null) : existing.bio
      const nextLat = c.latitude !== undefined ? Number(c.latitude) : existing.latitude
      const nextLng = c.longitude !== undefined ? Number(c.longitude) : existing.longitude
      const nextIsAlive = nextDeath ? false : existing.is_alive

      let nextPhotoUrl = existing.photo_url
      // Optional: if admin checked "useAsAvatar" and attachment is an image, copy to person's R2 avatar!
      if (body.useAsAvatar && proposal.media?.type?.startsWith('image/')) {
        const mediaObj = await bucket.get(proposalMediaKey(familyId, id))
        if (mediaObj) {
          await bucket.put(`persons/${proposal.personId}`, mediaObj.body, {
            httpMetadata: { contentType: proposal.media.type },
          })
          nextPhotoUrl = `/api/persons/${proposal.personId}/photo?v=${Date.now()}`
        }
      }

      const [row] = await sql`
        update persons
        set first_name = ${nextFirst},
            last_name = ${nextLast},
            birth_date_text = ${nextBirth},
            death_date_text = ${nextDeath},
            is_alive = ${nextIsAlive},
            birthplace = ${nextBirthplace},
            deathplace = ${nextDeathplace},
            profession = ${nextProfession},
            bio = ${nextBio},
            latitude = ${nextLat},
            longitude = ${nextLng},
            photo_url = ${nextPhotoUrl},
            updated_at = now()
        where id = ${proposal.personId} and family_id = ${familyId}
        returning id, first_name, last_name, death_date, death_date_text, birth_date, longitude, latitude, photo_url
      `
      updated = row
    }

    await bucket.put(
      key,
      JSON.stringify({
        ...proposal,
        status: 'approved',
        reviewedBy: user.email,
        reviewedAt: new Date().toISOString(),
      })
    )

    return json({
      ok: true,
      status: 'approved',
      grave: updated
        ? {
            id: updated.id,
            name: `${updated.last_name || ''} ${updated.first_name || ''}`.trim() || 'Chưa có tên',
            birthDate: updated.birth_date,
            deathDate: updated.death_date,
            deathDateText: updated.death_date_text,
            longitude: updated.longitude,
            latitude: updated.latitude,
            photoUrl: updated.photo_url,
            hasLocation: updated.latitude != null && updated.longitude != null,
          }
        : null,
    })
  }

  throw new HttpError('Hành động không được hỗ trợ.', 400)
})

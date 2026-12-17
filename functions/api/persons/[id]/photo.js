import { getDb } from '../../../../lib/db.js'
import { authorizeFamilyRead } from '../../../../lib/access.js'
import { verifyFamilyShareToken } from '../../families/[id]/proposals.js'
import { withErrorHandling, json, requireUser, requireFamilyRole, HttpError } from '../../../../lib/http.js'

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const MAX_BYTES = 5 * 1024 * 1024 // 5MB

function photoKey(personId) {
  return `persons/${personId}`
}

async function loadPersonWithFamily(sql, personId) {
  const rows = await sql`
    select p.id, p.family_id, f.id as f_id, f.visibility, f.view_password_hash
    from persons p
    join families f on f.id = p.family_id
    where p.id = ${personId}
  `
  if (rows.length === 0) throw new HttpError('Không tìm thấy người này.', 404)
  const row = rows[0]
  return { familyId: row.family_id, family: { id: row.f_id, visibility: row.visibility, view_password_hash: row.view_password_hash } }
}

export const onRequestGet = withErrorHandling(async (context) => {
  const personId = context.params.id
  const sql = getDb(context)
  const searchParams = new URL(context.request.url).searchParams
  const viewPassword = searchParams.get('vp')
  const shareToken = searchParams.get('t')

  const { familyId, family } = await loadPersonWithFamily(sql, personId)
  const hasShareToken = await verifyFamilyShareToken(shareToken, familyId, context.env.SESSION_SECRET)
  if (!hasShareToken) {
    await authorizeFamilyRead(sql, family, context.data.user, viewPassword)
  }

  const object = await context.env.PHOTOS.get(photoKey(personId))
  if (!object) return json({ error: 'Chưa có ảnh.' }, { status: 404 })

  return new Response(object.body, {
    headers: {
      'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream',
      'Cache-Control': 'private, max-age=3600',
      ETag: object.httpEtag,
    },
  })
})

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const personId = context.params.id
  const sql = getDb(context)

  const { familyId } = await loadPersonWithFamily(sql, personId)
  await requireFamilyRole(sql, familyId, user.id)

  const contentType = context.request.headers.get('Content-Type') || ''
  if (!ALLOWED_TYPES.has(contentType)) {
    throw new HttpError('Định dạng ảnh không hỗ trợ (chỉ JPEG/PNG/WEBP/GIF).', 415)
  }

  const buffer = await context.request.arrayBuffer()
  if (buffer.byteLength === 0) throw new HttpError('Tệp ảnh trống.', 400)
  if (buffer.byteLength > MAX_BYTES) throw new HttpError('Ảnh vượt quá 5MB.', 413)

  await context.env.PHOTOS.put(photoKey(personId), buffer, { httpMetadata: { contentType } })

  const photoUrl = `/api/persons/${personId}/photo`
  await sql`update persons set photo_url = ${photoUrl}, updated_at = now() where id = ${personId}`
  await sql`
    insert into audit_logs (family_id, user_id, action, entity_type, entity_id)
    values (${familyId}, ${user.id}, 'upload_photo', 'person', ${personId})
  `

  return json({ photoUrl }, { status: 201 })
})

export const onRequestDelete = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const personId = context.params.id
  const sql = getDb(context)

  const { familyId } = await loadPersonWithFamily(sql, personId)
  await requireFamilyRole(sql, familyId, user.id)

  await context.env.PHOTOS.delete(photoKey(personId))
  await sql`update persons set photo_url = null, updated_at = now() where id = ${personId}`
  await sql`
    insert into audit_logs (family_id, user_id, action, entity_type, entity_id)
    values (${familyId}, ${user.id}, 'delete_photo', 'person', ${personId})
  `

  return json({ ok: true })
})

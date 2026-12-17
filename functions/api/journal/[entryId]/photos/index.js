import { getDb } from '../../../../../lib/db.js'
import { withErrorHandling, json, requireUser, HttpError } from '../../../../../lib/http.js'
import { assertUuid, buildPersonalPhotoUrl } from '../../../../../lib/journal.js'

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const MAX_BYTES = 5 * 1024 * 1024 // 5MB
const MAX_PHOTOS_PER_ENTRY = 10

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const entryId = context.params.entryId
  assertUuid(entryId, 'Mã bài viết')
  const sql = getDb(context)

  const entryRows = await sql`
    select id from journal_entries
    where id = ${entryId} and family_id is null and author_user_id = ${user.id}
  `
  if (entryRows.length === 0) throw new HttpError('Không tìm thấy bài nhật ký.', 404)

  const countRows = await sql`
    select count(*)::int as cnt from journal_entry_photos where entry_id = ${entryId}
  `
  if ((countRows[0]?.cnt || 0) >= MAX_PHOTOS_PER_ENTRY) {
    throw new HttpError(`Mỗi bài nhật ký chỉ tối đa ${MAX_PHOTOS_PER_ENTRY} ảnh.`, 400)
  }

  if (!context.env.PHOTOS) {
    throw new HttpError('Kho lưu trữ ảnh chưa được cấu hình.', 503)
  }

  const rawContentType = (context.request.headers.get('Content-Type') || '').split(';')[0].trim()
  if (!ALLOWED_TYPES.has(rawContentType)) {
    throw new HttpError('Định dạng ảnh không hỗ trợ (chỉ JPEG/PNG/WEBP/GIF).', 415)
  }

  const buffer = await context.request.arrayBuffer()
  if (buffer.byteLength === 0) throw new HttpError('Tệp ảnh trống.', 400)
  if (buffer.byteLength > MAX_BYTES) throw new HttpError('Ảnh vượt quá 5MB.', 413)

  const photoId = crypto.randomUUID()
  const storageKey = `personal-journal/${user.id}/${entryId}/${photoId}`
  const captionHeader = context.request.headers.get('X-Photo-Caption')
  const caption = captionHeader ? decodeURIComponent(captionHeader).trim().slice(0, 200) : null
  const sortOrder = countRows[0]?.cnt || 0

  await context.env.PHOTOS.put(storageKey, buffer, { httpMetadata: { contentType: rawContentType } })

  await sql`
    insert into journal_entry_photos (id, entry_id, storage_key, caption, sort_order)
    values (${photoId}, ${entryId}, ${storageKey}, ${caption}, ${sortOrder})
  `

  return json(
    {
      photo: {
        id: photoId,
        url: buildPersonalPhotoUrl(entryId, photoId),
        caption: caption || '',
        sortOrder,
      },
    },
    { status: 201 }
  )
})

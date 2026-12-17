import { getDb } from '../../../../../lib/db.js'
import { withErrorHandling, json, requireUser, HttpError } from '../../../../../lib/http.js'
import { assertUuid } from '../../../../../lib/journal.js'

export const onRequestGet = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const { entryId, photoId } = context.params
  assertUuid(entryId, 'Mã bài viết')
  assertUuid(photoId, 'Mã ảnh')
  const sql = getDb(context)

  const rows = await sql`
    select p.storage_key
    from journal_entry_photos p
    join journal_entries je on je.id = p.entry_id
    where p.id = ${photoId}
      and p.entry_id = ${entryId}
      and je.family_id is null
      and je.author_user_id = ${user.id}
  `
  if (rows.length === 0) return json({ error: 'Không tìm thấy ảnh.' }, { status: 404 })
  if (!context.env.PHOTOS) return json({ error: 'Kho lưu trữ ảnh chưa được cấu hình.' }, { status: 503 })

  const object = await context.env.PHOTOS.get(rows[0].storage_key)
  if (!object) return json({ error: 'Không tìm thấy tệp ảnh.' }, { status: 404 })

  return new Response(object.body, {
    headers: {
      'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream',
      'Cache-Control': 'private, max-age=86400',
      ...(object.httpEtag ? { ETag: object.httpEtag } : {}),
    },
  })
})

export const onRequestDelete = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const { entryId, photoId } = context.params
  assertUuid(entryId, 'Mã bài viết')
  assertUuid(photoId, 'Mã ảnh')
  const sql = getDb(context)

  const rows = await sql`
    select p.storage_key
    from journal_entry_photos p
    join journal_entries je on je.id = p.entry_id
    where p.id = ${photoId}
      and p.entry_id = ${entryId}
      and je.family_id is null
      and je.author_user_id = ${user.id}
  `
  if (rows.length === 0) throw new HttpError('Không tìm thấy ảnh.', 404)

  if (context.env.PHOTOS) {
    await context.env.PHOTOS.delete(rows[0].storage_key).catch(() => {})
  }
  await sql`delete from journal_entry_photos where id = ${photoId} and entry_id = ${entryId}`

  return json({ ok: true })
})

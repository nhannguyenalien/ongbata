import { getDb } from '../../../../../../lib/db.js'
import { JournalEntryPatchSchema } from '../../../../../../lib/validation.js'
import { withErrorHandling, json, readJson, requireUser, HttpError } from '../../../../../../lib/http.js'
import {
  assertUuid,
  canEditEntry,
  canViewEntry,
  formatIsoDate,
  hydrateJournalEntries,
  loadFamilyForJournal,
  validateFamilyPersonIds,
} from '../../../../../../lib/journal.js'
import { verifyFamilyShareToken } from '../../proposals.js'

async function loadEntry(sql, familyId, entryId) {
  assertUuid(entryId, 'Mã bài viết')
  const rows = await sql`
    select
      je.id, je.family_id, je.author_user_id, je.title, je.content,
      je.entry_date, je.lunar_date_text, je.category, je.location,
      je.visibility, je.pinned, je.created_at, je.updated_at,
      u.display_name as author_name
    from journal_entries je
    left join users u on u.id = je.author_user_id
    where je.id = ${entryId} and je.family_id = ${familyId}
  `
  if (rows.length === 0) throw new HttpError('Không tìm thấy bài nhật ký.', 404)
  return rows[0]
}

export const onRequestGet = withErrorHandling(async (context) => {
  const { id: familyId, entryId } = context.params
  const sql = getDb(context)
  const searchParams = new URL(context.request.url).searchParams
  const viewPassword = searchParams.get('vp')
  const shareToken = searchParams.get('t')

  const hasShareToken = await verifyFamilyShareToken(shareToken, familyId, context.env.SESSION_SECRET)
  const user = context.data.user || null
  const { userRole } = await loadFamilyForJournal(sql, familyId, { user, viewPassword, hasShareToken })

  const entry = await loadEntry(sql, familyId, entryId)
  const authCtx = { user, userRole, hasShareToken }
  if (!canViewEntry(entry, authCtx)) {
    throw new HttpError('Không có quyền xem bài nhật ký này.', 403)
  }

  const [hydrated] = await hydrateJournalEntries(sql, familyId, [entry], authCtx, { viewPassword, shareToken })
  return json({ entry: hydrated })
})

export const onRequestPatch = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const { id: familyId, entryId } = context.params
  const sql = getDb(context)

  const { userRole } = await loadFamilyForJournal(sql, familyId, {
    user,
    viewPassword: null,
    hasShareToken: false,
  })
  const existing = await loadEntry(sql, familyId, entryId)
  const authCtx = { user, userRole, hasShareToken: false }
  if (!canEditEntry(existing, authCtx)) {
    throw new HttpError('Bạn không có quyền sửa bài nhật ký này.', 403)
  }

  const body = JournalEntryPatchSchema.parse(await readJson(context.request))

  const nextTitle = body.title !== undefined ? body.title : existing.title
  const nextContent = body.content !== undefined ? body.content : existing.content
  const nextEntryDate = body.entryDate !== undefined ? body.entryDate : formatIsoDate(existing.entry_date)
  const nextLunar = body.lunarDateText !== undefined ? (body.lunarDateText || null) : existing.lunar_date_text
  const nextCategory = body.category !== undefined ? body.category : existing.category
  const nextLocation = body.location !== undefined ? (body.location || null) : existing.location
  const nextVisibility = body.visibility !== undefined ? body.visibility : existing.visibility
  const nextPinned = body.pinned !== undefined ? body.pinned : existing.pinned

  // Only the original author can switch an entry to 'private' (so moderators don't accidentally hide it from themselves)
  if (nextVisibility === 'private' && existing.author_user_id !== user.id) {
    throw new HttpError('Chỉ tác giả bài viết mới có thể chuyển sang chế độ Chỉ mình tôi.', 403)
  }

  const updatedRows = await sql`
    update journal_entries
    set
      title = ${nextTitle},
      content = ${nextContent},
      entry_date = ${nextEntryDate},
      lunar_date_text = ${nextLunar},
      category = ${nextCategory},
      location = ${nextLocation},
      visibility = ${nextVisibility},
      pinned = ${nextPinned},
      updated_at = now()
    where id = ${entryId} and family_id = ${familyId}
    returning
      id, family_id, author_user_id, title, content, entry_date,
      lunar_date_text, category, location, visibility, pinned, created_at, updated_at
  `
  const updated = updatedRows[0]
  updated.author_name = existing.author_name

  if (body.personIds !== undefined) {
    const validPersonIds = await validateFamilyPersonIds(sql, familyId, body.personIds)
    await sql`delete from journal_entry_persons where entry_id = ${entryId}`
    for (const personId of validPersonIds) {
      await sql`
        insert into journal_entry_persons (entry_id, person_id)
        values (${entryId}, ${personId})
        on conflict do nothing
      `
    }
  }

  await sql`
    insert into audit_logs (family_id, user_id, action, entity_type, entity_id)
    values (${familyId}, ${user.id}, 'update_journal_entry', 'journal_entry', ${entryId})
  `

  const [hydrated] = await hydrateJournalEntries(sql, familyId, [updated], authCtx)
  return json({ entry: hydrated })
})

export const onRequestDelete = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const { id: familyId, entryId } = context.params
  const sql = getDb(context)

  const { userRole } = await loadFamilyForJournal(sql, familyId, {
    user,
    viewPassword: null,
    hasShareToken: false,
  })
  const existing = await loadEntry(sql, familyId, entryId)
  if (!canEditEntry(existing, { user, userRole })) {
    throw new HttpError('Bạn không có quyền xóa bài nhật ký này.', 403)
  }

  // Clean up R2 photos if bucket is available
  const photos = await sql`select storage_key from journal_entry_photos where entry_id = ${entryId}`
  if (context.env.PHOTOS && photos.length > 0) {
    await Promise.all(photos.map((p) => context.env.PHOTOS.delete(p.storage_key).catch(() => {})))
  }

  await sql`delete from journal_entries where id = ${entryId} and family_id = ${familyId}`
  await sql`
    insert into audit_logs (family_id, user_id, action, entity_type, entity_id)
    values (${familyId}, ${user.id}, 'delete_journal_entry', 'journal_entry', ${entryId})
  `

  return json({ ok: true })
})

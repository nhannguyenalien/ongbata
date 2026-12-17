import { getDb } from '../../../../lib/db.js'
import { PersonalJournalPatchSchema } from '../../../../lib/validation.js'
import { withErrorHandling, json, readJson, requireUser, HttpError } from '../../../../lib/http.js'
import { assertUuid, formatIsoDate, hydratePersonalEntries } from '../../../../lib/journal.js'

async function loadPersonalEntry(sql, userId, entryId) {
  assertUuid(entryId, 'Mã bài viết')
  const rows = await sql`
    select
      id, author_user_id, title, content, entry_date, lunar_date_text,
      category, mood, location, visibility, pinned, created_at, updated_at
    from journal_entries
    where id = ${entryId} and family_id is null and author_user_id = ${userId}
  `
  if (rows.length === 0) throw new HttpError('Không tìm thấy bài nhật ký.', 404)
  return rows[0]
}

export const onRequestGet = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const sql = getDb(context)
  const existing = await loadPersonalEntry(sql, user.id, context.params.entryId)
  const [entry] = await hydratePersonalEntries(sql, [existing])
  return json({ entry })
})

export const onRequestPatch = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const sql = getDb(context)
  const entryId = context.params.entryId
  const existing = await loadPersonalEntry(sql, user.id, entryId)
  const body = PersonalJournalPatchSchema.parse(await readJson(context.request))

  const nextTitle = body.title !== undefined ? body.title : existing.title
  const nextContent = body.content !== undefined ? body.content : existing.content
  const nextEntryDate = body.entryDate !== undefined ? body.entryDate : formatIsoDate(existing.entry_date)
  const nextLunar = body.lunarDateText !== undefined ? (body.lunarDateText || null) : existing.lunar_date_text
  const nextCategory = body.category !== undefined ? body.category : existing.category
  const nextMood = body.mood !== undefined ? (body.mood || null) : existing.mood
  const nextLocation = body.location !== undefined ? (body.location || null) : existing.location
  const nextPinned = body.pinned !== undefined ? body.pinned : existing.pinned

  const updated = await sql`
    update journal_entries
    set
      title = ${nextTitle},
      content = ${nextContent},
      entry_date = ${nextEntryDate},
      lunar_date_text = ${nextLunar},
      category = ${nextCategory},
      mood = ${nextMood},
      location = ${nextLocation},
      pinned = ${nextPinned},
      updated_at = now()
    where id = ${entryId} and family_id is null and author_user_id = ${user.id}
    returning
      id, author_user_id, title, content, entry_date, lunar_date_text,
      category, mood, location, visibility, pinned, created_at, updated_at
  `

  const [entry] = await hydratePersonalEntries(sql, updated)
  return json({ entry })
})

export const onRequestDelete = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const sql = getDb(context)
  const entryId = context.params.entryId
  await loadPersonalEntry(sql, user.id, entryId)

  const photos = await sql`select storage_key from journal_entry_photos where entry_id = ${entryId}`
  if (context.env.PHOTOS && photos.length > 0) {
    await Promise.all(photos.map((p) => context.env.PHOTOS.delete(p.storage_key).catch(() => {})))
  }

  await sql`delete from journal_entries where id = ${entryId} and family_id is null and author_user_id = ${user.id}`
  return json({ ok: true })
})

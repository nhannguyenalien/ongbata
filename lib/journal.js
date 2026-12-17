import { authorizeFamilyRead } from './access.js'
import { getFamilyRole, HttpError } from './http.js'

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function assertUuid(value, label = 'ID') {
  if (!value || !UUID_RE.test(value)) {
    throw new HttpError(`${label} không hợp lệ.`, 400)
  }
}

export function formatPersonName(row) {
  return `${row.last_name || ''} ${row.first_name || ''}`.trim() || 'Chưa có tên'
}

export function formatIsoDate(value) {
  if (!value) return null
  if (typeof value === 'string') return value.slice(0, 10)
  if (value instanceof Date) {
    const y = value.getFullYear()
    const m = String(value.getMonth() + 1).padStart(2, '0')
    const d = String(value.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  return String(value).slice(0, 10)
}

export function localTodayIso(now = new Date()) {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function canViewEntry(entry, { user, userRole, hasShareToken }) {
  if (entry.visibility === 'public') return true
  if (entry.visibility === 'family') return Boolean(userRole || hasShareToken)
  if (entry.visibility === 'private') return Boolean(user && entry.author_user_id === user.id)
  return false
}

export function canEditEntry(entry, { user, userRole }) {
  if (!user) return false
  if (entry.author_user_id === user.id) return true
  if (entry.visibility === 'private') return false
  return userRole === 'owner' || userRole === 'moderator'
}

export async function loadFamilyForJournal(sql, familyId, { user, viewPassword, hasShareToken }) {
  assertUuid(familyId, 'Mã gia phả')
  const rows = await sql`
    select id, name, visibility, view_password_hash
    from families
    where id = ${familyId}
  `
  const family = rows[0]
  if (!family) throw new HttpError('Không tìm thấy gia phả.', 404)

  const userRole = user ? await getFamilyRole(sql, familyId, user.id) : null
  if (!hasShareToken) {
    await authorizeFamilyRead(sql, family, user, viewPassword)
  }

  return { family, userRole }
}

export function buildPhotoUrl(familyId, entryId, photoId, { viewPassword, shareToken } = {}) {
  const base = `/api/families/${familyId}/journal/${entryId}/photos/${photoId}`
  const qs = new URLSearchParams()
  if (viewPassword) qs.set('vp', viewPassword)
  if (shareToken) qs.set('t', shareToken)
  const suffix = qs.toString()
  return suffix ? `${base}?${suffix}` : base
}

export async function hydrateJournalEntries(sql, familyId, rawEntries, authCtx, accessQs = {}) {
  if (rawEntries.length === 0) return []
  const entryIds = rawEntries.map((e) => e.id)

  const [taggedRows, photoRows] = await Promise.all([
    sql`
      select jep.entry_id, p.id, p.first_name, p.last_name, p.gender, p.photo_url, p.is_alive
      from journal_entry_persons jep
      join persons p on p.id = jep.person_id
      where jep.entry_id = any(${entryIds}::uuid[])
      order by p.first_name asc, p.last_name asc
    `,
    sql`
      select id, entry_id, caption, sort_order, created_at
      from journal_entry_photos
      where entry_id = any(${entryIds}::uuid[])
      order by sort_order asc, created_at asc
    `,
  ])

  const personsByEntry = new Map()
  for (const row of taggedRows) {
    if (!personsByEntry.has(row.entry_id)) personsByEntry.set(row.entry_id, [])
    personsByEntry.get(row.entry_id).push({
      id: row.id,
      name: formatPersonName(row),
      gender: row.gender,
      isAlive: row.is_alive,
      photoUrl: row.photo_url,
    })
  }

  const photosByEntry = new Map()
  for (const row of photoRows) {
    if (!photosByEntry.has(row.entry_id)) photosByEntry.set(row.entry_id, [])
    photosByEntry.get(row.entry_id).push({
      id: row.id,
      url: buildPhotoUrl(familyId, row.entry_id, row.id, accessQs),
      caption: row.caption || '',
      sortOrder: row.sort_order,
    })
  }

  return rawEntries.map((row) => ({
    id: row.id,
    familyId: row.family_id,
    authorUserId: row.author_user_id,
    authorName: row.author_name || 'Thành viên',
    title: row.title,
    content: row.content,
    entryDate: formatIsoDate(row.entry_date),
    lunarDateText: row.lunar_date_text || '',
    category: row.category,
    location: row.location || '',
    visibility: row.visibility,
    pinned: Boolean(row.pinned),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    persons: personsByEntry.get(row.id) || [],
    photos: photosByEntry.get(row.id) || [],
    canEdit: canEditEntry(row, authCtx),
  }))
}

export async function validateFamilyPersonIds(sql, familyId, personIds) {
  const uniqueIds = [...new Set(personIds || [])]
  if (uniqueIds.length === 0) return []
  const rows = await sql`
    select id from persons
    where family_id = ${familyId} and id = any(${uniqueIds}::uuid[])
  `
  if (rows.length !== uniqueIds.length) {
    throw new HttpError('Có thành viên được gắn thẻ không thuộc gia phả này.', 400)
  }
  return uniqueIds
}

export function buildPersonalPhotoUrl(entryId, photoId) {
  return `/api/journal/${entryId}/photos/${photoId}`
}

export async function hydratePersonalEntries(sql, rawEntries) {
  if (rawEntries.length === 0) return []
  const entryIds = rawEntries.map((e) => e.id)

  const photoRows = await sql`
    select id, entry_id, caption, sort_order, created_at
    from journal_entry_photos
    where entry_id = any(${entryIds}::uuid[])
    order by sort_order asc, created_at asc
  `

  const photosByEntry = new Map()
  for (const row of photoRows) {
    if (!photosByEntry.has(row.entry_id)) photosByEntry.set(row.entry_id, [])
    photosByEntry.get(row.entry_id).push({
      id: row.id,
      url: buildPersonalPhotoUrl(row.entry_id, row.id),
      caption: row.caption || '',
      sortOrder: row.sort_order,
    })
  }

  return rawEntries.map((row) => ({
    id: row.id,
    authorUserId: row.author_user_id,
    title: row.title,
    content: row.content,
    entryDate: formatIsoDate(row.entry_date),
    lunarDateText: row.lunar_date_text || '',
    category: row.category,
    mood: row.mood || null,
    location: row.location || '',
    visibility: 'private',
    pinned: Boolean(row.pinned),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    photos: photosByEntry.get(row.id) || [],
  }))
}

export function computeJournalStats(entries, now = new Date()) {
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const monthPrefix = todayIso.slice(0, 7)

  const uniqueDates = new Set()
  const moodCounts = {}
  let entriesThisMonth = 0

  for (const e of entries) {
    if (e.entryDate) {
      uniqueDates.add(e.entryDate)
      if (e.entryDate.startsWith(monthPrefix)) entriesThisMonth += 1
    }
    if (e.mood) {
      moodCounts[e.mood] = (moodCounts[e.mood] || 0) + 1
    }
  }

  // Consecutive-day writing streak ending today or yesterday
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const toIso = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

  if (!uniqueDates.has(toIso(cursor))) {
    cursor.setDate(cursor.getDate() - 1)
  }

  let currentStreak = 0
  while (uniqueDates.has(toIso(cursor))) {
    currentStreak += 1
    cursor.setDate(cursor.getDate() - 1)
  }

  return {
    totalEntries: entries.length,
    entriesThisMonth,
    currentStreak,
    moodCounts,
  }
}

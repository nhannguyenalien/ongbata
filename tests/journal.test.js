import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  JournalEntryCreateSchema,
  JournalEntryPatchSchema,
  PersonalJournalCreateSchema,
  PersonalJournalPatchSchema,
} from '../lib/validation.js'
import { canViewEntry, canEditEntry, computeJournalStats, formatIsoDate } from '../lib/journal.js'
import { assembleFamilyChartData } from '../lib/tree.js'
import { solarToLunar, lunarToSolar, nextSolarDateForLunar } from '../src/lib/lunar.js'
import { getUpcomingAnniversaries, toggleLunarSuffix, isLunarText } from '../src/lib/anniversaries.js'
import { createFsPhotoStore } from '../lib/storage-node.js'

import * as familyJournalRoute from '../functions/api/families/[id]/journal/index.js'
import * as familyEntryRoute from '../functions/api/families/[id]/journal/[entryId]/index.js'
import * as familyPhotosRoute from '../functions/api/families/[id]/journal/[entryId]/photos/index.js'
import * as familyPhotoItemRoute from '../functions/api/families/[id]/journal/[entryId]/photos/[photoId].js'

import * as personalJournalRoute from '../functions/api/journal/index.js'
import * as personalEntryRoute from '../functions/api/journal/[entryId]/index.js'
import * as personalPhotosRoute from '../functions/api/journal/[entryId]/photos/index.js'
import * as personalPhotoItemRoute from '../functions/api/journal/[entryId]/photos/[photoId].js'

const FAMILY_ID = '11111111-1111-4111-8111-111111111111'
const USER_A = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'a@example.com', displayName: 'Nguyễn Văn A' }
const USER_B = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'b@example.com', displayName: 'Trần Thị B' }
const PERSON_1 = '22222222-2222-4222-8222-222222222222'
const PERSON_2 = '33333333-3333-4333-8333-333333333333'
const OTHER_PERSON = '44444444-4444-4444-8444-444444444444'

// Lightweight in-memory SQL tag stub tailored to the journal queries
function createMockDb() {
  const state = {
    users: [
      { id: USER_A.id, display_name: USER_A.displayName },
      { id: USER_B.id, display_name: USER_B.displayName },
    ],
    families: [
      { id: FAMILY_ID, name: 'Họ Nguyễn', visibility: 'private', view_password_hash: null, created_at: new Date().toISOString() },
    ],
    family_members: [
      { family_id: FAMILY_ID, user_id: USER_A.id, role: 'owner' },
      { family_id: FAMILY_ID, user_id: USER_B.id, role: 'moderator' },
    ],
    persons: [
      { id: PERSON_1, family_id: FAMILY_ID, first_name: 'Nội', last_name: 'Ông', gender: 'M', birth_date: '1935-01-01', death_date: '2010-05-05', is_alive: false, photo_url: null },
      { id: PERSON_2, family_id: FAMILY_ID, first_name: 'Ngoại', last_name: 'Bà', gender: 'F', birth_date: '1940-03-08', death_date: null, is_alive: true, photo_url: null },
    ],
    journal_entries: [],
    journal_entry_persons: [],
    journal_entry_photos: [],
    audit_logs: [],
  }

  const sql = async (strings, ...values) => {
    const q = strings.join('?').replace(/\s+/g, ' ').trim().toLowerCase()

    // Family lookup
    if (q.startsWith('select id, name, visibility, view_password_hash from families')) {
      return state.families.filter((f) => f.id === values[0])
    }
    if (q.startsWith('select f.id, f.name from families f join family_members fm')) {
      const fids = new Set(state.family_members.filter((m) => m.user_id === values[0]).map((m) => m.family_id))
      return state.families.filter((f) => fids.has(f.id))
    }
    if (q.startsWith('select role from family_members')) {
      return state.family_members.filter((m) => m.family_id === values[0] && m.user_id === values[1])
    }
    if (q.startsWith('select display_name from users')) {
      return state.users.filter((u) => u.id === values[0])
    }
    if (q.startsWith('select id from persons where family_id = ? and id = any')) {
      const set = new Set(values[1])
      return state.persons.filter((p) => p.family_id === values[0] && set.has(p.id)).map((p) => ({ id: p.id }))
    }
    if (q.startsWith('select id, first_name, last_name, gender, birth_date')) {
      return state.persons.filter((p) => p.family_id === values[0])
    }

    // List family journal entries
    if (q.includes('from journal_entries je') && q.includes('where je.family_id = ?') && !q.includes('je.id = ?')) {
      return state.journal_entries
        .filter((e) => e.family_id === values[0])
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.entry_date.localeCompare(a.entry_date))
        .map((e) => ({ ...e, author_name: state.users.find((u) => u.id === e.author_user_id)?.display_name }))
    }
    // Single family journal entry
    if (q.includes('from journal_entries je') && q.includes('where je.id = ? and je.family_id = ?')) {
      return state.journal_entries
        .filter((e) => e.id === values[0] && e.family_id === values[1])
        .map((e) => ({ ...e, author_name: state.users.find((u) => u.id === e.author_user_id)?.display_name }))
    }
    // Single family journal entry (auth check for photo upload)
    if (q.startsWith('select id, author_user_id, visibility from journal_entries where id = ? and family_id = ?')) {
      return state.journal_entries.filter((e) => e.id === values[0] && e.family_id === values[1])
    }

    // List personal journal entries
    if (q.includes('from journal_entries where family_id is null and author_user_id = ?') && !q.includes('where id = ?')) {
      return state.journal_entries
        .filter((e) => e.family_id === null && e.author_user_id === values[0])
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.entry_date.localeCompare(a.entry_date))
    }
    // Single personal journal entry
    if (q.includes('from journal_entries where id = ? and family_id is null and author_user_id = ?')) {
      return state.journal_entries.filter(
        (e) => e.id === values[0] && e.family_id === null && e.author_user_id === values[1]
      )
    }

    // Insert family journal entry
    if (q.startsWith('insert into journal_entries ( family_id, author_user_id, title, content, entry_date, lunar_date_text, category, location')) {
      const row = {
        id: crypto.randomUUID(),
        family_id: values[0],
        author_user_id: values[1],
        title: values[2],
        content: values[3],
        entry_date: values[4],
        lunar_date_text: values[5],
        category: values[6],
        mood: null,
        location: values[7],
        visibility: values[8],
        pinned: values[9],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
      state.journal_entries.push(row)
      return [row]
    }

    // Insert personal journal entry
    if (q.startsWith('insert into journal_entries ( family_id, author_user_id, title, content, entry_date, lunar_date_text, category, mood')) {
      const row = {
        id: crypto.randomUUID(),
        family_id: null,
        author_user_id: values[0],
        title: values[1],
        content: values[2],
        entry_date: values[3],
        lunar_date_text: values[4],
        category: values[5],
        mood: values[6],
        location: values[7],
        visibility: 'private',
        pinned: values[8],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
      state.journal_entries.push(row)
      return [row]
    }

    // Update family journal entry
    if (q.startsWith('update journal_entries set title = ?') && q.includes('where id = ? and family_id = ?')) {
      const entry = state.journal_entries.find((e) => e.id === values[8] && e.family_id === values[9])
      if (!entry) return []
      Object.assign(entry, {
        title: values[0],
        content: values[1],
        entry_date: values[2],
        lunar_date_text: values[3],
        category: values[4],
        location: values[5],
        visibility: values[6],
        pinned: values[7],
        updated_at: new Date().toISOString(),
      })
      return [entry]
    }

    // Update personal journal entry
    if (q.startsWith('update journal_entries set title = ?') && q.includes('family_id is null')) {
      const entry = state.journal_entries.find(
        (e) => e.id === values[8] && e.family_id === null && e.author_user_id === values[9]
      )
      if (!entry) return []
      Object.assign(entry, {
        title: values[0],
        content: values[1],
        entry_date: values[2],
        lunar_date_text: values[3],
        category: values[4],
        mood: values[5],
        location: values[6],
        pinned: values[7],
        updated_at: new Date().toISOString(),
      })
      return [entry]
    }

    // Delete journal entry
    if (q.startsWith('delete from journal_entries where id = ? and family_id = ?')) {
      state.journal_entries = state.journal_entries.filter((e) => !(e.id === values[0] && e.family_id === values[1]))
      state.journal_entry_persons = state.journal_entry_persons.filter((r) => r.entry_id !== values[0])
      state.journal_entry_photos = state.journal_entry_photos.filter((r) => r.entry_id !== values[0])
      return []
    }
    if (q.startsWith('delete from journal_entries where id = ? and family_id is null')) {
      state.journal_entries = state.journal_entries.filter(
        (e) => !(e.id === values[0] && e.family_id === null && e.author_user_id === values[1])
      )
      state.journal_entry_photos = state.journal_entry_photos.filter((r) => r.entry_id !== values[0])
      return []
    }

    // Tagged persons
    if (q.startsWith('insert into journal_entry_persons')) {
      if (!state.journal_entry_persons.some((r) => r.entry_id === values[0] && r.person_id === values[1])) {
        state.journal_entry_persons.push({ entry_id: values[0], person_id: values[1] })
      }
      return []
    }
    if (q.startsWith('delete from journal_entry_persons')) {
      state.journal_entry_persons = state.journal_entry_persons.filter((r) => r.entry_id !== values[0])
      return []
    }
    if (q.startsWith('select jep.entry_id, p.id, p.first_name')) {
      const set = new Set(values[0])
      return state.journal_entry_persons
        .filter((r) => set.has(r.entry_id))
        .map((r) => {
          const p = state.persons.find((x) => x.id === r.person_id)
          return { entry_id: r.entry_id, ...p }
        })
    }

    // Photos
    if (q.startsWith('select id, entry_id, caption, sort_order, created_at from journal_entry_photos')) {
      const set = new Set(values[0])
      return state.journal_entry_photos.filter((p) => set.has(p.entry_id))
    }
    if (q.startsWith('select count(*)::int as cnt from journal_entry_photos')) {
      return [{ cnt: state.journal_entry_photos.filter((p) => p.entry_id === values[0]).length }]
    }
    if (q.startsWith('select storage_key from journal_entry_photos where entry_id = ?')) {
      return state.journal_entry_photos.filter((p) => p.entry_id === values[0]).map((p) => ({ storage_key: p.storage_key }))
    }
    if (q.startsWith('insert into journal_entry_photos')) {
      state.journal_entry_photos.push({
        id: values[0],
        entry_id: values[1],
        storage_key: values[2],
        caption: values[3],
        sort_order: values[4],
        created_at: new Date().toISOString(),
      })
      return []
    }
    if (q.startsWith('select p.storage_key, je.author_user_id, je.visibility from journal_entry_photos')) {
      const photo = state.journal_entry_photos.find((p) => p.id === values[0] && p.entry_id === values[1])
      if (!photo) return []
      const entry = state.journal_entries.find((e) => e.id === values[1] && e.family_id === values[2])
      if (!entry) return []
      return [{ storage_key: photo.storage_key, author_user_id: entry.author_user_id, visibility: entry.visibility }]
    }
    if (q.startsWith('select p.storage_key from journal_entry_photos p join journal_entries je')) {
      const photo = state.journal_entry_photos.find((p) => p.id === values[0] && p.entry_id === values[1])
      if (!photo) return []
      const entry = state.journal_entries.find(
        (e) => e.id === values[1] && e.family_id === null && e.author_user_id === values[2]
      )
      if (!entry) return []
      return [{ storage_key: photo.storage_key }]
    }
    if (q.startsWith('delete from journal_entry_photos where id = ? and entry_id = ?')) {
      state.journal_entry_photos = state.journal_entry_photos.filter(
        (p) => !(p.id === values[0] && p.entry_id === values[1])
      )
      return []
    }

    // Audit logs
    if (q.startsWith('insert into audit_logs')) {
      state.audit_logs.push(values)
      return []
    }

    throw new Error(`Unhandled SQL in mock: ${q}`)
  }

  return { sql, state }
}

function makeCtx({ url = 'http://localhost/api', method = 'GET', body, headers = {}, params = {}, user = null, sql, photos }) {
  const init = { method, headers: { ...headers } }
  if (body !== undefined) {
    if (body instanceof Uint8Array || Buffer.isBuffer(body)) {
      init.body = body
    } else {
      init.body = JSON.stringify(body)
      init.headers['Content-Type'] = 'application/json'
    }
  }
  return {
    request: new Request(url, init),
    params,
    data: { user, sql },
    env: { SESSION_SECRET: 'test-secret', PHOTOS: photos },
  }
}

test('Validation schemas enforce rules and defaults for family and personal journals', () => {
  const fam = JournalEntryCreateSchema.parse({ title: '  Giỗ cụ nội  ', content: 'Cả nhà sum họp' })
  assert.equal(fam.title, 'Giỗ cụ nội')
  assert.equal(fam.category, 'memory')
  assert.equal(fam.visibility, 'family')
  assert.deepEqual(fam.personIds, [])

  assert.throws(() => JournalEntryCreateSchema.parse({ title: '', content: 'ok' }))
  assert.throws(() => JournalEntryPatchSchema.parse({ category: 'invalid_cat' }))

  const personal = PersonalJournalCreateSchema.parse({
    title: 'Ngày bình yên',
    content: 'Biết ơn mọi thứ hôm nay',
    mood: 'grateful',
    category: 'gratitude',
  })
  assert.equal(personal.mood, 'grateful')
  assert.equal(personal.category, 'gratitude')
  assert.throws(() => PersonalJournalPatchSchema.parse({ mood: 'angry_not_in_enum' }))
})

test('Visibility & edit permission helpers protect private entries', () => {
  const privateByA = { visibility: 'private', author_user_id: USER_A.id }
  const familyByA = { visibility: 'family', author_user_id: USER_A.id }
  const publicByA = { visibility: 'public', author_user_id: USER_A.id }

  assert.equal(canViewEntry(privateByA, { user: USER_A, userRole: 'owner', hasShareToken: false }), true)
  assert.equal(canViewEntry(privateByA, { user: USER_B, userRole: 'moderator', hasShareToken: true }), false)
  assert.equal(canEditEntry(privateByA, { user: USER_B, userRole: 'owner' }), false)

  assert.equal(canViewEntry(familyByA, { user: null, userRole: null, hasShareToken: false }), false)
  assert.equal(canViewEntry(familyByA, { user: null, userRole: null, hasShareToken: true }), true)
  assert.equal(canEditEntry(familyByA, { user: USER_B, userRole: 'moderator' }), true)

  assert.equal(canViewEntry(publicByA, { user: null, userRole: null, hasShareToken: false }), true)
})

test('computeJournalStats calculates streak, monthly count, and mood totals', () => {
  const now = new Date(2026, 11, 17) // 2026-12-17
  const stats = computeJournalStats(
    [
      { entryDate: '2026-12-17', mood: 'happy' },
      { entryDate: '2026-12-16', mood: 'grateful' },
      { entryDate: '2026-12-15', mood: 'happy' },
      { entryDate: '2026-12-10', mood: 'calm' },
      { entryDate: '2025-12-17', mood: 'nostalgic' },
    ],
    now
  )
  assert.equal(stats.totalEntries, 5)
  assert.equal(stats.entriesThisMonth, 4)
  assert.equal(stats.currentStreak, 3)
  assert.equal(stats.moodCounts.happy, 2)
  assert.equal(stats.moodCounts.grateful, 1)
})

test('Date formatting never shifts back 1 day in UTC+7 timezone (9/1 stays 09/01)', () => {
  const jan9Local = new Date(1990, 0, 9) // local midnight 1990-01-09
  assert.equal(formatIsoDate(jan9Local), '1990-01-09')
  assert.equal(formatIsoDate('1990-01-09'), '1990-01-09')

  const chart = assembleFamilyChartData(
    [
      {
        id: PERSON_1,
        first_name: 'An',
        last_name: 'Nguyễn',
        gender: 'M',
        birth_date: jan9Local,
        birth_date_text: null,
        death_date: null,
        death_date_text: null,
        is_alive: true,
        father_id: null,
        mother_id: null,
      },
    ],
    []
  )
  assert.equal(chart[0].data.birthday, '1990-01-09')
})

test('Vietnamese Lunar calendar conversion and lunar death anniversaries', () => {
  // Known Vietnamese Lunar New Year (Mùng 1 Tết) dates in UTC+7:
  // 2026: 17/02/2026; 2027: 06/02/2027
  assert.deepEqual(lunarToSolar(1, 1, 2026), { day: 17, month: 2, year: 2026 })
  assert.deepEqual(lunarToSolar(1, 1, 2027), { day: 6, month: 2, year: 2027 })
  assert.deepEqual(solarToLunar(17, 2, 2026), { day: 1, month: 1, year: 2026, leap: false })

  // Rằm tháng 7 ÂL 2026 = 27/08/2026
  const ramThang7 = lunarToSolar(15, 7, 2026)
  assert.deepEqual(ramThang7, { day: 27, month: 8, year: 2026 })

  const next = nextSolarDateForLunar(15, 7, new Date(2026, 7, 1)) // 2026-08-01
  assert.equal(next.solarYear, 2026)
  assert.equal(next.solarMonth, 8)
  assert.equal(next.solarDay, 27)

  // toggleLunarSuffix round-trip
  assert.equal(toggleLunarSuffix('15/07/1992', true), '15/07/1992 ÂL')
  assert.equal(isLunarText('15/07/1992 ÂL'), true)
  assert.equal(toggleLunarSuffix('15/07/1992 ÂL', false), '15/07/1992')
  assert.equal(isLunarText('15/07/1992'), false)

  // getUpcomingAnniversaries converts lunar death date accurately to solar
  const items = getUpcomingAnniversaries(
    [
      { id: PERSON_1, data: { 'last name': 'Ông', 'first name': 'Nội', death: '15/07/1990 ÂL' } },
      { id: PERSON_2, data: { 'last name': 'Bà', 'first name': 'Ngoại', death: '20/08/1995' } },
    ],
    new Date(2026, 7, 1) // 2026-08-01
  )
  assert.equal(items.length, 2)
  // Solar 20/08 comes 7 days before Lunar 15/07 (27/08)
  assert.equal(items[0].id, PERSON_2)
  assert.equal(items[0].diffDays, 19)
  assert.equal(items[1].id, PERSON_1)
  assert.equal(items[1].isLunarHint, true)
  assert.equal(items[1].nextDate.getMonth() + 1, 8)
  assert.equal(items[1].nextDate.getDate(), 27)
  assert.equal(items[1].diffDays, 26)
})

test('Family journal full CRUD, person tagging, privacy, On This Day, and R2 photo lifecycle', async () => {
  const photoDir = mkdtempSync(join(tmpdir(), 'ongbata-fam-journal-'))
  try {
    const photos = createFsPhotoStore(photoDir)
    const { sql } = createMockDb()

    const now = new Date()
    const mm = String(now.getMonth() + 1).padStart(2, '0')
    const dd = String(now.getDate()).padStart(2, '0')
    const pastSameDay = `${now.getFullYear() - 2}-${mm}-${dd}`

    // 1. Create a family memoir tagged with PERSON_1 on same month/day 2 years ago
    const createRes = await familyJournalRoute.onRequestPost(
      makeCtx({
        method: 'POST',
        url: `http://localhost/api/families/${FAMILY_ID}/journal`,
        params: { id: FAMILY_ID },
        user: USER_A,
        sql,
        photos,
        body: {
          title: 'Hồi ký về Ông Nội',
          content: 'Ông luôn dặn con cháu giữ hòa khí.',
          entryDate: pastSameDay,
          lunarDateText: '15/7 Âm lịch',
          category: 'memoir',
          location: 'Nam Định',
          visibility: 'family',
          pinned: true,
          personIds: [PERSON_1],
        },
      })
    )
    assert.equal(createRes.status, 201)
    const { entry } = await createRes.json()
    assert.equal(entry.persons.length, 1)
    assert.equal(entry.persons[0].id, PERSON_1)

    // 2. Reject invalid personId not belonging to family
    const badTagRes = await familyJournalRoute.onRequestPost(
      makeCtx({
        method: 'POST',
        url: `http://localhost/api/families/${FAMILY_ID}/journal`,
        params: { id: FAMILY_ID },
        user: USER_A,
        sql,
        photos,
        body: { title: 'Test', content: 'Test', personIds: [OTHER_PERSON] },
      })
    )
    assert.equal(badTagRes.status, 400)

    // 3. Create a private entry by USER_A
    const privRes = await familyJournalRoute.onRequestPost(
      makeCtx({
        method: 'POST',
        url: `http://localhost/api/families/${FAMILY_ID}/journal`,
        params: { id: FAMILY_ID },
        user: USER_A,
        sql,
        photos,
        body: { title: 'Ghi chú riêng của A', content: 'Bí mật', visibility: 'private' },
      })
    )
    assert.equal(privRes.status, 201)

    // 4. USER_B lists family journal: sees family entry + On This Day, does NOT see A's private entry
    const listBRes = await familyJournalRoute.onRequestGet(
      makeCtx({
        url: `http://localhost/api/families/${FAMILY_ID}/journal`,
        params: { id: FAMILY_ID },
        user: USER_B,
        sql,
        photos,
      })
    )
    assert.equal(listBRes.status, 200)
    const listB = await listBRes.json()
    assert.equal(listB.entries.length, 1)
    assert.equal(listB.onThisDay.length, 1)
    assert.equal(listB.onThisDay[0].id, entry.id)

    // 5. Filter by personId
    const filterRes = await familyJournalRoute.onRequestGet(
      makeCtx({
        url: `http://localhost/api/families/${FAMILY_ID}/journal?personId=${PERSON_2}`,
        params: { id: FAMILY_ID },
        user: USER_A,
        sql,
        photos,
      })
    )
    assert.equal((await filterRes.json()).entries.length, 0)

    // 6. Moderator USER_B cannot flip USER_A's family entry to 'private'
    const badPatchRes = await familyEntryRoute.onRequestPatch(
      makeCtx({
        method: 'PATCH',
        url: `http://localhost/api/families/${FAMILY_ID}/journal/${entry.id}`,
        params: { id: FAMILY_ID, entryId: entry.id },
        user: USER_B,
        sql,
        photos,
        body: { visibility: 'private' },
      })
    )
    assert.equal(badPatchRes.status, 403)

    // 7. Upload photo, stream it back, reject bad MIME, then delete entry (cleaning up photo)
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
    const uploadRes = await familyPhotosRoute.onRequestPost(
      makeCtx({
        method: 'POST',
        url: `http://localhost/api/families/${FAMILY_ID}/journal/${entry.id}/photos`,
        params: { id: FAMILY_ID, entryId: entry.id },
        user: USER_A,
        sql,
        photos,
        headers: { 'Content-Type': 'image/png' },
        body: pngBytes,
      })
    )
    assert.equal(uploadRes.status, 201)
    const { photo } = await uploadRes.json()

    const badMimeRes = await familyPhotosRoute.onRequestPost(
      makeCtx({
        method: 'POST',
        url: `http://localhost/api/families/${FAMILY_ID}/journal/${entry.id}/photos`,
        params: { id: FAMILY_ID, entryId: entry.id },
        user: USER_A,
        sql,
        photos,
        headers: { 'Content-Type': 'application/pdf' },
        body: pngBytes,
      })
    )
    assert.equal(badMimeRes.status, 415)

    const getPhotoRes = await familyPhotoItemRoute.onRequestGet(
      makeCtx({
        url: `http://localhost/api/families/${FAMILY_ID}/journal/${entry.id}/photos/${photo.id}`,
        params: { id: FAMILY_ID, entryId: entry.id, photoId: photo.id },
        user: USER_B,
        sql,
        photos,
      })
    )
    assert.equal(getPhotoRes.status, 200)
    assert.equal(getPhotoRes.headers.get('Content-Type'), 'image/png')

    const delRes = await familyEntryRoute.onRequestDelete(
      makeCtx({
        method: 'DELETE',
        url: `http://localhost/api/families/${FAMILY_ID}/journal/${entry.id}`,
        params: { id: FAMILY_ID, entryId: entry.id },
        user: USER_A,
        sql,
        photos,
      })
    )
    assert.equal(delRes.status, 200)
  } finally {
    rmSync(photoDir, { recursive: true, force: true })
  }
})

test('Personal journal CRUD, mood/stats, photos, and strict cross-user isolation', async () => {
  const photoDir = mkdtempSync(join(tmpdir(), 'ongbata-personal-journal-'))
  try {
    const photos = createFsPhotoStore(photoDir)
    const { sql } = createMockDb()

    // 1. Unauthenticated blocked with 401
    const unauthRes = await personalJournalRoute.onRequestGet(
      makeCtx({ url: 'http://localhost/api/journal', user: null, sql, photos })
    )
    assert.equal(unauthRes.status, 401)

    // 2. USER_A creates a personal entry
    const today = new Date().toISOString().slice(0, 10)
    const createRes = await personalJournalRoute.onRequestPost(
      makeCtx({
        method: 'POST',
        url: 'http://localhost/api/journal',
        user: USER_A,
        sql,
        photos,
        body: {
          title: 'Biết ơn hôm nay',
          content: 'Sáng uống cà phê cùng gia đình rất vui.',
          entryDate: today,
          category: 'gratitude',
          mood: 'grateful',
          pinned: true,
        },
      })
    )
    assert.equal(createRes.status, 201)
    const { entry } = await createRes.json()
    assert.equal(entry.mood, 'grateful')
    assert.equal(entry.visibility, 'private')

    // 3. Upload a personal photo
    const jpgBytes = new Uint8Array([255, 216, 255, 224, 0, 16])
    const uploadRes = await personalPhotosRoute.onRequestPost(
      makeCtx({
        method: 'POST',
        url: `http://localhost/api/journal/${entry.id}/photos`,
        params: { entryId: entry.id },
        user: USER_A,
        sql,
        photos,
        headers: { 'Content-Type': 'image/jpeg' },
        body: jpgBytes,
      })
    )
    assert.equal(uploadRes.status, 201)
    const { photo } = await uploadRes.json()

    // 4. USER_A lists personal journal: sees stats, entry, photo, and family quick-links
    const listA = await (
      await personalJournalRoute.onRequestGet(
        makeCtx({ url: 'http://localhost/api/journal?mood=grateful', user: USER_A, sql, photos })
      )
    ).json()
    assert.equal(listA.entries.length, 1)
    assert.equal(listA.entries[0].photos.length, 1)
    assert.equal(listA.stats.totalEntries, 1)
    assert.equal(listA.stats.currentStreak, 1)
    assert.equal(listA.families.length, 1)

    // 5. Cross-user isolation: USER_B cannot see, read, edit, delete, or fetch photo of USER_A
    const listB = await (
      await personalJournalRoute.onRequestGet(makeCtx({ url: 'http://localhost/api/journal', user: USER_B, sql, photos }))
    ).json()
    assert.equal(listB.entries.length, 0)

    const getB = await personalEntryRoute.onRequestGet(
      makeCtx({ url: `http://localhost/api/journal/${entry.id}`, params: { entryId: entry.id }, user: USER_B, sql, photos })
    )
    assert.equal(getB.status, 404)

    const patchB = await personalEntryRoute.onRequestPatch(
      makeCtx({
        method: 'PATCH',
        url: `http://localhost/api/journal/${entry.id}`,
        params: { entryId: entry.id },
        user: USER_B,
        sql,
        photos,
        body: { title: 'Hacked' },
      })
    )
    assert.equal(patchB.status, 404)

    const photoB = await personalPhotoItemRoute.onRequestGet(
      makeCtx({
        url: `http://localhost/api/journal/${entry.id}/photos/${photo.id}`,
        params: { entryId: entry.id, photoId: photo.id },
        user: USER_B,
        sql,
        photos,
      })
    )
    assert.equal(photoB.status, 404)

    // 6. USER_A updates mood & deletes entry
    const patchA = await personalEntryRoute.onRequestPatch(
      makeCtx({
        method: 'PATCH',
        url: `http://localhost/api/journal/${entry.id}`,
        params: { entryId: entry.id },
        user: USER_A,
        sql,
        photos,
        body: { mood: 'happy', title: 'Cập nhật tiêu đề' },
      })
    )
    assert.equal(patchA.status, 200)
    assert.equal((await patchA.json()).entry.mood, 'happy')

    const delA = await personalEntryRoute.onRequestDelete(
      makeCtx({
        method: 'DELETE',
        url: `http://localhost/api/journal/${entry.id}`,
        params: { entryId: entry.id },
        user: USER_A,
        sql,
        photos,
      })
    )
    assert.equal(delA.status, 200)
  } finally {
    rmSync(photoDir, { recursive: true, force: true })
  }
})

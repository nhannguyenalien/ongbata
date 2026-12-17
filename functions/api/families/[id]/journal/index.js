import { getDb } from '../../../../../lib/db.js'
import { JournalEntryCreateSchema } from '../../../../../lib/validation.js'
import { withErrorHandling, json, readJson, requireUser, requireFamilyRole } from '../../../../../lib/http.js'
import {
  assertUuid,
  canViewEntry,
  formatIsoDate,
  formatPersonName,
  hydrateJournalEntries,
  loadFamilyForJournal,
  localTodayIso,
  validateFamilyPersonIds,
} from '../../../../../lib/journal.js'
import { verifyFamilyShareToken } from '../proposals.js'

export const onRequestGet = withErrorHandling(async (context) => {
  const familyId = context.params.id
  const sql = getDb(context)
  const searchParams = new URL(context.request.url).searchParams
  const viewPassword = searchParams.get('vp')
  const shareToken = searchParams.get('t')
  const filterPersonId = searchParams.get('personId') || ''
  const filterCategory = searchParams.get('category') || ''
  const filterYear = searchParams.get('year') || ''
  const filterQuery = (searchParams.get('q') || '').trim().toLowerCase()

  if (filterPersonId) assertUuid(filterPersonId, 'Mã thành viên')

  const hasShareToken = await verifyFamilyShareToken(shareToken, familyId, context.env.SESSION_SECRET)
  const user = context.data.user || null
  const { family, userRole } = await loadFamilyForJournal(sql, familyId, {
    user,
    viewPassword,
    hasShareToken,
  })

  const [rawEntries, personRows] = await Promise.all([
    sql`
      select
        je.id, je.family_id, je.author_user_id, je.title, je.content,
        je.entry_date, je.lunar_date_text, je.category, je.location,
        je.visibility, je.pinned, je.created_at, je.updated_at,
        u.display_name as author_name
      from journal_entries je
      left join users u on u.id = je.author_user_id
      where je.family_id = ${familyId}
      order by je.pinned desc, je.entry_date desc, je.created_at desc
    `,
    sql`
      select id, first_name, last_name, gender, birth_date, death_date, is_alive, photo_url
      from persons
      where family_id = ${familyId}
      order by first_name asc, last_name asc
    `,
  ])

  const authCtx = { user, userRole, hasShareToken }
  const visibleRaw = rawEntries.filter((entry) => canViewEntry(entry, authCtx))
  const hydratedAll = await hydrateJournalEntries(sql, familyId, visibleRaw, authCtx, {
    viewPassword,
    shareToken,
  })

  // Distinct years across visible entries
  const yearSet = new Set()
  for (const e of hydratedAll) {
    if (e.entryDate) yearSet.add(e.entryDate.slice(0, 4))
  }
  const years = [...yearSet].sort((a, b) => b.localeCompare(a))

  // "Ngày này năm xưa" (On This Day — same MM-DD, earlier year)
  const now = new Date()
  const todayMonthDay = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const currentYear = String(now.getFullYear())
  const onThisDay = hydratedAll.filter(
    (e) => e.entryDate && e.entryDate.slice(5, 10) === todayMonthDay && e.entryDate.slice(0, 4) < currentYear
  )

  // Apply optional filters
  const entries = hydratedAll.filter((e) => {
    if (filterPersonId && !e.persons.some((p) => p.id === filterPersonId)) return false
    if (filterCategory && e.category !== filterCategory) return false
    if (filterYear && (!e.entryDate || !e.entryDate.startsWith(filterYear))) return false
    if (filterQuery) {
      const haystack = `${e.title} ${e.content} ${e.location} ${e.lunarDateText} ${e.persons.map((p) => p.name).join(' ')}`.toLowerCase()
      if (!haystack.includes(filterQuery)) return false
    }
    return true
  })

  const persons = personRows.map((p) => ({
    id: p.id,
    name: formatPersonName(p),
    gender: p.gender,
    birthDate: formatIsoDate(p.birth_date),
    deathDate: formatIsoDate(p.death_date),
    isAlive: p.is_alive,
    photoUrl: p.photo_url,
  }))

  return json({
    family: { id: family.id, name: family.name, visibility: family.visibility },
    canWrite: Boolean(userRole),
    currentUserId: user?.id ?? null,
    persons,
    years,
    onThisDay,
    totalCount: hydratedAll.length,
    entries,
  })
})

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const familyId = context.params.id
  assertUuid(familyId, 'Mã gia phả')
  const sql = getDb(context)

  const userRole = await requireFamilyRole(sql, familyId, user.id)
  const body = JournalEntryCreateSchema.parse(await readJson(context.request))
  const validPersonIds = await validateFamilyPersonIds(sql, familyId, body.personIds)

  const entryDate = body.entryDate || localTodayIso()
  const lunarDateText = body.lunarDateText || null
  const location = body.location || null

  const inserted = await sql`
    insert into journal_entries (
      family_id, author_user_id, title, content, entry_date,
      lunar_date_text, category, location, visibility, pinned
    )
    values (
      ${familyId}, ${user.id}, ${body.title}, ${body.content}, ${entryDate},
      ${lunarDateText}, ${body.category}, ${location}, ${body.visibility}, ${body.pinned}
    )
    returning
      id, family_id, author_user_id, title, content, entry_date,
      lunar_date_text, category, location, visibility, pinned, created_at, updated_at
  `
  const entry = inserted[0]

  for (const personId of validPersonIds) {
    await sql`
      insert into journal_entry_persons (entry_id, person_id)
      values (${entry.id}, ${personId})
      on conflict do nothing
    `
  }

  await sql`
    insert into audit_logs (family_id, user_id, action, entity_type, entity_id, metadata)
    values (${familyId}, ${user.id}, 'create_journal_entry', 'journal_entry', ${entry.id}, ${JSON.stringify({ category: body.category, visibility: body.visibility })})
  `

  const authorRows = await sql`select display_name from users where id = ${user.id}`
  entry.author_name = authorRows[0]?.display_name || user.displayName || 'Thành viên'

  const [hydrated] = await hydrateJournalEntries(sql, familyId, [entry], { user, userRole, hasShareToken: false })
  return json({ entry: hydrated }, { status: 201 })
})

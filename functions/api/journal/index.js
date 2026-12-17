import { getDb } from '../../../lib/db.js'
import { PersonalJournalCreateSchema } from '../../../lib/validation.js'
import { withErrorHandling, json, readJson, requireUser } from '../../../lib/http.js'
import { computeJournalStats, hydratePersonalEntries, localTodayIso } from '../../../lib/journal.js'

export const onRequestGet = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const sql = getDb(context)
  const searchParams = new URL(context.request.url).searchParams
  const filterCategory = searchParams.get('category') || ''
  const filterMood = searchParams.get('mood') || ''
  const filterYear = searchParams.get('year') || ''
  const filterQuery = (searchParams.get('q') || '').trim().toLowerCase()

  const [rawEntries, familyRows] = await Promise.all([
    sql`
      select
        id, author_user_id, title, content, entry_date, lunar_date_text,
        category, mood, location, visibility, pinned, created_at, updated_at
      from journal_entries
      where family_id is null and author_user_id = ${user.id}
      order by pinned desc, entry_date desc, created_at desc
    `,
    sql`
      select f.id, f.name
      from families f
      join family_members fm on fm.family_id = f.id
      where fm.user_id = ${user.id}
      order by f.created_at desc
    `,
  ])

  const hydratedAll = await hydratePersonalEntries(sql, rawEntries)
  const stats = computeJournalStats(hydratedAll)

  const yearSet = new Set()
  for (const e of hydratedAll) {
    if (e.entryDate) yearSet.add(e.entryDate.slice(0, 4))
  }
  const years = [...yearSet].sort((a, b) => b.localeCompare(a))

  const now = new Date()
  const todayMonthDay = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const currentYear = String(now.getFullYear())
  const onThisDay = hydratedAll.filter(
    (e) => e.entryDate && e.entryDate.slice(5, 10) === todayMonthDay && e.entryDate.slice(0, 4) < currentYear
  )

  const entries = hydratedAll.filter((e) => {
    if (filterCategory && e.category !== filterCategory) return false
    if (filterMood && e.mood !== filterMood) return false
    if (filterYear && (!e.entryDate || !e.entryDate.startsWith(filterYear))) return false
    if (filterQuery) {
      const haystack = `${e.title} ${e.content} ${e.location} ${e.lunarDateText}`.toLowerCase()
      if (!haystack.includes(filterQuery)) return false
    }
    return true
  })

  return json({
    stats,
    years,
    onThisDay,
    families: familyRows.map((f) => ({ id: f.id, name: f.name })),
    totalCount: hydratedAll.length,
    entries,
  })
})

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const sql = getDb(context)
  const body = PersonalJournalCreateSchema.parse(await readJson(context.request))

  const entryDate = body.entryDate || localTodayIso()
  const lunarDateText = body.lunarDateText || null
  const location = body.location || null
  const mood = body.mood || null

  const inserted = await sql`
    insert into journal_entries (
      family_id, author_user_id, title, content, entry_date,
      lunar_date_text, category, mood, location, visibility, pinned
    )
    values (
      null, ${user.id}, ${body.title}, ${body.content}, ${entryDate},
      ${lunarDateText}, ${body.category}, ${mood}, ${location}, 'private', ${body.pinned}
    )
    returning
      id, author_user_id, title, content, entry_date, lunar_date_text,
      category, mood, location, visibility, pinned, created_at, updated_at
  `

  const [entry] = await hydratePersonalEntries(sql, inserted)
  return json({ entry }, { status: 201 })
})

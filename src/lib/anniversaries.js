import { nextSolarDateForLunar } from './lunar.js'

/**
 * Parse Vietnamese death date strings (YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD/MM,
 * with optional ÂL / Âm lịch marker) and compute upcoming death anniversaries sorted by soonest.
 * Lunar dates are accurately converted to the next Vietnamese Solar date (UTC+7).
 */

export function isLunarText(raw) {
  return /(?:âm\s*lịch|âm|âl|\bal\b)/i.test(String(raw || ''))
}

export function toggleLunarSuffix(raw, makeLunar) {
  const cleaned = String(raw || '')
    .replace(/\s*\(?\s*(?:ngày\s*)?(?:âm\s*lịch|âm|âl|\bal\b)\s*\)?\s*/gi, ' ')
    .trim()
  if (!cleaned) return ''
  return makeLunar ? `${cleaned} ÂL` : cleaned
}

export function parseMonthDay(raw) {
  if (!raw || typeof raw !== 'string') return null
  const text = raw.trim()
  const lunar = isLunarText(text)

  // ISO: YYYY-MM-DD
  let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) {
    const month = Number(m[2])
    const day = Number(m[3])
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { day, month, year: Number(m[1]), isLunarHint: lunar }
    }
  }

  // Vietnamese: DD/MM/YYYY or DD-MM-YYYY or DD/MM
  m = text.match(/(\d{1,2})\s*[\/\-]\s*(\d{1,2})(?:\s*[\/\-]\s*(\d{4}))?/)
  if (m) {
    const day = Number(m[1])
    const month = Number(m[2])
    const year = m[3] ? Number(m[3]) : null
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { day, month, year, isLunarHint: lunar }
    }
  }

  return null
}

export function getUpcomingAnniversaries(people, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const items = []

  for (const person of people) {
    const deathRaw = person.data?.death || person.deathDateText || person.deathDate || ''
    const parsed = parseMonthDay(String(deathRaw))
    if (!parsed) continue

    let nextDate
    if (parsed.isLunarHint) {
      const converted = nextSolarDateForLunar(parsed.day, parsed.month, today)
      if (!converted) continue
      nextDate = converted.date
    } else {
      nextDate = new Date(today.getFullYear(), parsed.month - 1, parsed.day)
      if (nextDate < today) {
        nextDate = new Date(today.getFullYear() + 1, parsed.month - 1, parsed.day)
      }
    }
    const diffDays = Math.round((nextDate.getTime() - today.getTime()) / 86400_000)

    const name = person.data
      ? [person.data['last name'], person.data['first name']].filter(Boolean).join(' ') || 'Chưa có tên'
      : person.name || 'Chưa có tên'

    items.push({
      id: person.id,
      name,
      day: parsed.day,
      month: parsed.month,
      year: parsed.year,
      isLunarHint: parsed.isLunarHint,
      rawText: String(deathRaw),
      nextDate,
      diffDays,
    })
  }

  items.sort((a, b) => a.diffDays - b.diffDays || a.name.localeCompare(b.name, 'vi'))
  return items
}

export function formatDaysUntil(diffDays) {
  if (diffDays === 0) return 'Hôm nay'
  if (diffDays === 1) return 'Ngày mai'
  return `Còn ${diffDays} ngày nữa`
}

export function formatShortDate(day, month) {
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`
}

export function formatSolarFull(date) {
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`
}

export function downloadAnniversaryIcs(item, familyName) {
  downloadAllAnniversariesIcs([item], familyName, `ngay-gio-${item.day}-${item.month}.ics`)
}

export function downloadAllAnniversariesIcs(items, familyName, filename = 'lich-ngay-gio-gia-pha.ics') {
  if (!items?.length) return
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gia Pha//Lich Ngay Gio//VI',
  ]

  for (const item of items) {
    const y = item.nextDate.getFullYear()
    const m = String(item.nextDate.getMonth() + 1).padStart(2, '0')
    const d = String(item.nextDate.getDate()).padStart(2, '0')
    const dtStart = `${y}${m}${d}`
    const nextDay = new Date(y, item.nextDate.getMonth(), item.nextDate.getDate() + 1)
    const dtEnd = `${nextDay.getFullYear()}${String(nextDay.getMonth() + 1).padStart(2, '0')}${String(nextDay.getDate()).padStart(2, '0')}`
    const summary = `Ngày giỗ ${item.name}${item.isLunarHint ? ` (${formatShortDate(item.day, item.month)} ÂL)` : ''}`
    const description = `Nhắc ngày giỗ ${item.name} (${item.rawText}) — ${familyName || 'Gia Phả'}`

    lines.push(
      'BEGIN:VEVENT',
      `UID:anniversary-${item.id}-${y}@giapha`,
      `DTSTART;VALUE=DATE:${dtStart}`,
      `DTEND;VALUE=DATE:${dtEnd}`,
      // Solar anniversaries repeat yearly on the same solar date; lunar ones shift each solar year
      ...(item.isLunarHint ? [] : ['RRULE:FREQ=YEARLY']),
      `SUMMARY:${summary}`,
      `DESCRIPTION:${description}`,
      'BEGIN:VALARM',
      'TRIGGER:-P2D',
      'ACTION:DISPLAY',
      `DESCRIPTION:Sắp tới ${summary}`,
      'END:VALARM',
      'END:VEVENT'
    )
  }

  lines.push('END:VCALENDAR')

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

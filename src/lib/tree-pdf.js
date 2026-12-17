import { jsPDF } from 'jspdf'
import { layoutTree } from './tree-layout.js'

const CARD_WIDTH = 188
const CARD_HEIGHT = 81
const SPOUSE_GAP = 32
const MAX_SCALE = 0.3
const MIN_SCALE = 0.23
const PAPER = { a4: [297, 210], a3: [420, 297] }

// Adjacent tiles share at least the width or height of a card.
function tileStarts(total, visible, overlap) {
  if (total <= visible) return [(total - visible) / 2]
  const intervals = Math.ceil((total - visible) / (visible - overlap))
  return Array.from({ length: intervals + 1 }, (_, i) => (i * (total - visible)) / intervals)
}

/**
 * Extracts a sub-branch (root person + their spouses + all descendants + their spouses)
 * so huge 1,000+ member clans can print cleanly by branch (Chi / Nhánh).
 */
export function extractBranchPeople(people, rootId) {
  if (!rootId) return people
  const byId = new Map(people.map((p) => [p.id, p]))
  if (!byId.has(rootId)) return people

  const included = new Set()
  const queue = [rootId]
  while (queue.length) {
    const id = queue.shift()
    if (included.has(id)) continue
    const person = byId.get(id)
    if (!person) continue
    included.add(id)
    for (const sp of person.rels?.spouses || []) {
      if (byId.has(sp) && !included.has(sp)) included.add(sp)
    }
    for (const childId of person.rels?.children || []) {
      if (byId.has(childId) && !included.has(childId)) queue.push(childId)
    }
  }

  return people
    .filter((p) => included.has(p.id))
    .map((p) => ({
      ...p,
      rels: {
        parents: (p.rels?.parents || []).filter((id) => included.has(id)),
        spouses: (p.rels?.spouses || []).filter((id) => included.has(id)),
        children: (p.rels?.children || []).filter((id) => included.has(id)),
      },
    }))
}

function drawCard(ctx, { person, x, y }) {
  const data = person.data
  const color = data.gender === 'M' ? '#3f766e' : data.gender === 'F' ? '#a05868' : '#78664b'
  const name = [data['last name'], data['first name']].filter(Boolean).join(' ') || 'Chưa có tên'
  ctx.fillStyle = '#fff'
  ctx.strokeStyle = '#bcb8ad'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(x, y, CARD_WIDTH, CARD_HEIGHT, 7)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = color
  ctx.fillRect(x + 6, y + 12, 3, CARD_HEIGHT - 24)
  ctx.fillStyle = '#213b32'
  ctx.font = '600 16px Arial, sans-serif'
  const textWidth = CARD_WIDTH - 32
  const words = name.split(/\s+/)
  let firstLine = words.shift()
  while (words.length && ctx.measureText(firstLine + ' ' + words[0]).width <= textWidth) {
    firstLine += ' ' + words.shift()
  }
  ctx.fillText(firstLine, x + 17, y + (words.length ? 23 : 32), textWidth)
  if (words.length) ctx.fillText(words.join(' '), x + 17, y + 43, textWidth)

  const dates = [
    data.generation != null ? `Đời ${Number(data.generation) + 1}` : null,
    data.birthday && `Sinh ${data.birthday}`,
    data.death && `Mất ${data.death}`,
  ].filter(Boolean)
  ctx.font = '11.5px Arial, sans-serif'
  ctx.fillStyle = '#525750'
  ctx.fillText(dates.slice(0, 2).join(' · '), x + 17, y + 60, textWidth)
  if (dates.length > 2) ctx.fillText(dates[2], x + 17, y + 74, textWidth)
}

function drawLinksAndCards(ctx, links, cards) {
  for (const { spouse, points } of links) {
    ctx.strokeStyle = spouse ? '#866346' : '#536e63'
    ctx.lineWidth = 1.7
    ctx.setLineDash(spouse ? [5, 3] : [])
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (const point of points.slice(1)) ctx.lineTo(point.x, point.y)
    ctx.stroke()
  }
  ctx.setLineDash([])
  for (const card of cards) drawCard(ctx, card)
}

async function exportSingleBannerPdf(chart, people, title, onProgress) {
  onProgress?.({ page: 1, total: 1 })
  // Physical mm size scaled cleanly for print-shop Hiflex/Decal banner (max 3000mm wide, safe canvas <= 10000px)
  const marginMm = 16
  const headerMm = 28
  const baseScale = 0.25 // 1 card (188px) ~= 47mm wide on printed banner
  const rawWidthMm = Math.max(420, Math.min(3000, chart.width * baseScale + marginMm * 2))
  const scale = (rawWidthMm - marginMm * 2) / Math.max(1, chart.width)
  const rawHeightMm = Math.max(297, Math.min(2000, chart.height * scale + headerMm + marginMm))

  // Keep canvas within safe browser GPU/RAM bounds (<= 10000px max dim, <= 40M pixels)
  const maxDimPx = 9600
  const maxAreaPx = 36_000_000
  let pxPerMm = Math.min(6, maxDimPx / Math.max(rawWidthMm, rawHeightMm))
  if (rawWidthMm * pxPerMm * (rawHeightMm * pxPerMm) > maxAreaPx) {
    pxPerMm = Math.sqrt(maxAreaPx / (rawWidthMm * rawHeightMm))
  }

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1200, Math.round(rawWidthMm * pxPerMm))
  canvas.height = Math.max(840, Math.round(rawHeightMm * pxPerMm))
  const ctx = canvas.getContext('2d', { alpha: false })

  ctx.setTransform(pxPerMm, 0, 0, pxPerMm, 0, 0)
  ctx.fillStyle = '#fbf6ea'
  ctx.fillRect(0, 0, rawWidthMm, rawHeightMm)

  // Imperial double gold-crimson scroll border for printed banner
  ctx.strokeStyle = '#9c241b'
  ctx.lineWidth = 1.6
  ctx.strokeRect(5, 5, rawWidthMm - 10, rawHeightMm - 10)
  ctx.strokeStyle = '#d4a243'
  ctx.lineWidth = 0.7
  ctx.strokeRect(8, 8, rawWidthMm - 16, rawHeightMm - 16)

  ctx.fillStyle = '#7c1c18'
  ctx.font = 'bold 8.5px Georgia, serif'
  ctx.fillText(title, marginMm, 19, rawWidthMm - marginMm * 2)
  ctx.fillStyle = '#5a4a3a'
  ctx.font = '3.8px Arial, sans-serif'
  ctx.fillText(
    `${people.length} thành viên   ·   Khổ bạt/cuốn thư 1 tờ (${Math.round(rawWidthMm / 10)} × ${Math.round(rawHeightMm / 10)} cm)   ·   Nét liền: Cha/mẹ – con   ·   Nét đứt: Vợ chồng`,
    marginMm,
    25.5
  )

  ctx.save()
  ctx.translate(marginMm, headerMm)
  ctx.scale(scale, scale)
  drawLinksAndCards(ctx, chart.links, [...chart.cards.values()])
  ctx.restore()

  const orientation = rawWidthMm >= rawHeightMm ? 'landscape' : 'portrait'
  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: [rawWidthMm, rawHeightMm],
    compress: true,
  })
  pdf.setProperties({ title })
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, rawWidthMm, rawHeightMm)
  const filename = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim().slice(0, 100)
  pdf.save(`${filename || 'Gia-pha'}-CUON-THU.pdf`)
}

export async function downloadTreePdf(people, familyName, format = 'a3', { rootPersonId = '', onProgress } = {}) {
  const scopedPeople = rootPersonId ? extractBranchPeople(people, rootPersonId) : people
  const rootPerson = rootPersonId ? scopedPeople.find((p) => p.id === rootPersonId) : null
  const rootName = rootPerson
    ? [rootPerson.data['last name'], rootPerson.data['first name']].filter(Boolean).join(' ')
    : ''
  const title = rootName ? `${familyName} — Nhánh ${rootName}` : familyName

  const chart = layoutTree(scopedPeople, { cardWidth: CARD_WIDTH, cardHeight: CARD_HEIGHT, spouseGap: SPOUSE_GAP })

  if (format === 'banner') {
    await exportSingleBannerPdf(chart, scopedPeople, title, onProgress)
    return
  }

  const [paperWidth, paperHeight] = PAPER[format] || PAPER.a3
  const margin = 10
  const top = 23
  const bodyWidth = paperWidth - margin * 2
  const bodyHeight = paperHeight - top - 15
  const fit = Math.min(bodyWidth / Math.max(1, chart.width), bodyHeight / Math.max(1, chart.height))
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, fit))
  const viewWidth = bodyWidth / scale
  const viewHeight = bodyHeight / scale
  const columns = tileStarts(chart.width, viewWidth, CARD_WIDTH + 12)
  const rows = tileStarts(chart.height, viewHeight, CARD_HEIGHT + 12)

  const tiles = []
  for (const [row, viewY] of rows.entries()) {
    for (const [column, viewX] of columns.entries()) {
      const right = viewX + viewWidth
      const bottom = viewY + viewHeight
      const cards = [...chart.cards.values()].filter(
        ({ x, y }) => x + CARD_WIDTH >= viewX && x <= right && y + CARD_HEIGHT >= viewY && y <= bottom
      )
      const links = chart.links.filter(
        ({ bounds: [left, upper, end, lower] }) => end >= viewX && left <= right && lower >= viewY && upper <= bottom
      )
      if (cards.length || links.length) tiles.push({ row, column, viewX, viewY, cards, links })
    }
  }

  // Adaptive DPI to prevent mobile Safari/Android RAM crashes on 50-100+ page trees
  const resolution = tiles.length > 50 ? 5 : tiles.length > 20 ? 6 : 8
  const jpegQuality = tiles.length > 40 ? 0.84 : 0.91

  const pdf = new jsPDF({ orientation: 'landscape', format, compress: true })
  const canvas = document.createElement('canvas')
  canvas.width = paperWidth * resolution
  canvas.height = paperHeight * resolution
  const ctx = canvas.getContext('2d', { alpha: false })

  pdf.setProperties({ title })
  for (const [page, { row, column, viewX, viewY, cards, links }] of tiles.entries()) {
    onProgress?.({ page: page + 1, total: tiles.length })
    ctx.setTransform(resolution, 0, 0, resolution, 0, 0)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, paperWidth, paperHeight)
    ctx.fillStyle = '#233c34'
    ctx.font = 'bold 5.2px Georgia, serif'
    ctx.fillText(title, margin, 13, bodyWidth)
    ctx.font = '3px Arial, sans-serif'
    ctx.fillText(`${scopedPeople.length} thành viên   ·   Nét liền: Cha/mẹ – con   ·   Nét đứt: Vợ chồng`, margin, 19)
    ctx.fillText(
      `Trang ${page + 1}/${tiles.length}   ·   Hàng ${row + 1}/${rows.length}   ·   Cột ${column + 1}/${columns.length}`,
      margin,
      paperHeight - 7
    )
    ctx.strokeStyle = '#cfcdc4'
    ctx.lineWidth = 0.22
    ctx.strokeRect(margin, top, bodyWidth, bodyHeight)
    ctx.save()
    ctx.beginPath()
    ctx.rect(margin, top, bodyWidth, bodyHeight)
    ctx.clip()
    ctx.translate(margin, top)
    ctx.scale(scale, scale)
    ctx.translate(-viewX, -viewY)
    drawLinksAndCards(ctx, links, cards)
    ctx.restore()
    if (page > 0) pdf.addPage(format, 'landscape')
    pdf.addImage(canvas.toDataURL('image/jpeg', jpegQuality), 'JPEG', 0, 0, paperWidth, paperHeight)
    if (page + 1 < tiles.length) await new Promise((resolve) => setTimeout(resolve, 0))
  }
  const filename = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim().slice(0, 100)
  pdf.save(`${filename || 'Gia-pha'}-${format.toUpperCase()}.pdf`)
}

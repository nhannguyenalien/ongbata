import dagre from '@dagrejs/dagre'
import { jsPDF } from 'jspdf'

const CARD_WIDTH = 188
const CARD_HEIGHT = 81
const SPOUSE_GAP = 32
const MAX_SCALE = 0.3
const MIN_SCALE = 0.23
const PAPER = { a4: [297, 210], a3: [420, 297] }

function layoutTree(people) {
  const owners = new Map(people.map(({ id }) => [id, id]))
  function groupOf(id) {
    let root = id
    while (owners.get(root) !== root) root = owners.get(root)
    while (id !== root) {
      const parent = owners.get(id)
      owners.set(id, root)
      id = parent
    }
    return root
  }

  const spouses = new Map()
  for (const person of people) {
    for (const spouse of person.rels.spouses || []) {
      if (!owners.has(spouse) || spouse === person.id) continue
      const pair = [person.id, spouse].sort()
      spouses.set(JSON.stringify(pair), pair)
      owners.set(groupOf(spouse), groupOf(person.id))
    }
  }

  const groups = new Map()
  for (const person of people) {
    const id = groupOf(person.id)
    if (!groups.has(id)) groups.set(id, { members: [], spouses: [] })
    groups.get(id).members.push(person)
  }
  for (const pair of spouses.values()) groups.get(groupOf(pair[0])).spouses.push(pair)

  const graph = new dagre.graphlib.Graph({ multigraph: true })
  graph.setGraph({ nodesep: 43, ranksep: 55, marginx: 12, marginy: 12 })
  graph.setDefaultEdgeLabel(() => ({}))
  const clearance = 12 + Math.max(0, ...Array.from(groups.values(), (group) => group.spouses.length)) * 8
  for (const [id, group] of groups) {
    graph.setNode(id, {
      width: group.members.length * (CARD_WIDTH + SPOUSE_GAP) - SPOUSE_GAP,
      height: CARD_HEIGHT + 2 * clearance,
    })
  }

  const parentLinks = new Map()
  for (const child of people) {
    for (const parent of new Set(child.rels.parents || [])) {
      if (!owners.has(parent) || parent === child.id) continue
      const source = groupOf(parent)
      const target = groupOf(child.id)
      const key = JSON.stringify([source, child.id])
      if (!parentLinks.has(key)) {
        const edge = { v: source, w: target, name: key }
        graph.setEdge(edge)
        parentLinks.set(key, { edge, parents: [], child: child.id })
      }
      parentLinks.get(key).parents.push(parent)
    }
  }
  dagre.layout(graph)

  const cards = new Map()
  const links = []
  for (const [id, group] of groups) {
    const node = graph.node(id)
    const x = node.x - node.width / 2
    group.members.forEach((person, index) => {
      cards.set(person.id, { person, x: x + index * (CARD_WIDTH + SPOUSE_GAP), y: node.y - CARD_HEIGHT / 2 })
    })
    group.spouses.forEach(([first, second], index) => {
      const a = cards.get(first)
      const b = cards.get(second)
      const y = a.y - 8 * (index + 1)
      const ax = a.x + CARD_WIDTH / 2
      const bx = b.x + CARD_WIDTH / 2
      links.push({ spouse: true, points: [{ x: ax, y: a.y }, { x: ax, y }, { x: bx, y }, { x: bx, y: b.y }] })
    })
  }

  for (const { edge, parents, child } of parentLinks.values()) {
    const b = cards.get(child)
    const route = graph.edge(edge).points
    const first = route[0]
    const last = route.at(-1)
    const sourceNode = graph.node(edge.v)
    const targetNode = graph.node(edge.w)
    const down = sourceNode.y < targetNode.y
    const exitY = sourceNode.y + (down ? 1 : -1) * (CARD_HEIGHT / 2 + clearance)
    const entryY = targetNode.y + (down ? -1 : 1) * (CARD_HEIGHT / 2 + clearance)
    for (const parent of parents) {
      const a = cards.get(parent)
      const ax = a.x + CARD_WIDTH / 2
      const ay = a.y + (down ? CARD_HEIGHT : 0)
      links.push({ points: [{ x: ax, y: ay }, { x: ax, y: exitY }, { x: first.x, y: exitY }] })
    }
    const bx = b.x + CARD_WIDTH / 2
    const by = b.y + (down ? 0 : CARD_HEIGHT)
    links.push({
      points: [{ x: first.x, y: exitY }, ...route, { x: last.x, y: entryY }, { x: bx, y: entryY }, { x: bx, y: by }],
    })
  }

  for (const link of links) {
    const xs = link.points.map((point) => point.x)
    const ys = link.points.map((point) => point.y)
    link.bounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  }
  return { cards, links, width: graph.graph().width, height: graph.graph().height }
}

// Adjacent tiles share at least the width or height of a card.
function tileStarts(total, visible, overlap) {
  if (total <= visible) return [(total - visible) / 2]
  const intervals = Math.ceil((total - visible) / (visible - overlap))
  return Array.from({ length: intervals + 1 }, (_, i) => i * (total - visible) / intervals)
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

  const dates = [data.birthday && `Sinh ${data.birthday}`, data.death && `Mất ${data.death}`].filter(Boolean)
  ctx.font = '12px Arial, sans-serif'
  ctx.fillStyle = '#525750'
  dates.forEach((date, index) => ctx.fillText(date, x + 17, y + 59 + index * 15, textWidth))
}

export async function downloadTreePdf(people, familyName, format) {
  const [paperWidth, paperHeight] = PAPER[format]
  const chart = layoutTree(people)
  const margin = 10
  const top = 23
  const bodyWidth = paperWidth - margin * 2
  const bodyHeight = paperHeight - top - 15
  const fit = Math.min(bodyWidth / chart.width, bodyHeight / chart.height)
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, fit))
  const viewWidth = bodyWidth / scale
  const viewHeight = bodyHeight / scale
  const columns = tileStarts(chart.width, viewWidth, CARD_WIDTH + 12)
  const rows = tileStarts(chart.height, viewHeight, CARD_HEIGHT + 12)
  const pdf = new jsPDF({ orientation: 'landscape', format, compress: true })
  const canvas = document.createElement('canvas')
  const resolution = 8 // Pixels per millimeter, about 203 dpi.
  canvas.width = paperWidth * resolution
  canvas.height = paperHeight * resolution
  const ctx = canvas.getContext('2d', { alpha: false })
  const tiles = []
  for (const [row, viewY] of rows.entries()) {
    for (const [column, viewX] of columns.entries()) {
      const right = viewX + viewWidth
      const bottom = viewY + viewHeight
      const cards = [...chart.cards.values()].filter(({ x, y }) =>
        x + CARD_WIDTH >= viewX && x <= right && y + CARD_HEIGHT >= viewY && y <= bottom
      )
      const links = chart.links.filter(({ bounds: [left, upper, end, lower] }) =>
        end >= viewX && left <= right && lower >= viewY && upper <= bottom
      )
      if (cards.length || links.length) tiles.push({ row, column, viewX, viewY, cards, links })
    }
  }

  pdf.setProperties({ title: familyName })
  for (const [page, { row, column, viewX, viewY, cards, links }] of tiles.entries()) {
    ctx.setTransform(resolution, 0, 0, resolution, 0, 0)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, paperWidth, paperHeight)
    ctx.fillStyle = '#233c34'
    ctx.font = 'bold 5.2px Georgia, serif'
    ctx.fillText(familyName, margin, 13, bodyWidth)
    ctx.font = '3px Arial, sans-serif'
    ctx.fillText(`${people.length} thành viên   ·   Nét liền: Cha/mẹ – con   ·   Nét đứt: Vợ chồng`, margin, 19)
    ctx.fillText(`Trang ${page + 1}/${tiles.length}   ·   Hàng ${row + 1}/${rows.length}   ·   Cột ${column + 1}/${columns.length}`, margin, paperHeight - 7)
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
    ctx.restore()
    if (page > 0) pdf.addPage(format, 'landscape')
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.91), 'JPEG', 0, 0, paperWidth, paperHeight)
    if (page + 1 < tiles.length) await new Promise((resolve) => setTimeout(resolve, 0))
  }
  const filename = familyName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim().slice(0, 100)
  pdf.save(`${filename || 'Gia-pha'}-${format.toUpperCase()}.pdf`)
}

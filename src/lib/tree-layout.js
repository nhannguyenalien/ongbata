import dagre from '@dagrejs/dagre'

export function layoutTree(people, { cardWidth, cardHeight, spouseGap }) {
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
      width: group.members.length * (cardWidth + spouseGap) - spouseGap,
      height: cardHeight + 2 * clearance,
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
  const coupleAnchors = new Map()
  for (const [id, group] of groups) {
    const node = graph.node(id)
    const x = node.x - node.width / 2
    group.members.forEach((person, index) => {
      cards.set(person.id, { person, x: x + index * (cardWidth + spouseGap), y: node.y - cardHeight / 2 })
    })
    group.spouses.forEach(([first, second], index) => {
      const a = cards.get(first)
      const b = cards.get(second)
      if (Math.abs(a.x - b.x) === cardWidth + spouseGap) {
        const left = Math.min(a.x, b.x) + cardWidth
        const right = Math.max(a.x, b.x)
        const y = a.y + cardHeight / 2
        links.push({ spouse: true, points: [{ x: left, y }, { x: right, y }] })
        coupleAnchors.set(JSON.stringify([first, second]), { x: (left + right) / 2, y })
        return
      }
      const y = a.y - 8 * (index + 1)
      const ax = a.x + cardWidth / 2
      const bx = b.x + cardWidth / 2
      links.push({ spouse: true, points: [{ x: ax, y: a.y }, { x: ax, y }, { x: bx, y }, { x: bx, y: b.y }] })
    })
  }

  const branches = new Map()
  for (const { edge, parents, child } of parentLinks.values()) {
    const b = cards.get(child)
    const route = graph.edge(edge).points
    const first = route[0]
    const last = route.at(-1)
    const sourceNode = graph.node(edge.v)
    const targetNode = graph.node(edge.w)
    const down = sourceNode.y < targetNode.y
    const exitY = sourceNode.y + (down ? 1 : -1) * (cardHeight / 2 + clearance)
    const entryY = targetNode.y + (down ? -1 : 1) * (cardHeight / 2 + clearance)
    if (down && route.length === 3 && entryY > exitY) {
      const parentIds = JSON.stringify([...parents].sort())
      const key = JSON.stringify([parentIds, targetNode.y])
      if (!branches.has(key)) {
        const anchors = coupleAnchors.has(parentIds)
          ? [coupleAnchors.get(parentIds)]
          : parents.map((parent) => {
              const card = cards.get(parent)
              return { x: card.x + cardWidth / 2, y: card.y + cardHeight }
            })
        branches.set(key, { anchors, children: [], exitY, entryY })
      }
      branches.get(key).children.push({ x: b.x + cardWidth / 2, y: b.y })
      continue
    }
    for (const parent of parents) {
      const a = cards.get(parent)
      const ax = a.x + cardWidth / 2
      const ay = a.y + (down ? cardHeight : 0)
      links.push({ points: [{ x: ax, y: ay }, { x: ax, y: exitY }, { x: first.x, y: exitY }] })
    }
    const bx = b.x + cardWidth / 2
    const by = b.y + (down ? 0 : cardHeight)
    links.push({
      points: [{ x: first.x, y: exitY }, ...route, { x: last.x, y: entryY }, { x: bx, y: entryY }, { x: bx, y: by }],
    })
  }

  // Give overlapping sibling branches separate lanes in the space between rows.
  const bands = new Map()
  for (const { anchors, children, exitY, entryY } of branches.values()) {
    const points = [...anchors, ...children]
    const xs = points.map(({ x }) => x)
    const key = JSON.stringify([exitY, entryY])
    if (!bands.has(key)) bands.set(key, { exitY, entryY, branches: [] })
    bands.get(key).branches.push({ points, left: Math.min(...xs), right: Math.max(...xs) })
  }
  for (const { exitY, entryY, branches: rowBranches } of bands.values()) {
    const laneEnds = []
    for (const branch of rowBranches.sort((a, b) => a.left - b.left)) {
      const available = laneEnds.findIndex((end) => end + 6 < branch.left)
      branch.lane = available === -1 ? laneEnds.length : available
      laneEnds[branch.lane] = branch.right
    }
    for (const { points, left, right, lane } of rowBranches) {
      const y = exitY + (entryY - exitY) * (lane + 1) / (laneEnds.length + 1)
      for (const point of points) {
        links.push({ points: [point, { x: point.x, y }] })
      }
      if (left !== right) links.push({ points: [{ x: left, y }, { x: right, y }] })
    }
  }

  for (const link of links) {
    const xs = link.points.map((point) => point.x)
    const ys = link.points.map((point) => point.y)
    link.bounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  }
  return { cards, links, width: graph.graph().width, height: graph.graph().height }
}

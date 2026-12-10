export function parseGraveCoordinates(value = '') {
  if (!value.trim()) return { latitude: null, longitude: null }
  const parts = value.split(',').map((part) => part.trim())
  if (parts.length !== 2 || parts.some((part) => !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(part))) return null
  const [latitude, longitude] = parts.map(Number)
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
  return { latitude, longitude }
}

function personToFields(datum) {
  const death = datum.data.death || ''
  return {
    firstName: datum.data['first name'] || '',
    lastName: datum.data['last name'] || '',
    gender: datum.data.gender,
    birthDateText: datum.data.birthday || null,
    deathDateText: death || null,
    isAlive: !death,
    photoUrl: datum.data.avatar || null,
    birthplace: datum.data.birthplace || null,
    deathplace: datum.data.deathplace || null,
    profession: datum.data.profession || null,
    bio: datum.data.bio || null,
    ...parseGraveCoordinates(datum.data.graveCoordinates),
  }
}

function resolveParents(byId, parentIds = []) {
  let fatherId = null
  let motherId = null
  for (const pid of parentIds) {
    const person = byId.get(pid)
    if (!person) continue
    if (person.data.gender === 'M' && !fatherId) fatherId = pid
    else if (person.data.gender === 'F' && !motherId) motherId = pid
    else if (!fatherId) fatherId = pid
    else if (!motherId) motherId = pid
  }
  return { fatherId, motherId }
}

function topoSortCreations(creations) {
  const pending = new Set(creations.map((c) => c.id))
  const result = []
  const remaining = [...creations]
  let progress = true
  while (remaining.length > 0 && progress) {
    progress = false
    for (let i = remaining.length - 1; i >= 0; i--) {
      const c = remaining[i]
      const blocked = (c.fatherId && pending.has(c.fatherId)) || (c.motherId && pending.has(c.motherId))
      if (!blocked) {
        result.push(c)
        pending.delete(c.id)
        remaining.splice(i, 1)
        progress = true
      }
    }
  }
  result.push(...remaining) // circular/self-referencing leftovers, shouldn't normally happen
  return result
}

function spousePairs(dataArr) {
  const byId = new Map(dataArr.map((d) => [d.id, d]))
  const pairs = new Set()
  for (const d of dataArr) {
    for (const spouseId of d.rels?.spouses || []) {
      if (!byId.has(spouseId)) continue
      const [a, b] = d.id < spouseId ? [d.id, spouseId] : [spouseId, d.id]
      pairs.add(`${a}|${b}`)
    }
  }
  return pairs
}

/** Diff two family-chart data snapshots into a batch of API operations. */
export function computeOperations(prevData, nextData) {
  const prevById = new Map(prevData.map((d) => [d.id, d]))
  const nextById = new Map(nextData.map((d) => [d.id, d]))
  const ops = []

  for (const id of prevById.keys()) {
    if (!nextById.has(id)) ops.push({ type: 'delete_person', id })
  }

  const creations = []
  for (const [id, datum] of nextById) {
    if (prevById.has(id)) continue
    const { fatherId, motherId } = resolveParents(nextById, datum.rels?.parents)
    creations.push({ type: 'create_person', id, ...personToFields(datum), fatherId, motherId })
  }
  ops.push(...topoSortCreations(creations))

  for (const [id, nextDatum] of nextById) {
    const prevDatum = prevById.get(id)
    if (!prevDatum) continue

    const prevFields = personToFields(prevDatum)
    const nextFields = personToFields(nextDatum)
    const changed = {}
    for (const key of Object.keys(nextFields)) {
      if (JSON.stringify(prevFields[key]) !== JSON.stringify(nextFields[key])) changed[key] = nextFields[key]
    }
    if (Object.keys(changed).length > 0) ops.push({ type: 'update_person', id, ...changed })

    const prevParents = resolveParents(prevById, prevDatum.rels?.parents)
    const nextParents = resolveParents(nextById, nextDatum.rels?.parents)
    if (prevParents.fatherId !== nextParents.fatherId || prevParents.motherId !== nextParents.motherId) {
      ops.push({ type: 'set_parents', id, fatherId: nextParents.fatherId, motherId: nextParents.motherId })
    }
  }

  const prevPairs = spousePairs(prevData)
  const nextPairs = spousePairs(nextData)
  for (const pair of nextPairs) {
    if (!prevPairs.has(pair)) {
      const [personA, personB] = pair.split('|')
      ops.push({ type: 'add_spouse', personA, personB, status: 'current' })
    }
  }
  for (const pair of prevPairs) {
    if (!nextPairs.has(pair)) {
      const [personA, personB] = pair.split('|')
      if (!nextById.has(personA) || !nextById.has(personB)) continue
      ops.push({ type: 'remove_spouse', personA, personB })
    }
  }

  return ops
}

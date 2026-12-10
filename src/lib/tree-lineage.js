export function getTreeLineage(data, referenceId) {
  const people = new Map(data.filter((person) =>
    !person.unknown && !person.to_add && !person._new_rel_data
  ).map((person) => [person.id, person]))
  const parents = new Map()
  const children = new Map()
  const pending = new Map()
  const generations = new Map()
  const roots = []

  for (const [id, person] of people) {
    parents.set(id, [...new Set(person.rels?.parents || [])].filter((parent) => people.has(parent)))
    children.set(id, [])
  }

  for (const [id, person] of people) {
    let generationParents = parents.get(id)
    if (!generationParents.length) {
      // A spouse with no recorded parents shares the household's generation.
      generationParents = [...new Set((person.rels?.spouses || [])
        .flatMap((spouse) => parents.get(spouse) || []))].filter((parent) => parent !== id)
    }
    pending.set(id, generationParents.length)
    if (!generationParents.length) {
      generations.set(id, 1)
      roots.push(id)
    }
    for (const parent of generationParents) children.get(parent).push(id)
  }

  for (const id of roots) {
    for (const child of children.get(id)) {
      generations.set(child, Math.max(generations.get(child) || 1, generations.get(id) + 1))
      pending.set(child, pending.get(child) - 1)
      if (!pending.get(child)) roots.push(child)
    }
  }
  // A circular parent record has no well-defined generation.
  for (const [id, count] of pending) {
    if (count) generations.delete(id)
  }

  const ancestorDepth = new Map([[referenceId, 0]])
  const ancestors = [referenceId]
  for (const id of ancestors) {
    for (const parent of parents.get(id) || []) {
      if (ancestorDepth.has(parent)) continue
      ancestorDepth.set(parent, ancestorDepth.get(id) + 1)
      ancestors.push(parent)
    }
  }
  return { generations, ancestorDepth }
}

export function ancestorTitle(depth, gender) {
  const titles = [
    ['Người làm mốc', 'Người làm mốc', 'Người làm mốc'],
    ['Cha', 'Mẹ', 'Cha/mẹ'],
    ['Ông', 'Bà', 'Ông/bà'],
    ['Ông cố', 'Bà cố', 'Tằng tổ'],
    ['Ông sơ', 'Bà sơ', 'Cao tổ'],
  ]
  if (depth === undefined) return ''
  if (depth === 4) {
    const title = titles[depth][gender === 'M' ? 0 : gender === 'F' ? 1 : 2]
    return gender === 'M' || gender === 'F' ? `${title} (Cao tổ)` : title
  }
  return titles[depth]?.[gender === 'M' ? 0 : gender === 'F' ? 1 : 2] || 'Tiên tổ'
}

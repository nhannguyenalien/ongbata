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

  return { generations, titles: getKinshipTitles(people, parents, referenceId) }
}

function ancestorDistances(parents, start) {
  const distances = new Map([[start, 0]])
  for (const [id, depth] of distances) {
    for (const parent of parents.get(id) || []) {
      if (!distances.has(parent)) distances.set(parent, depth + 1)
    }
  }
  return distances
}

function gendered(person, male, female, neutral) {
  return person.data.gender === 'M' ? male : person.data.gender === 'F' ? female : neutral
}

function birthKey(person) {
  const value = person.data.birthday?.trim() || ''
  const iso = value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:T.*)?$/)
  if (iso) return [+iso[1], +iso[2], +iso[3]]
  const local = value.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)
  if (local) return [+local[3], +local[2], +local[1]]
  return /^\d{4}$/.test(value) ? [+value] : []
}

function ageOrder(person, viewer) {
  const birth = birthKey(person)
  const viewerBirth = birthKey(viewer)
  for (let i = 0; i < Math.min(birth.length, viewerBirth.length); i++) {
    if (birth[i] !== viewerBirth[i]) return Math.sign(birth[i] - viewerBirth[i])
  }
  return 0
}

function collateralTitle(person, viewer, up, down) {
  if (up === down) {
    const age = ageOrder(person, viewer)
    const title = age < 0 ? gendered(person, 'Anh', 'Chị', 'Anh/chị')
      : age > 0 ? 'Em' : 'Anh/chị/em'
    return up === 1 ? title : `${title} họ`
  }
  if (down === 1 && up === 2) {
    // Without a known parental branch, avoid assuming nội/ngoại or relative age.
    return gendered(person, 'Bác/chú/cậu', 'Bác/cô/dì', 'Bác/chú/cô/cậu/dì')
  }
  if (up === 1 && down === 2) return 'Cháu'
  if (up < down) return 'Cháu họ'
  if (up - down === 1) return 'Bác/chú/cô/cậu/dì họ'
  return gendered(person, 'Ông họ', 'Bà họ', 'Ông/bà họ')
}

function getKinshipTitles(people, parents, viewerId) {
  const titles = new Map()
  const viewer = people.get(viewerId)
  if (!viewer) return titles

  const ancestors = ancestorDistances(parents, viewerId)
  const spouses = new Set(viewer.rels?.spouses || [])
  for (const [id, person] of people) {
    const depth = ancestors.get(id)
    if (id === viewerId) titles.set(id, 'Bạn')
    else if (depth !== undefined) titles.set(id, ancestorTitle(depth, person.data.gender))
    else if (spouses.has(id) || person.rels?.spouses?.includes(viewerId)) {
      titles.set(id, gendered(person, 'Chồng', 'Vợ', 'Vợ/chồng'))
    } else {
      const theirAncestors = ancestorDistances(parents, id)
      const distance = theirAncestors.get(viewerId)
      if (distance !== undefined) {
        const descendants = [null, gendered(person, 'Con trai', 'Con gái', 'Con'), 'Cháu', 'Chắt', 'Chút']
        titles.set(id, descendants[distance] || 'Hậu duệ')
        continue
      }
      let closest
      for (const [ancestor, up] of ancestors) {
        const down = theirAncestors.get(ancestor)
        if (down === undefined) continue
        if (!closest || up + down < closest.up + closest.down) closest = { up, down }
      }
      if (closest) titles.set(id, collateralTitle(person, viewer, closest.up, closest.down))
    }
  }

  const directTitles = new Map(titles)
  for (const [id, person] of people) {
    if (titles.has(id)) continue
    const spouse = [...spouses].find((spouseId) => parents.get(spouseId)?.includes(id))
    if (spouse) {
      const side = gendered(people.get(spouse), 'chồng', 'vợ', 'vợ/chồng')
      titles.set(id, `${gendered(person, 'Cha', 'Mẹ', 'Cha/mẹ')} ${side}`)
      continue
    }
    const partner = (person.rels?.spouses || []).find((spouse) => directTitles.has(spouse))
    if (partner) {
      const title = directTitles.get(partner)
      titles.set(id, title.startsWith('Con') ? gendered(person, 'Con rể', 'Con dâu', 'Dâu/rể')
        : `${gendered(person, 'Chồng', 'Vợ', 'Vợ/chồng')} của ${title.toLocaleLowerCase('vi')}`)
    }
  }
  for (const id of people.keys()) {
    if (!titles.has(id)) titles.set(id, 'Chưa rõ quan hệ')
  }
  return titles
}

function ancestorTitle(depth, gender) {
  const titles = [
    [],
    ['Cha', 'Mẹ', 'Cha/mẹ'],
    ['Ông', 'Bà', 'Ông/bà'],
    ['Ông cố', 'Bà cố', 'Tằng tổ'],
    ['Ông sơ (Cao tổ)', 'Bà sơ (Cao tổ)', 'Cao tổ'],
  ]
  return titles[depth]?.[gender === 'M' ? 0 : gender === 'F' ? 1 : 2] || 'Tiên tổ'
}

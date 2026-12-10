import { kinshipLabel, kinshipLabels } from '../../lib/kinship-settings.js'

export function getTreeLineage(data, referenceId, { style = 'confucian', labels = {} } = {}) {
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

  return { generations, titles: getKinshipTitles(people, parents, referenceId, (key) => kinshipLabel(key, style, labels)) }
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

function collateralTitle(person, viewer, up, down, parent, side) {
  if (up === down) {
    const age = ageOrder(person, viewer)
    const title = age < 0 ? gendered(person, 'Anh', 'Chị', 'Anh/chị')
      : age > 0 ? 'Em' : 'Anh/chị/em'
    return up === 1 ? title : `${title} họ`
  }
  if (down === 1 && up === 2) {
    if (side === 'nội') {
      const age = parent && ageOrder(person, parent)
      const maleTitle = age < 0 ? 'Bác' : age > 0 ? 'Chú' : 'Anh em trai của ba'
      return gendered(person, maleTitle, 'Cô', 'Anh chị em của ba')
    }
    if (side === 'ngoại') return gendered(person, 'Cậu', 'Dì', 'Anh chị em của mẹ')
    return 'Anh chị em của ba hoặc mẹ'
  }
  if (up === 1 && down === 2) return 'Cháu'
  if (up < down) return 'Cháu họ'
  if (up - down === 1) {
    if (side === 'nội') return gendered(person, 'Họ nội · vai ba', 'Cô họ bên nội', 'Họ nội · vai ba')
    if (side === 'ngoại') return gendered(person, 'Cậu họ bên ngoại', 'Dì họ bên ngoại', 'Họ ngoại · vai mẹ')
    return 'Họ hàng ngang vai ba mẹ'
  }
  return gendered(person, 'Ông họ', 'Bà họ', 'Ông/bà họ')
}

function getKinshipTitles(people, parents, viewerId, labelFor) {
  const titles = new Map()
  const viewer = people.get(viewerId)
  if (!viewer) return titles

  const ancestors = ancestorDistances(parents, viewerId)
  const branches = parents.get(viewerId).map((id) => ({
    parent: people.get(id),
    side: gendered(people.get(id), 'nội', 'ngoại', ''),
    ancestors: ancestorDistances(parents, id),
  }))
  const spousesByPerson = new Map([...people.keys()].map((id) => [id, new Set()]))
  for (const [id, person] of people) {
    for (const spouse of person.rels?.spouses || []) {
      if (id === spouse || !people.has(spouse)) continue
      spousesByPerson.get(id).add(spouse)
      spousesByPerson.get(spouse).add(id)
    }
  }
  const spouses = spousesByPerson.get(viewerId)

  function branchOf(id, depth) {
    const matches = branches.filter((branch) => branch.ancestors.get(id) === depth - 1)
    return matches.length === 1 ? matches[0] : undefined
  }

  const possibleAncestors = new Map()
  for (const [child, depth] of ancestors) {
    const recorded = parents.get(child)
    if (depth < 1 || recorded.length !== 1) continue
    const [parent] = recorded
    const partners = spousesByPerson.get(parent)
    if (partners.size !== 1) continue
    const [partner] = partners
    const gender = people.get(partner).data.gender
    const parentGender = people.get(parent).data.gender
    if (!['M', 'F'].includes(gender) || !['M', 'F'].includes(parentGender) || gender === parentGender) continue
    const label = ancestorTitle(depth + 1, gender, branchOf(parent, depth + 1)?.side, labelFor)
    if (!possibleAncestors.has(partner)) possibleAncestors.set(partner, new Set())
    possibleAncestors.get(partner).add(label)
  }
  for (const [id, person] of people) {
    const depth = ancestors.get(id)
    if (id === viewerId) titles.set(id, 'Bạn')
    else if (depth !== undefined) titles.set(id, ancestorTitle(depth, person.data.gender, branchOf(id, depth)?.side, labelFor))
    else if (spouses.has(id)) {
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
      const relatedParents = new Set()
      for (const [ancestor, up] of ancestors) {
        const down = theirAncestors.get(ancestor)
        if (down === undefined) continue
        const distance = up + down
        if (!closest || distance < closest.up + closest.down) {
          closest = { up, down }
          relatedParents.clear()
        }
        if (distance === closest.up + closest.down) {
          for (const branch of branches) {
            if (branch.ancestors.get(ancestor) === up - 1) relatedParents.add(branch)
          }
        }
      }
      const [branch] = relatedParents.size === 1 ? relatedParents : []
      if (closest) titles.set(id, collateralTitle(person, viewer, closest.up, closest.down, branch?.parent, branch?.side))
    }
  }

  const inLawTitles = {
    Anh: 'Chị dâu',
    Chị: 'Anh rể',
    'Anh/chị': 'Vợ/chồng của anh/chị',
    'Anh/chị/em': 'Vợ/chồng của anh/chị/em',
    Chú: 'Thím',
    Cô: 'Dượng',
    Cậu: 'Mợ',
    Dì: 'Dượng',
  }
  const directTitles = new Map(titles)
  for (const [id, person] of people) {
    if (titles.has(id)) continue
    const spouse = [...spouses].find((spouseId) => parents.get(spouseId)?.includes(id))
    if (spouse) {
      const side = gendered(people.get(spouse), 'chồng', 'vợ', 'vợ/chồng')
      titles.set(id, `${gendered(person, 'Ba', 'Mẹ', 'Ba/mẹ')} ${side}`)
      continue
    }
    const possible = possibleAncestors.get(id)
    if (possible?.size === 1) {
      titles.set(id, `${[...possible][0]} (chưa xác nhận)`)
      continue
    }
    const partners = [...spousesByPerson.get(id)].filter((partner) => directTitles.has(partner))
    if (partners.length === 1) {
      const [partner] = partners
      const title = directTitles.get(partner)
      if (title.startsWith('Con')) titles.set(id, gendered(person, 'Con rể', 'Con dâu', 'Dâu/rể'))
      else if (title === 'Em') {
        const sibling = people.get(partner)
        titles.set(id, gendered(sibling, 'Em dâu', 'Em rể', 'Vợ/chồng của em'))
      }
      else if (title === 'Bác') titles.set(id, gendered(person, 'Bác', 'Bác gái', 'Bác'))
      else if (title === 'Anh em trai của ba') titles.set(id, 'Vợ hoặc chồng của anh em trai của ba')
      else if (inLawTitles[title]) titles.set(id, inLawTitles[title])
    }
  }
  for (const id of people.keys()) {
    if (!titles.has(id)) titles.set(id, 'Chưa rõ quan hệ')
  }
  for (const [id, title] of titles) {
    if (!ancestors.has(id) && Object.hasOwn(kinshipLabels, title)) titles.set(id, labelFor(title))
  }
  return titles
}

function ancestorTitle(depth, gender, side, labelFor) {
  const branch = side ? ` ${side}` : ''
  const titles = [
    [],
    ['Ba', 'Mẹ', 'Ba/mẹ'],
    ['Ông', 'Bà', 'Ông/bà'],
    ['Ông cố', 'Bà cố', 'Ông/bà cố'],
    ['Ông sơ', 'Bà sơ', 'Cao tổ'],
  ]
  if (depth <= 4) {
    const key = titles[depth][gender === 'M' ? 0 : gender === 'F' ? 1 : 2]
    const title = Object.hasOwn(kinshipLabels, key) ? labelFor(key) : key
    return depth === 1 ? title : title + branch
  }
  return `${labelFor(depth === 5 ? 'Cao cao tổ' : 'Tiên tổ')}${branch} · cách ${depth} đời`
}

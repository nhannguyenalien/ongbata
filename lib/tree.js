function computeGenerations(persons) {
  const byId = new Map(persons.map((p) => [p.id, p]))
  const generation = new Map()

  function resolve(id, seen = new Set()) {
    if (generation.has(id)) return generation.get(id)
    if (seen.has(id)) return 0 // guard against a corrupt/circular graph
    seen.add(id)

    const person = byId.get(id)
    const parentIds = [person?.father_id, person?.mother_id].filter((pid) => pid && byId.has(pid))
    const gen = parentIds.length === 0 ? 0 : Math.max(...parentIds.map((pid) => resolve(pid, seen))) + 1
    generation.set(id, gen)
    return gen
  }

  for (const p of persons) resolve(p.id)
  return generation
}

export function assembleFamilyChartData(persons, spousePairs) {
  const spousesByPerson = new Map()
  for (const { person_a, person_b } of spousePairs) {
    if (!spousesByPerson.has(person_a)) spousesByPerson.set(person_a, [])
    if (!spousesByPerson.has(person_b)) spousesByPerson.set(person_b, [])
    spousesByPerson.get(person_a).push(person_b)
    spousesByPerson.get(person_b).push(person_a)
  }

  const childrenByParent = new Map()
  for (const p of persons) {
    for (const parentId of [p.father_id, p.mother_id]) {
      if (!parentId) continue
      if (!childrenByParent.has(parentId)) childrenByParent.set(parentId, [])
      childrenByParent.get(parentId).push(p.id)
    }
  }

  const generation = computeGenerations(persons)

  return persons.map((p) => ({
    id: p.id,
    data: {
      gender: p.gender,
      'first name': p.first_name,
      'last name': p.last_name,
      birthday: p.birth_date_text || (p.birth_date ? String(p.birth_date) : ''),
      death: p.is_alive ? '' : p.death_date_text || (p.death_date ? String(p.death_date) : ''),
      avatar: p.photo_url || '',
      birthplace: p.birthplace || '',
      graveCoordinates: p.latitude != null && p.longitude != null ? [p.latitude, p.longitude].join(', ') : '',
      deathplace: p.deathplace || '',
      profession: p.profession || '',
      bio: p.bio || '',
      generation: generation.get(p.id) ?? 0,
    },
    rels: {
      parents: [p.father_id, p.mother_id].filter(Boolean),
      spouses: spousesByPerson.get(p.id) || [],
      children: childrenByParent.get(p.id) || [],
    },
  }))
}

export function personRowToApi(p) {
  return {
    id: p.id,
    familyId: p.family_id,
    firstName: p.first_name,
    lastName: p.last_name,
    gender: p.gender,
    birthDate: p.birth_date,
    birthDateText: p.birth_date_text,
    deathDate: p.death_date,
    deathDateText: p.death_date_text,
    isAlive: p.is_alive,
    birthplace: p.birthplace,
    deathplace: p.deathplace,
    profession: p.profession,
    bio: p.bio,
    photoUrl: p.photo_url,
    longitude: p.longitude,
    latitude: p.latitude,
    fatherId: p.father_id,
    motherId: p.mother_id,
    linkedUserId: p.linked_user_id,
  }
}

export function orderPair(a, b) {
  return a < b ? [a, b] : [b, a]
}

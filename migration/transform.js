/**
 * Transforms one family's worth of OLD members rows (single `parentId` + `type`
 * scheme) into the NEW schema's explicit father_id/mother_id/spouses shape.
 *
 * Old scheme recap (from the live PHP app's get_child()/send-newmember logic):
 *   - Every row has `parentId` pointing at another member's id (0/null = tree root).
 *   - Rows fetched by `WHERE parentId = X` are a MIXED set: some are X's children
 *     (type 1), others are X's spouse(s) anchored at the same parentId (type 2 =
 *     current spouse, type 3 = ex-spouse). Which spouse is a given child's OTHER
 *     parent isn't recorded anywhere if X has more than one spouse — that's the
 *     central ambiguity this transform has to flag rather than silently guess.
 *   - type 4 ("insert a parent above this node") is a one-time UI action in the
 *     live app that rewrites the existing root's row; it should never persist in
 *     a steady-state export. If it shows up here, something is inconsistent.
 *
 * Input `members`: array of ALREADY-NORMALIZED rows for one family:
 *   { id, parentId, type, gender: 'M'|'F'|null, firstName, lastName, ...rest }
 * `parentId` is 0/null for roots. `rest` fields are passed through untouched
 * into the output persons so the caller can carry over birth/death/photo/etc.
 *
 * NOTE: the exact column names/encodings of the *real* old MySQL `members`
 * table (gender as tinyint vs enum, which value means male, etc) were not
 * independently re-verified against a live export while building this — the
 * `normalizeOldRow()` adapter in this same directory is where that mapping
 * belongs, and it MUST be checked against a handful of real rows before this
 * is run for real. This transform function only trusts the normalized shape.
 */

function groupBy(items, keyFn) {
  const map = new Map()
  for (const item of items) {
    const key = keyFn(item)
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(item)
  }
  return map
}

const isRootParent = (parentId) => parentId === 0 || parentId === null || parentId === undefined

export function transformFamily(members) {
  const byId = new Map(members.map((m) => [m.id, m]))
  const byParent = groupBy(members, (m) => (isRootParent(m.parentId) ? 'root' : m.parentId))

  const persons = new Map(
    members.map((m) => [
      m.id,
      {
        oldId: m.id,
        firstName: m.firstName,
        lastName: m.lastName,
        gender: m.gender,
        fatherOldId: null,
        motherOldId: null,
        confidence: 'high',
        notes: [],
        rest: { ...m },
      },
    ])
  )

  const spouses = []
  const issues = []

  function assignParentSlot(person, parent, spouseCount) {
    if (!parent) return
    const slot = parent.gender === 'F' ? 'motherOldId' : 'fatherOldId' // unknown/male gender defaults to father slot
    if (person[slot]) {
      person.notes.push(`Slot ${slot} already filled — ${parent.gender ?? 'unknown'}-gender parent ${parent.oldId} dropped.`)
      person.confidence = 'low'
      return
    }
    person[slot] = parent.oldId
    if (!parent.gender) {
      person.confidence = downgrade(person.confidence, 'medium')
      person.notes.push(`Parent ${parent.oldId} has no recorded gender — slot assignment guessed.`)
    }
    if (spouseCount > 1) {
      person.confidence = 'low'
      person.notes.push(`Anchor has ${spouseCount} spouse rows — this child's other parent is ambiguous.`)
    }
  }

  function downgrade(current, next) {
    const order = { high: 0, medium: 1, low: 2 }
    return order[next] > order[current] ? next : current
  }

  for (const [groupKey, rows] of byParent) {
    if (groupKey === 'root') {
      for (const row of rows) {
        if (row.type === 2 || row.type === 3) {
          const person = persons.get(row.id)
          person.confidence = 'low'
          person.notes.push('Spouse-type row anchored at root (parentId 0) — malformed, needs manual review.')
          issues.push(`Person ${row.id}: spouse row with no anchor.`)
        }
        if (row.type === 4) {
          const person = persons.get(row.id)
          person.confidence = 'low'
          person.notes.push('type=4 ("insert parent above") persisted — should have been resolved at insert time.')
          issues.push(`Person ${row.id}: stray type=4 row.`)
        }
      }
      continue
    }

    const anchorId = groupKey
    const anchor = byId.get(anchorId)
    if (!anchor) {
      for (const row of rows) {
        const person = persons.get(row.id)
        person.confidence = 'low'
        person.notes.push(`Dangling parentId ${anchorId} — no such member in this family's export.`)
        issues.push(`Person ${row.id}: dangling parentId ${anchorId}.`)
      }
      continue
    }

    const anchorPerson = persons.get(anchorId)
    const spouseRows = rows.filter((r) => r.type === 2 || r.type === 3)
    const childRows = rows.filter((r) => r.type !== 2 && r.type !== 3 && r.type !== 4)
    const strayRows = rows.filter((r) => r.type === 4)

    for (const row of strayRows) {
      const person = persons.get(row.id)
      person.confidence = 'low'
      person.notes.push('type=4 ("insert parent above") persisted — should have been resolved at insert time.')
      issues.push(`Person ${row.id}: stray type=4 row.`)
    }

    for (const spouseRow of spouseRows) {
      const spousePerson = persons.get(spouseRow.id)
      const sameGender = spouseRow.gender && anchor.gender && spouseRow.gender === anchor.gender
      const missingGender = !spouseRow.gender || !anchor.gender
      let confidence = 'high'
      if (sameGender || missingGender) {
        confidence = 'medium'
        spousePerson.notes.push('Spouse pairing has same/missing gender — verify manually.')
        spousePerson.confidence = downgrade(spousePerson.confidence, 'medium')
        anchorPerson.confidence = downgrade(anchorPerson.confidence, 'medium')
      }
      spouses.push({
        personAOldId: anchorId,
        personBOldId: spouseRow.id,
        status: spouseRow.type === 2 ? 'current' : 'ex',
        confidence,
      })
    }

    for (const childRow of childRows) {
      const childPerson = persons.get(childRow.id)
      assignParentSlot(childPerson, anchorPerson, spouseRows.length)
      for (const spouseRow of spouseRows) {
        assignParentSlot(childPerson, persons.get(spouseRow.id), spouseRows.length)
      }
      if (spouseRows.length > 1) {
        childPerson.confidence = 'low'
      }
    }
  }

  const list = [...persons.values()]
  for (const person of list) person.notes = [...new Set(person.notes)]

  const summary = {
    total: list.length,
    high: list.filter((p) => p.confidence === 'high').length,
    medium: list.filter((p) => p.confidence === 'medium').length,
    low: list.filter((p) => p.confidence === 'low').length,
    issues,
  }

  return { persons: list, spouses, summary }
}

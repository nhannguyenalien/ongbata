import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { transformFamily } from './transform.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const fixtures = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'sample-old-data.json'), 'utf8'))

let pass = 0
let fail = 0

function assertEqual(actual, expected, label) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (ok) {
    pass++
  } else {
    fail++
    console.error(`FAIL: ${label}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`)
  }
}

function findPerson(result, oldId) {
  return result.persons.find((p) => p.oldId === oldId)
}

// --- simple_couple_and_child ---
{
  const result = transformFamily(fixtures.simple_couple_and_child)
  const child = findPerson(result, 3)
  assertEqual(child.fatherOldId, 1, 'simple: child father')
  assertEqual(child.motherOldId, 2, 'simple: child mother')
  assertEqual(child.confidence, 'high', 'simple: child confidence')
  assertEqual(result.spouses.length, 1, 'simple: one spouse pair')
  assertEqual(result.spouses[0].confidence, 'high', 'simple: spouse pair confidence')
  assertEqual(result.summary.low, 0, 'simple: no low-confidence persons')
}

// --- single_parent_no_spouse ---
{
  const result = transformFamily(fixtures.single_parent_no_spouse)
  const child = findPerson(result, 11)
  assertEqual(child.fatherOldId, null, 'single-parent: no father')
  assertEqual(child.motherOldId, 10, 'single-parent: mother is the anchor')
  assertEqual(child.confidence, 'high', 'single-parent: high confidence (unambiguous, just incomplete)')
}

// --- remarriage_ambiguous_children ---
{
  const result = transformFamily(fixtures.remarriage_ambiguous_children)
  const child = findPerson(result, 23)
  assertEqual(child.fatherOldId, 20, 'remarriage: father is the anchor')
  assertEqual(child.confidence, 'low', 'remarriage: ambiguous child is low confidence')
  assertEqual(result.spouses.length, 2, 'remarriage: two spouse rows (current + ex)')
  assertEqual(
    result.spouses.map((s) => s.status).sort(),
    ['current', 'ex'],
    'remarriage: statuses preserved'
  )
}

// --- dangling_parent_reference ---
{
  const result = transformFamily(fixtures.dangling_parent_reference)
  const person = findPerson(result, 30)
  assertEqual(person.confidence, 'low', 'dangling: low confidence')
  assertEqual(result.summary.issues.length, 1, 'dangling: one issue recorded')
}

// --- same_gender_spouse_pair ---
{
  const result = transformFamily(fixtures.same_gender_spouse_pair)
  const anchor = findPerson(result, 40)
  const spouse = findPerson(result, 41)
  assertEqual(anchor.confidence, 'medium', 'same-gender: anchor downgraded to medium')
  assertEqual(spouse.confidence, 'medium', 'same-gender: spouse downgraded to medium')
}

// --- missing_gender_spouse ---
{
  const result = transformFamily(fixtures.missing_gender_spouse)
  const spouse = findPerson(result, 51)
  assertEqual(spouse.confidence, 'medium', 'missing-gender: spouse downgraded to medium')
}

// --- stray_type4_row ---
{
  const result = transformFamily(fixtures.stray_type4_row)
  const person = findPerson(result, 60)
  assertEqual(person.confidence, 'low', 'type4: low confidence')
  assertEqual(result.summary.issues.length, 1, 'type4: one issue recorded')
}

// --- spouse_row_anchored_at_root ---
{
  const result = transformFamily(fixtures.spouse_row_anchored_at_root)
  const person = findPerson(result, 70)
  assertEqual(person.confidence, 'low', 'root-spouse: low confidence')
  assertEqual(result.summary.issues.length, 1, 'root-spouse: one issue recorded')
}

// --- multi_generation ---
{
  const result = transformFamily(fixtures.multi_generation)
  const grandchild = findPerson(result, 84)
  assertEqual(grandchild.fatherOldId, 82, 'multi-gen: grandchild father')
  assertEqual(grandchild.motherOldId, 83, 'multi-gen: grandchild mother')
  assertEqual(grandchild.confidence, 'high', 'multi-gen: grandchild high confidence')
  const child = findPerson(result, 82)
  assertEqual(child.fatherOldId, 80, 'multi-gen: child (as parent in next gen) still has own father set')
  assertEqual(result.summary.low, 0, 'multi-gen: no low-confidence persons')
}

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)

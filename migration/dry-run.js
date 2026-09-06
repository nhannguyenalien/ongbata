/**
 * Read-only dry-run report: transforms an exported copy of the old `members`
 * table into the new schema's shape and reports confidence buckets + issues.
 * Writes NOTHING to Neon or the old database — it only reads the given file
 * and writes a JSON report next to it.
 *
 * Usage:
 *   node migration/dry-run.js path/to/members-export.json
 *
 * The input file must be a JSON array of raw rows from `ftree_v1_4_members`
 * (e.g. `SELECT * FROM ftree_v1_4_members` exported to JSON). See normalize.js
 * for the expected column names — verify those against real data first.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { normalizeOldRow } from './normalize.js'
import { transformFamily } from './transform.js'

const inputPath = process.argv[2]
if (!inputPath) {
  console.error('Usage: node migration/dry-run.js <path-to-exported-members.json>')
  process.exit(1)
}

const rawRows = JSON.parse(readFileSync(inputPath, 'utf8'))
const normalized = rawRows.map(normalizeOldRow)

const byFamily = new Map()
for (const row of normalized) {
  if (!byFamily.has(row.familyId)) byFamily.set(row.familyId, [])
  byFamily.get(row.familyId).push(row)
}

const totals = { total: 0, high: 0, medium: 0, low: 0 }
const allIssues = []
const familyReports = []

for (const [familyId, rows] of byFamily) {
  const result = transformFamily(rows)
  totals.total += result.summary.total
  totals.high += result.summary.high
  totals.medium += result.summary.medium
  totals.low += result.summary.low
  allIssues.push(...result.summary.issues.map((issue) => `[family ${familyId}] ${issue}`))
  familyReports.push({ familyId, ...result })
}

console.log('\n=== Dry-run migration report ===')
console.log(`Families: ${byFamily.size}`)
console.log(
  `Persons: ${totals.total} total — ${totals.high} high, ${totals.medium} medium, ${totals.low} low confidence`
)
console.log(`Issues: ${allIssues.length}`)

const outputPath = inputPath.replace(/\.json$/, '') + '.migration-report.json'
writeFileSync(outputPath, JSON.stringify({ totals, issues: allIssues, families: familyReports }, null, 2))
console.log(`\nFull report written to ${outputPath}.`)
console.log('Nothing was written to Neon or the old database — this is read-only.')

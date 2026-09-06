/**
 * One-off repair for a bug in the already-completed apply.js run: moderator matching
 * only checked email, but the old `moderators` field is mostly old-app *usernames*
 * (often mojibake) — see the "moderators" section of apply.js for the full story.
 * apply.js can't fix this on a rerun (it skips any family that already has a
 * legacy_family_id), so this script targets just the missing family_members rows:
 * for every already-migrated family, resolve moderators with the corrected
 * email+username+mojibake logic and insert whatever's missing. Additive only —
 * never touches persons, spouses, or existing family_members rows.
 *
 * Usage: node --env-file=.dev.vars migration/backfill-moderators.js
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { Client } from 'pg'
import { repairMojibake } from './normalize.js'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  console.error('DATABASE_URL not set. Run with: node --env-file=.dev.vars migration/backfill-moderators.js')
  process.exit(1)
}

const dataDir = process.env.MIGRATION_DATA_DIR || 'migration/data'
const rawUsers = JSON.parse(readFileSync(`${dataDir}/users-export.json`, 'utf8'))
const rawFamilies = JSON.parse(readFileSync(`${dataDir}/families-export.json`, 'utf8'))

const emailToOldId = new Map()
const usernameToOldId = new Map()
for (const u of rawUsers) {
  const email = (u.email || '').trim().toLowerCase()
  if (email) emailToOldId.set(email, u.id)
  const username = repairMojibake((u.username || '').trim()).toLowerCase()
  if (username) usernameToOldId.set(username, u.id)
}

const client = new Client({ connectionString: databaseUrl })
await client.connect()

const familiesRes = await client.query(
  `select id, owner_user_id, legacy_family_id from families where legacy_family_id is not null`
)
const familyByLegacyId = new Map(familiesRes.rows.map((r) => [r.legacy_family_id, r]))

const usersRes = await client.query(`select id, legacy_user_id from users where legacy_user_id is not null`)
const newIdByOldUserId = new Map(usersRes.rows.map((r) => [r.legacy_user_id, r.id]))

const existingRes = await client.query(`select family_id, user_id from family_members where role = 'moderator'`)
const existingModeratorPairs = new Set(existingRes.rows.map((r) => `${r.family_id}:${r.user_id}`))

const report = { inserted: 0, alreadyPresent: 0, skippedOwnerIsModerator: 0, unmatched: [] }

await client.query('begin')
for (const f of rawFamilies) {
  if (!f.moderators) continue
  const family = familyByLegacyId.get(f.id)
  if (!family) continue // family itself wasn't migrated (no valid owner) — nothing to backfill

  const rawTokens = f.moderators.split(',').map((t) => t.trim()).filter(Boolean)
  for (const rawToken of rawTokens) {
    const token = repairMojibake(rawToken).toLowerCase()
    const oldUserId = emailToOldId.get(token) ?? usernameToOldId.get(token)
    const modUserId = oldUserId !== undefined ? newIdByOldUserId.get(oldUserId) : undefined

    if (!modUserId) {
      report.unmatched.push({ familyId: f.id, token: rawToken })
      continue
    }
    if (modUserId === family.owner_user_id) {
      report.skippedOwnerIsModerator++
      continue
    }
    const key = `${family.id}:${modUserId}`
    if (existingModeratorPairs.has(key)) {
      report.alreadyPresent++
      continue
    }
    await client.query(
      `insert into family_members (family_id, user_id, role) values ($1, $2, 'moderator')
       on conflict (family_id, user_id) do nothing`,
      [family.id, modUserId]
    )
    existingModeratorPairs.add(key)
    report.inserted++
  }
}
await client.query('commit')
await client.end()

console.log(`Inserted ${report.inserted} new moderator rows`)
console.log(`Already present: ${report.alreadyPresent}, owner-is-moderator skips: ${report.skippedOwnerIsModerator}, unmatched: ${report.unmatched.length}`)

writeFileSync(`${dataDir}/backfill-moderators-report.json`, JSON.stringify(report, null, 2))
console.log(`Full report written to ${dataDir}/backfill-moderators-report.json`)

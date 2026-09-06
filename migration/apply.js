/**
 * Writes the real old-app data into Neon. Run only after reviewing the dry-run
 * report. Reads from migration/data/*.json (already-exported, read-only copies
 * of the old MySQL tables — this script never touches the old database).
 *
 * Usage: node --env-file=.dev.vars migration/apply.js
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { Client } from 'pg'
import { normalizeOldRow, repairMojibake } from './normalize.js'
import { transformFamily } from './transform.js'
import { randomPasswordHash } from '../lib/auth.js'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  console.error('DATABASE_URL not set. Run with: node --env-file=.dev.vars migration/apply.js')
  process.exit(1)
}

const dataDir = process.env.MIGRATION_DATA_DIR || 'migration/data'
const rawUsers = JSON.parse(readFileSync(`${dataDir}/users-export.json`, 'utf8'))
const rawFamilies = JSON.parse(readFileSync(`${dataDir}/families-export.json`, 'utf8'))
const rawMembers = JSON.parse(readFileSync(`${dataDir}/members-export.json`, 'utf8'))

const report = {
  users: { imported: 0, skippedNoEmail: 0, skippedDuplicateEmail: 0 },
  families: { imported: 0, skippedNoValidOwner: 0 },
  familyMembers: { ownerRows: 0, moderatorRows: 0, unmatchedModerators: [] },
  persons: { imported: 0, genderDefaulted: 0 },
  spouses: { imported: 0 },
  perFamilyIssues: [],
}

const client = new Client({ connectionString: databaseUrl })
await client.connect()

// ---------- users ----------
const userIdMap = new Map() // old int id -> new uuid (whether newly inserted or already-existing)
const seenEmails = new Set()
const userRows = []
report.users.alreadyExisted = 0

const existingRes = await client.query('select id, email from users')
const existingEmailToId = new Map(existingRes.rows.map((r) => [r.email.toLowerCase(), r.id]))

for (const u of rawUsers) {
  const email = (u.email || '').trim().toLowerCase()
  if (!email) {
    report.users.skippedNoEmail++
    continue
  }
  if (seenEmails.has(email)) {
    report.users.skippedDuplicateEmail++
    continue
  }
  seenEmails.add(email)

  const existingId = existingEmailToId.get(email)
  if (existingId) {
    // Account already exists (e.g. someone registered directly on the new site before
    // migration ran). Point old-id references at the real account rather than erroring
    // or creating a duplicate — don't touch its password/display name, it's live data.
    userIdMap.set(u.id, existingId)
    report.users.alreadyExisted++
    continue
  }

  const newId = crypto.randomUUID()
  userIdMap.set(u.id, newId)
  const displayName = repairMojibake(`${u.firstname || ''} ${u.lastname || ''}`.trim()) || email
  const passwordHash = await randomPasswordHash()

  userRows.push([newId, email, passwordHash, displayName, u.level === 6, u.id, u.password || null])
}

console.log(`Inserting ${userRows.length} new users (${report.users.alreadyExisted} already existed)...`)
await client.query('begin')
for (const row of userRows) {
  await client.query(
    `insert into users (id, email, password_hash, display_name, is_admin, legacy_user_id, legacy_password_sha1)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    row
  )
}
await client.query('commit')
report.users.imported = userRows.length
console.log(`  done. skipped: ${report.users.skippedNoEmail} no-email, ${report.users.skippedDuplicateEmail} duplicate-email`)

// ---------- families + family_members ----------
const familyIdMap = new Map() // old int id -> new uuid
const familyOwnerNewId = new Map() // new family uuid -> new owner user uuid (needed later for quota lookups, not stored separately)
report.families.alreadyMigrated = 0

// `moderators` on the old family row is a comma-separated list of old-app *usernames*
// (only sometimes an email — both forms occur in the real data). ~50% of usernames are
// CP1252 mojibake, same as person names, and must be repaired *before* lowercasing:
// lowercasing first mangles the CP1252 byte mapping (verified against the real export:
// repair-then-lowercase matches 391/444 tokens, lowercase-then-repair only matches 339).
const emailToOldId = new Map()
const usernameToOldId = new Map()
for (const u of rawUsers) {
  const email = (u.email || '').trim().toLowerCase()
  if (email) emailToOldId.set(email, u.id)
  const username = repairMojibake((u.username || '').trim()).toLowerCase()
  if (username) usernameToOldId.set(username, u.id)
}

const existingFamiliesRes = await client.query('select id, legacy_family_id from families where legacy_family_id is not null')
const existingLegacyFamilyToId = new Map(existingFamiliesRes.rows.map((r) => [r.legacy_family_id, r.id]))

await client.query('begin')
for (const f of rawFamilies) {
  const ownerNewId = userIdMap.get(f.author)
  if (!f.author || !ownerNewId) {
    report.families.skippedNoValidOwner++
    continue
  }
  if (existingLegacyFamilyToId.has(f.id)) {
    // Already migrated in a previous run of this script — safe to re-run, this family's
    // persons/spouses were already committed, so skip re-processing it entirely.
    familyIdMap.set(f.id, existingLegacyFamilyToId.get(f.id))
    familyOwnerNewId.set(existingLegacyFamilyToId.get(f.id), ownerNewId)
    report.families.alreadyMigrated++
    continue
  }

  const newId = crypto.randomUUID()
  familyIdMap.set(f.id, newId)
  familyOwnerNewId.set(newId, ownerNewId)

  const name = repairMojibake(f.name || '') || `Gia phả #${f.id}`
  const slug = `legacy-${f.id}-${newId.slice(0, 8)}`
  const visibility = f.public === 1 ? 'public' : 'private'

  await client.query(
    `insert into families (id, owner_user_id, name, slug, visibility, legacy_family_id)
     values ($1, $2, $3, $4, $5, $6)`,
    [newId, ownerNewId, name, slug, visibility, f.id]
  )
  await client.query(
    `insert into family_members (family_id, user_id, role) values ($1, $2, 'owner')`,
    [newId, ownerNewId]
  )
  report.familyMembers.ownerRows++

  if (f.moderators) {
    const rawTokens = f.moderators.split(',').map((t) => t.trim()).filter(Boolean)
    for (const rawToken of rawTokens) {
      const token = repairMojibake(rawToken).toLowerCase()
      const oldUserId = emailToOldId.get(token) ?? usernameToOldId.get(token)
      const modUserId = oldUserId !== undefined ? userIdMap.get(oldUserId) : undefined
      if (modUserId && modUserId !== ownerNewId) {
        await client.query(
          `insert into family_members (family_id, user_id, role) values ($1, $2, 'moderator')
           on conflict (family_id, user_id) do nothing`,
          [newId, modUserId]
        )
        report.familyMembers.moderatorRows++
      } else if (!modUserId) {
        report.familyMembers.unmatchedModerators.push({ familyId: f.id, token: rawToken })
      }
    }
  }
}
await client.query('commit')
report.families.imported = familyIdMap.size - report.families.alreadyMigrated
console.log(
  `Families imported: ${report.families.imported} new, ${report.families.alreadyMigrated} already migrated (skipped ${report.families.skippedNoValidOwner} with no valid owner)`
)
console.log(`Family members: ${report.familyMembers.ownerRows} owners, ${report.familyMembers.moderatorRows} moderators, ${report.familyMembers.unmatchedModerators.length} moderator tokens unmatched`)

// ---------- persons + spouses (per family, using the already-tested transform) ----------
const membersByFamily = new Map()
for (const raw of rawMembers) {
  const norm = normalizeOldRow(raw)
  if (!familyIdMap.has(norm.familyId)) continue // family wasn't imported (no valid owner)
  if (!membersByFamily.has(norm.familyId)) membersByFamily.set(norm.familyId, [])
  membersByFamily.get(norm.familyId).push(norm)
}

let processedFamilies = 0
let skippedAlreadyMigrated = 0
for (const [oldFamilyId, members] of membersByFamily) {
  if (existingLegacyFamilyToId.has(oldFamilyId)) {
    skippedAlreadyMigrated++
    continue // persons for this family were already committed in a previous run
  }
  const newFamilyId = familyIdMap.get(oldFamilyId)
  const result = transformFamily(members)

  const personIdMap = new Map() // old member id -> new uuid
  for (const p of result.persons) personIdMap.set(p.oldId, crypto.randomUUID())

  await client.query('begin')
  try {
    // Phase 1: insert every person with no relationships yet. result.persons isn't
    // topologically sorted (a child can come before their father in the array), so
    // setting father_id/mother_id inline here would risk inserting a row that
    // references a not-yet-existing sibling row — insert bare rows first, link after.
    for (const p of result.persons) {
      const newId = personIdMap.get(p.oldId)
      let gender = p.gender
      if (gender !== 'M' && gender !== 'F') {
        gender = 'M'
        report.persons.genderDefaulted++
      }
      await client.query(
        `insert into persons (
           id, family_id, first_name, last_name, gender,
           birth_date_text, death_date_text, is_alive,
           birthplace, deathplace, profession, bio, longitude, latitude,
           legacy_member_id
         ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [
          newId,
          newFamilyId,
          p.firstName || '',
          p.lastName || '',
          gender,
          p.rest.birthDateText,
          p.rest.deathDateText,
          p.rest.isAlive,
          p.rest.birthplace,
          p.rest.deathplace,
          p.rest.profession,
          p.rest.bio,
          p.rest.longitude ? Number(p.rest.longitude) || null : null,
          p.rest.latitude ? Number(p.rest.latitude) || null : null,
          p.oldId,
        ]
      )
      report.persons.imported++
    }

    // Phase 2: now that every person in this family exists, link parents.
    for (const p of result.persons) {
      if (!p.fatherOldId && !p.motherOldId) continue
      await client.query(`update persons set father_id = $1, mother_id = $2 where id = $3`, [
        p.fatherOldId ? personIdMap.get(p.fatherOldId) : null,
        p.motherOldId ? personIdMap.get(p.motherOldId) : null,
        personIdMap.get(p.oldId),
      ])
    }

    for (const s of result.spouses) {
      const a = personIdMap.get(s.personAOldId)
      const b = personIdMap.get(s.personBOldId)
      if (!a || !b) continue
      const [lo, hi] = a < b ? [a, b] : [b, a]
      await client.query(
        `insert into spouses (person_a, person_b, status) values ($1,$2,$3) on conflict do nothing`,
        [lo, hi, s.status]
      )
      report.spouses.imported++
    }

    if (result.summary.low > 0 || result.summary.issues.length > 0) {
      report.perFamilyIssues.push({
        oldFamilyId,
        newFamilyId,
        low: result.summary.low,
        medium: result.summary.medium,
        issues: result.summary.issues,
      })
      await client.query(
        `insert into audit_logs (family_id, action, entity_type, metadata)
         values ($1, 'legacy_import', 'family', $2)`,
        [newFamilyId, JSON.stringify({ confidence: result.summary, source: 'migration/apply.js' })]
      )
    }

    await client.query('commit')
  } catch (err) {
    await client.query('rollback')
    console.error(`FAILED family (old id ${oldFamilyId}):`, err.message)
    report.perFamilyIssues.push({ oldFamilyId, newFamilyId, error: err.message })
  }

  processedFamilies++
  if (processedFamilies % 100 === 0) console.log(`  ...${processedFamilies}/${membersByFamily.size} families processed`)
}

console.log(`Families with persons processed this run: ${processedFamilies} (${skippedAlreadyMigrated} already done in a previous run)`)
console.log(`Persons imported: ${report.persons.imported} (${report.persons.genderDefaulted} had unspecified gender, defaulted to M)`)
console.log(`Spouse pairs imported: ${report.spouses.imported}`)

await client.end()

writeFileSync(`${dataDir}/apply-report.json`, JSON.stringify(report, null, 2))
console.log(`\nFull report written to ${dataDir}/apply-report.json`)

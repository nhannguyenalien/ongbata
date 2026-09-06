# Migrating real data from the old PHP/MySQL app

This is the **only** part of this project that touches the live production system
(`htdocs/giapha.ongbata.vn` and its `giaphadata` MySQL database) — everything
else in this repo is a separate, isolated build. Treat this directory
accordingly: read-only against the old system, and the actual domain cutover
is a separate decision made outside of this tool entirely.

MySQL turned out to be reachable from this same machine (`127.0.0.1`, credentials
in the old app's own `configs/connection.php`), so a real read-only dry run was
done first — see "Verified findings" below. **The old MySQL database is
untouched by any of this** (never written to). Neon, however, **has** been
written to: `apply.js` has run against it — see "Apply run status" below.
The old database and Neon are two separate systems; only the write direction
into Neon has actually happened.

## What's here

- `transform.js` — the core logic. Converts one family's old `members` rows
  (single `parent` + `type` scheme) into the new schema's explicit
  `father_id`/`mother_id`/`spouses`, with a `high`/`medium`/`low` confidence
  rating per person and per spouse pair, plus a flat `issues` list.
- `normalize.js` — maps a raw MySQL row into the shape `transform.js` expects.
  **Verified against the real `giaphadata` database and the old app's PHP
  source on 2026-07-22** (see below) — no longer a guess.
- `dry-run.js` — reads a JSON export, runs the transform per family, prints a
  summary, and writes a full report next to the input file. **Never writes to
  Neon or the old database.**
- `transform.test.js` — 27 assertions against `fixtures/sample-old-data.json`,
  covering: a normal couple+child, a single known parent, remarriage
  (ambiguous which spouse a child belongs to), a dangling `parent` reference,
  same-gender/missing-gender spouse pairs, a stray `type=4` row, a malformed
  spouse row anchored at the tree root, and a 3-generation chain. Run with
  `node migration/transform.test.js`.
- `data/` — gitignored. Real exports and reports land here; never commit them.
- `apply.js` — writes the real export into Neon (users, families, family_members,
  persons, spouses). Safe to rerun: existing users are matched by email and left
  alone, families/persons are matched by `legacy_family_id`/`legacy_member_id`
  and skipped entirely if already present.
- `backfill-moderators.js` — one-off repair script, see "Apply run status" below.
  Not part of the normal apply flow; kept here in case another matching gap in
  the old `moderators` field turns up later.

## Apply run status

`apply.js` **has already been run against the real Neon database** (not just a
dry run) — as of 2026-07-23 it holds 1,704 families, 9,535 persons, and 2,179
users, all carrying `legacy_*` ids. No `apply-report.json` from that run
survives on disk; its exact date/session isn't known, only that the data is
there. Treat Neon as live migrated data, not a sandbox, from here on.

That run had a bug: moderator matching only checked the old row's `email`
column, but the old app's `moderators` field is a comma-separated list that's
mostly **usernames** (matched against real data: 280 of 444 tokens were
usernames, 109 were emails, 53 matched neither). A large fraction of those
usernames are the same CP1252 mojibake as person names, and — same lesson as
the name-repair code — must be repaired **before** lowercasing, not after
(repair-then-lowercase matched 391/444 tokens; lowercase-then-repair, the
naive order, only matched 339/444).

Because `apply.js` skips any family that already has a `legacy_family_id`,
rerunning it can't retroactively fix this. `apply.js` itself has been fixed
for any *future* first-time run, and `backfill-moderators.js` was written and
run once to patch the already-migrated data: for every already-migrated
family it re-resolves `moderators` with the corrected logic and inserts only
the rows that were missing (additive-only, never touches persons/spouses/
existing rows). Result: most `moderators` tokens turned out to be the owner
re-listing themselves (368 of 444) — harmless no-ops either way — so the real
damage was small: **4 genuine moderator relationships** had been silently
dropped and are now inserted (13 → 17 moderator rows total). 58 tokens remain
genuinely unmatched (stray names/phone numbers with no corresponding account)
— see `data/backfill-moderators-report.json` for the full list if this needs
manual review.

## Verified findings (real `giaphadata`, 2026-07-22)

Two of the three original column-encoding guesses in `normalize.js` were
**wrong** — this is exactly why the plan insisted on checking before trusting
it, and why the first dry run against real data was worth doing carefully
instead of rubber-stamping the earlier guesses:

- **`gender`**: confirmed via `partials/tree_new_member.php`'s actual form
  markup — `1 = Female, 2 = Male`. The initial guess had this backwards.
- **`death`**: confirmed via `configs/func.all.php`'s own display logic
  (`!$rs_p['death']` triggers the "đã mất" / RIP badge) — `0 = deceased,
  1 = alive`. Also backwards from the initial guess.
- **`type`**: `1 = child, 2 = current spouse, 3 = ex-spouse, 4 = "insert parent
  above"` — this one was right from the start (also confirmed via the form).
- Real birth/death dates live in `birthdate`/`deathdate` (unix timestamps);
  `birth`, `birthyear`, `deathyear` etc are unused (always empty/0) in this
  dataset.
- **Character encoding**: ~70% of `firstname`/`lastname` values (13,973 of
  19,966) are mojibake from a historical bug that round-tripped correct UTF-8
  through a **Windows-1252** decode+re-encode (confirmed by finding byte 0x85
  showing up as '…', which is CP1252-specific — plain Latin-1 would give a
  control character instead). `normalize.js` now reverses this deterministically
  and applies it repeatedly (a few rows were corrupted twice). Verified against
  the full real dataset: 19,965 of 19,966 names now repair to plausible
  Vietnamese text; the one exception is a pre-existing data issue unrelated to
  this tool — a long free-text note stuffed into a `firstname` field decades
  ago, truncated mid-character by the column's own `VARCHAR(100)` limit, so no
  repair logic can recover what was cut off. Flag it for manual fixup.

### Dry-run result on the full real dataset

```
Families: 964    (of 1,707 total — the rest were created but never populated)
Persons: 19,966 total — 16,568 high confidence (83%), 1,420 medium (7%), 1,978 low (10%)
Issues: 253      (43 dangling parent references, 150 stray type=4 rows, 60 spouse
                  rows malformed at the tree root)
```

83% needing no review at all, on a dataset this size, is a good outcome — but
"1,978 low-confidence + 253 issues" is still real work for a human, not
something to wave through.

## Why confidence levels instead of a fully automatic migration

The old schema can't always tell you which of a person's *multiple* spouses a
given child belongs to — that link was never stored, only "child X has
`parent = Y`" where `Y` is also the anchor for all of Y's spouse rows. Most
families have zero ambiguity (single marriage, straightforward parent chain)
and come out `high` confidence automatically. The rest need a human to look at
the `medium`/`low` rows and the `issues` list before they're trusted.

## Remaining steps before domain cutover

`apply.js` has already run (see "Apply run status" above) — users, families,
family_members, persons, and spouses are live in Neon. What's left is review
and cleanup, not the write itself:

1. **Review the report.** `migration/data/members-export.migration-report.json`
   (gitignored, real customer names — don't share it casually) has every
   person's confidence level, notes, and the full issues list from the
   dry run. Spot-check a sample of `high`-confidence people too, not just the
   flagged ones, and cross-check against what actually landed in Neon.
2. **Plan/quota carryover and the `heritage` cross-tree-linking table** were
   out of scope for this pass and haven't been migrated — same "verify against
   real rows, don't guess" treatment needed before they're touched.
3. **The 1,978 low-confidence persons and 253 transform issues** (dangling
   parent refs, stray `type=4` rows, root-anchored spouse rows) are already in
   Neon as best-effort imports, flagged via `audit_logs` (`action =
   'legacy_import'`) rather than held back — review those rows and decide
   case-by-case whether to correct or leave as-is.
4. **Domain cutover is a separate, explicit decision**, made outside of this
   tool, after 1–3 are done and reviewed with you directly.

/**
 * Maps a raw row from the OLD `ftree_v1_4_members` MySQL table into the shape
 * transform.js expects.
 *
 * Verified against the live `giaphadata` database and the old app's own PHP
 * source (2026-07-22) — not just guessed from docs. Specifically:
 *   - `gender`: 1 = Female, 2 = Male (confirmed via `partials/tree_new_member.php`
 *     form options AND cross-checked against real rows using "Văn"/"Thị"
 *     Vietnamese name-particle conventions). This is the OPPOSITE of the
 *     first guess this file shipped with — do not trust naming intuition here,
 *     trust the form source.
 *   - `death`: 0 = deceased, 1 = alive (confirmed via `configs/func.all.php`:
 *     `!$rs_p['death'] ? show "RIP" badge`). Also inverted from the first guess.
 *   - `type`: 1 = child, 2 = current spouse, 3 = ex-spouse, 4 = "insert parent
 *     above" (confirmed via the same form). type = 0 also occurs (~0.5% of
 *     rows) for parent-less root records not created through that form
 *     (likely an older import path); transform.js already treats any type
 *     not in {2,3,4} as a normal child/root row, so no special-casing needed.
 *   - Real birth/death dates live in `birthdate`/`deathdate` (unix timestamps).
 *     `birth`, `birthyear`, `deathyear` etc are effectively unused/always 0 in
 *     this dataset — don't bother reading them.
 *   - The day/month portion of `deathdate` may represent a **lunar-calendar**
 *     date (the old UI labels it "(AL)" = Am Lich next to it) while the
 *     timestamp itself is a Gregorian instant — so this deliberately does NOT
 *     populate a strict SQL `date` column from it, only a free-text field, to
 *     avoid asserting false Gregorian precision. A human should decide how to
 *     handle lunar dates before those go into `birth_date`/`death_date` proper.
 *   - A meaningful subset of `firstname`/`lastname` values are mojibake from
 *     some historical import that round-tripped correct UTF-8 bytes through a
 *     **Windows-1252** (not plain Latin-1/ISO-8859-1) decode+re-encode — e.g.
 *     stored bytes decode to "Nguyan hau" (with combining-mark artifacts)
 *     where the real name is "Nguyễn hữu". Confirmed by checking byte 0x85,
 *     which shows up as an ellipsis character in the corrupted text — that's
 *     the CP1252 mapping for 0x85; plain Latin-1 would give a control
 *     character (U+0085) instead. `repairMojibake()` reverses this exactly:
 *     map each character back to the CP1252 byte that produced it, then
 *     decode those bytes as UTF-8. If a character isn't producible by any
 *     CP1252 byte (e.g. a real Vietnamese precomposed diacritic — genuine
 *     correct text will be full of these), the string is left untouched
 *     rather than guessed at.
 */

// CP1252 defines different characters than Latin-1 for byte range 0x80-0x9F;
// everything else (0x00-0x7F, 0xA0-0xFF) maps 1:1 to the same code point.
const CP1252_HIGH_BYTES = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85,
  0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a,
  0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92,
  0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c,
  0x017e: 0x9e, 0x0178: 0x9f,
}

function charToCp1252Byte(codePoint) {
  // A handful of 0x80-0x9F bytes (0x81, 0x8D, 0x8F, 0x90, 0x9D) are undefined in the
  // "official" CP1252 table, but the WHATWG encoding spec — what actual browsers'
  // TextDecoder('windows-1252') implements, and almost certainly what produced this
  // corruption in the first place — passes them straight through to the same code
  // point rather than rejecting them. Match that: anything not in the "redefined to a
  // different code point" table above just maps straight through if it fits a byte.
  if (codePoint in CP1252_HIGH_BYTES) return CP1252_HIGH_BYTES[codePoint]
  return codePoint <= 0xff ? codePoint : null
}

function repairMojibakeOnce(str) {
  const codePoints = [...str].map((ch) => ch.codePointAt(0))
  const bytes = codePoints.map(charToCp1252Byte)
  if (bytes.some((b) => b === null)) return str // a code point no CP1252 byte could have produced — genuine text, leave it

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes))
  } catch {
    return str // not valid UTF-8 once reinterpreted — not this kind of mojibake, leave as-is
  }
}

// A small number of rows (~0.02% in the real dataset) were round-tripped through the
// corrupting bug twice. Since repairing already-clean text is a safe no-op, just apply
// it until it stops changing anything (capped so a pathological string can't loop forever).
export function repairMojibake(str) {
  if (!str) return str
  let current = str
  for (let i = 0; i < 4; i++) {
    const next = repairMojibakeOnce(current)
    if (next === current) break
    current = next
  }
  return current
}

function timestampToDateText(unixSeconds) {
  if (!unixSeconds || Number(unixSeconds) <= 0) return null
  return new Date(Number(unixSeconds) * 1000).toISOString().slice(0, 10)
}

export function normalizeOldRow(raw) {
  return {
    id: Number(raw.id),
    parentId: raw.parent ? Number(raw.parent) : 0,
    type: Number(raw.type),
    gender: normalizeGender(raw.gender),
    firstName: repairMojibake(raw.firstname ?? ''),
    lastName: repairMojibake(raw.lastname ?? ''),
    familyId: Number(raw.family),
    isAlive: Number(raw.death) === 1,
    birthDateText: timestampToDateText(raw.birthdate),
    deathDateText: timestampToDateText(raw.deathdate),
    birthplace: repairMojibake(raw.birthplace || null),
    deathplace: repairMojibake(raw.deathplace || null),
    profession: repairMojibake(raw.profession || null),
    bio: repairMojibake(raw.bio || null),
    longitude: raw.longitude || null,
    latitude: raw.latitude || null,
  }
}

function normalizeGender(value) {
  if (value === null || value === undefined || value === '') return null
  const v = String(value).trim()
  if (v === '1') return 'F'
  if (v === '2') return 'M'
  return null // e.g. gender = 0, "unspecified" in the old app
}

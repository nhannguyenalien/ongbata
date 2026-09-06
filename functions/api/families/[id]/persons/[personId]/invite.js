import { getDb } from '../../../../../../lib/db.js'
import { randomToken } from '../../../../../../lib/tokens.js'
import { sendEmail } from '../../../../../../lib/email.js'
import { InviteCreateSchema } from '../../../../../../lib/validation.js'
import { withErrorHandling, readJson, json, requireUser, requireFamilyRole, HttpError } from '../../../../../../lib/http.js'

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const familyId = context.params.id
  const personId = context.params.personId
  const body = InviteCreateSchema.parse(await readJson(context.request))
  const sql = getDb(context.env)

  await requireFamilyRole(sql, familyId, user.id)

  const personRows = await sql`select id, first_name, last_name from persons where id = ${personId} and family_id = ${familyId}`
  if (personRows.length === 0) throw new HttpError('Không tìm thấy người này trong gia phả.', 404)
  const person = personRows[0]

  const familyRows = await sql`select name from families where id = ${familyId}`
  const family = familyRows[0]

  const token = randomToken()
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString()

  await sql`
    insert into invites (family_id, person_id, invited_email, grant_role, token, created_by, expires_at)
    values (${familyId}, ${personId}, ${body.email}, ${body.grantRole ?? null}, ${token}, ${user.id}, ${expiresAt})
  `
  await sql`
    insert into audit_logs (family_id, user_id, action, entity_type, entity_id, metadata)
    values (${familyId}, ${user.id}, 'invite', 'person', ${personId}, ${JSON.stringify({ email: body.email })})
  `

  const origin = new URL(context.request.url).origin
  const claimUrl = `${origin}/claim.html?token=${token}`
  const personName = `${person.last_name} ${person.first_name}`.trim()

  await sendEmail(context.env, {
    to: body.email,
    subject: `Lời mời tham gia gia phả "${family.name}"`,
    html: `
      <p>Bạn được mời liên kết với hồ sơ <strong>${personName}</strong> trong gia phả <strong>${family.name}</strong>.</p>
      <p><a href="${claimUrl}">Nhấn vào đây để xác nhận</a> (liên kết hết hạn sau 7 ngày).</p>
    `,
  })

  return json({ ok: true }, { status: 201 })
})

import { getDb } from '../../../../lib/db.js'
import { withErrorHandling, json } from '../../../../lib/http.js'

export const onRequestGet = withErrorHandling(async (context) => {
  const token = context.params.token
  const sql = getDb(context.env)

  const rows = await sql`
    select i.status, i.invited_email, i.expires_at, f.name as family_name, p.first_name, p.last_name
    from invites i
    join families f on f.id = i.family_id
    left join persons p on p.id = i.person_id
    where i.token = ${token}
  `
  if (rows.length === 0) return json({ error: 'Lời mời không tồn tại.' }, { status: 404 })

  const invite = rows[0]
  const isExpired = invite.status === 'pending' && new Date(invite.expires_at) < new Date()

  return json({
    invite: {
      status: isExpired ? 'expired' : invite.status,
      invitedEmail: invite.invited_email,
      familyName: invite.family_name,
      personName: invite.first_name ? `${invite.last_name} ${invite.first_name}`.trim() : null,
    },
  })
})

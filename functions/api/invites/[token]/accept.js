import { getDb } from '../../../../lib/db.js'
import { withErrorHandling, json, requireUser, HttpError } from '../../../../lib/http.js'

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const token = context.params.token
  const sql = getDb(context.env)

  const rows = await sql`
    select i.id, i.family_id, i.person_id, i.invited_email, i.grant_role, i.status, i.expires_at, i.created_by, f.name as family_name
    from invites i
    join families f on f.id = i.family_id
    where i.token = ${token}
  `
  if (rows.length === 0) throw new HttpError('Lời mời không tồn tại.', 404)
  const invite = rows[0]

  if (invite.status !== 'pending') throw new HttpError('Lời mời đã được sử dụng hoặc thu hồi.', 409)
  if (new Date(invite.expires_at) < new Date()) throw new HttpError('Lời mời đã hết hạn.', 410)
  if (invite.invited_email.toLowerCase() !== user.email.toLowerCase()) {
    throw new HttpError('Bạn cần đăng nhập bằng đúng email được mời để xác nhận.', 403)
  }

  await sql.transaction((tx) => {
    const queries = [
      tx`update invites set status = 'accepted', accepted_by = ${user.id}, accepted_at = now() where id = ${invite.id}`,
    ]
    if (invite.person_id) {
      queries.push(tx`update persons set linked_user_id = ${user.id}, updated_at = now() where id = ${invite.person_id}`)
    }
    if (invite.grant_role) {
      queries.push(tx`
        insert into family_members (family_id, user_id, role)
        values (${invite.family_id}, ${user.id}, ${invite.grant_role})
        on conflict (family_id, user_id) do update set role = excluded.role
      `)
    }
    queries.push(tx`
      insert into notifications (user_id, type, message, family_id, person_id)
      values (${invite.created_by}, 'invite_accepted', ${`${user.displayName} đã tham gia gia phả "${invite.family_name}"`}, ${invite.family_id}, ${invite.person_id})
    `)
    return queries
  })

  await sql`
    insert into audit_logs (family_id, user_id, action, entity_type, entity_id)
    values (${invite.family_id}, ${user.id}, 'accept_invite', 'invite', ${invite.id})
  `

  return json({ ok: true, familyId: invite.family_id })
})

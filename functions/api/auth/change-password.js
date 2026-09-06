import { getDb } from '../../../lib/db.js'
import { verifyPassword, hashPassword, signSession, serializeSessionCookie } from '../../../lib/auth.js'
import { ChangePasswordSchema } from '../../../lib/validation.js'
import { withErrorHandling, readJson, json, requireUser, HttpError } from '../../../lib/http.js'

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const body = ChangePasswordSchema.parse(await readJson(context.request))
  const sql = getDb(context.env)

  const rows = await sql`select password_hash from users where id = ${user.id}`
  const ok = await verifyPassword(body.currentPassword, rows[0].password_hash)
  if (!ok) throw new HttpError('Mật khẩu hiện tại không đúng.', 401)

  const newHash = await hashPassword(body.newPassword)
  const updated = await sql`
    update users
    set password_hash = ${newHash}, token_version = token_version + 1
    where id = ${user.id}
    returning token_version
  `

  const cookieValue = await signSession(
    { userId: user.id, tokenVersion: updated[0].token_version },
    context.env.SESSION_SECRET
  )

  return json({ ok: true }, { headers: { 'Set-Cookie': serializeSessionCookie(cookieValue) } })
})

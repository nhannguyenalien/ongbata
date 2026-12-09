import { getDb } from '../../../lib/db.js'
import { verifyPassword, signSession, serializeSessionCookie } from '../../../lib/auth.js'
import { LoginSchema } from '../../../lib/validation.js'
import { withErrorHandling, readJson, json, HttpError } from '../../../lib/http.js'

export const onRequestPost = withErrorHandling(async (context) => {
  const { request, env } = context
  const body = LoginSchema.parse(await readJson(request))
  const sql = getDb(context)

  const rows = await sql`
    select id, email, display_name, password_hash, token_version
    from users
    where email = ${body.email}
  `
  const user = rows[0]
  const invalidCredentials = () => new HttpError('Email hoặc mật khẩu không đúng.', 401)

  if (!user) throw invalidCredentials()
  const ok = await verifyPassword(body.password, user.password_hash)
  if (!ok) throw invalidCredentials()

  const cookieValue = await signSession({ userId: user.id, tokenVersion: user.token_version }, env.SESSION_SECRET)

  return json(
    { user: { id: user.id, email: user.email, displayName: user.display_name } },
    { headers: { 'Set-Cookie': serializeSessionCookie(cookieValue) } }
  )
})

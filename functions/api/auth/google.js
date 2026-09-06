import { getDb } from '../../../lib/db.js'
import { verifyGoogleIdToken } from '../../../lib/google-auth.js'
import { randomPasswordHash, signSession, serializeSessionCookie } from '../../../lib/auth.js'
import { GoogleLoginSchema } from '../../../lib/validation.js'
import { withErrorHandling, readJson, json, HttpError } from '../../../lib/http.js'

export const onRequestPost = withErrorHandling(async (context) => {
  const body = GoogleLoginSchema.parse(await readJson(context.request))
  const clientId = context.env.GOOGLE_CLIENT_ID
  if (!clientId) throw new HttpError('Đăng nhập Google chưa được cấu hình.', 503)

  const payload = await verifyGoogleIdToken(body.idToken, clientId)
  if (!payload) throw new HttpError('Token Google không hợp lệ.', 401)

  const sql = getDb(context.env)
  const email = payload.email.toLowerCase()

  let userRows = await sql`select id, email, display_name, token_version from users where google_sub = ${payload.sub}`

  if (userRows.length === 0) {
    // No account linked to this Google identity yet — link an existing password account by email, else create fresh.
    const byEmail = await sql`select id from users where email = ${email}`
    if (byEmail.length > 0) {
      userRows = await sql`
        update users set google_sub = ${payload.sub}
        where id = ${byEmail[0].id}
        returning id, email, display_name, token_version
      `
    } else {
      const passwordHash = await randomPasswordHash()
      userRows = await sql`
        insert into users (email, password_hash, display_name, google_sub)
        values (${email}, ${passwordHash}, ${payload.name || email}, ${payload.sub})
        returning id, email, display_name, token_version
      `
    }
  }

  const user = userRows[0]
  const cookieValue = await signSession({ userId: user.id, tokenVersion: user.token_version }, context.env.SESSION_SECRET)

  return json(
    { user: { id: user.id, email: user.email, displayName: user.display_name } },
    { headers: { 'Set-Cookie': serializeSessionCookie(cookieValue) } }
  )
})

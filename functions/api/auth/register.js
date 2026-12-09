import { getDb } from '../../../lib/db.js'
import { hashPassword, signSession, serializeSessionCookie } from '../../../lib/auth.js'
import { RegisterSchema } from '../../../lib/validation.js'
import { withErrorHandling, readJson, json, HttpError } from '../../../lib/http.js'

export const onRequestPost = withErrorHandling(async (context) => {
  const { request, env } = context
  const body = RegisterSchema.parse(await readJson(request))
  const sql = getDb(context)

  const existing = await sql`select id from users where email = ${body.email}`
  if (existing.length > 0) throw new HttpError('Email đã được sử dụng.', 409)

  const passwordHash = await hashPassword(body.password)
  const rows = await sql`
    insert into users (email, password_hash, display_name)
    values (${body.email}, ${passwordHash}, ${body.displayName})
    returning id, email, display_name, token_version
  `
  const user = rows[0]
  const cookieValue = await signSession({ userId: user.id, tokenVersion: user.token_version }, env.SESSION_SECRET)

  return json(
    { user: { id: user.id, email: user.email, displayName: user.display_name } },
    { status: 201, headers: { 'Set-Cookie': serializeSessionCookie(cookieValue) } }
  )
})

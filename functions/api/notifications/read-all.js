import { getDb } from '../../../lib/db.js'
import { withErrorHandling, json, requireUser } from '../../../lib/http.js'

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const sql = getDb(context.env)

  await sql`update notifications set is_read = true where user_id = ${user.id} and is_read = false`

  return json({ ok: true })
})

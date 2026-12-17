import { canViewHeritage } from '../../../lib/heritage.js'
import { getDb } from '../../../lib/db.js'
import { UpdateProfileSchema } from '../../../lib/validation.js'
import { withErrorHandling, readJson, json, requireUser } from '../../../lib/http.js'

export const onRequestGet = withErrorHandling(async (context) => {
  const user = requireUser(context)
  return json({ user: { ...user, canViewHeritage: canViewHeritage(user) } }, {
    headers: { 'Cache-Control': 'private, no-store' },
  })
})

export const onRequestPatch = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const body = UpdateProfileSchema.parse(await readJson(context.request))
  const sql = getDb(context)

  const rows = await sql`
    update users set display_name = ${body.displayName}
    where id = ${user.id}
    returning id, email, display_name
  `
  const updated = rows[0]
  return json({ user: { id: updated.id, email: updated.email, displayName: updated.display_name } })
})

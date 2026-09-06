import { serializeLogoutCookie } from '../../../lib/auth.js'
import { withErrorHandling, json } from '../../../lib/http.js'

export const onRequestPost = withErrorHandling(async () => {
  return json({ ok: true }, { headers: { 'Set-Cookie': serializeLogoutCookie() } })
})

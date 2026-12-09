import { closeRequestDb, getDb } from '../../lib/db.js'
import { verifySession, parseCookies, SESSION_COOKIE } from '../../lib/auth.js'
import { errorResponse, withErrorHandling } from '../../lib/http.js'

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'DELETE', 'PUT'])

export const onRequest = withErrorHandling(async (context) => {
  try {
    return await authenticate(context)
  } finally {
    await closeRequestDb(context)
  }
})

async function authenticate(context) {
  const { request, env, next } = context
  context.data.user = null

  if (MUTATING_METHODS.has(request.method)) {
    const origin = request.headers.get('Origin')
    if (origin) {
      const requestHost = new URL(request.url).host
      const originHost = new URL(origin).host
      if (originHost !== requestHost) return errorResponse('Yêu cầu không hợp lệ (Origin).', 403)
    }
  }

  const cookies = parseCookies(request)
  const session = await verifySession(cookies[SESSION_COOKIE], env.SESSION_SECRET)

  if (session?.userId) {
    const sql = getDb(context)
    const rows = await sql`
      select id, email, display_name, token_version, plan_id, subscription_status, is_admin
      from users
      where id = ${session.userId}
    `
    const user = rows[0]
    if (user && user.token_version === session.tokenVersion) {
      context.data.user = {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        tokenVersion: user.token_version,
        planId: user.plan_id,
        subscriptionStatus: user.subscription_status,
        isAdmin: user.is_admin,
      }
    }
  }

  return next()
}

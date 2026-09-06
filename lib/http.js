export class HttpError extends Error {
  constructor(message, status = 400, details) {
    super(message)
    this.status = status
    this.details = details
  }
}

export function json(data, init = {}) {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
  })
}

export function errorResponse(message, status = 400, details) {
  return json({ error: message, details }, { status })
}

export function requireUser(context) {
  const user = context.data?.user
  if (!user) throw new HttpError('Chưa đăng nhập.', 401)
  return user
}

export function requireAdmin(context) {
  const user = requireUser(context)
  if (!user.isAdmin) throw new HttpError('Không có quyền quản trị.', 403)
  return user
}

export async function getFamilyRole(sql, familyId, userId) {
  const rows = await sql`select role from family_members where family_id = ${familyId} and user_id = ${userId}`
  return rows[0]?.role ?? null
}

export async function requireFamilyRole(sql, familyId, userId, roles = ['owner', 'moderator']) {
  const role = await getFamilyRole(sql, familyId, userId)
  if (!role || !roles.includes(role)) throw new HttpError('Không có quyền truy cập.', 403)
  return role
}

export function withErrorHandling(handler) {
  return async (context) => {
    try {
      return await handler(context)
    } catch (err) {
      if (err instanceof HttpError) return errorResponse(err.message, err.status, err.details)
      if (err?.name === 'ZodError') return errorResponse('Dữ liệu không hợp lệ.', 400, err.issues)
      console.error(err)
      return errorResponse('Lỗi máy chủ.', 500)
    }
  }
}

export async function readJson(request) {
  try {
    return await request.json()
  } catch {
    throw new HttpError('Nội dung yêu cầu không hợp lệ (JSON).', 400)
  }
}

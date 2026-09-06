import { verifyPassword } from './auth.js'
import { getFamilyRole, HttpError } from './http.js'

/**
 * Authorize read access to a family's data (tree, photos, ...).
 * Throws HttpError(403) if not allowed.
 */
export async function authorizeFamilyRead(sql, family, user, viewPassword) {
  if (family.visibility === 'public' || family.visibility === 'unlisted') return
  if (user) {
    const role = await getFamilyRole(sql, family.id, user.id)
    if (role) return
  }
  if (family.visibility === 'password_protected' && family.view_password_hash && viewPassword) {
    const ok = await verifyPassword(viewPassword, family.view_password_hash)
    if (ok) return
  }
  throw new HttpError('Không có quyền xem gia phả này.', 403)
}

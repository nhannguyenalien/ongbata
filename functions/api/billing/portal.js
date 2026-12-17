import { getWhopPortalUrl } from '../../../lib/whop.js'
import { withErrorHandling, json, requireUser, HttpError } from '../../../lib/http.js'

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  if (user.planId === 'free') {
    throw new HttpError('Bạn chưa có gói trả phí nào để quản lý.', 400)
  }

  return json({ url: getWhopPortalUrl(context.env) })
})

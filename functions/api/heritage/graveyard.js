import { getDb } from '../../../lib/db.js'
import {
  buildHeritageModel,
  canViewHeritage,
  HERITAGE_TEMPLATES,
  isPrivateClientOwner,
  isPrivateSite,
} from '../../../lib/heritage.js'
import { HttpError, json, withErrorHandling } from '../../../lib/http.js'

const privateResponse = { headers: { 'Cache-Control': 'private, no-store' } }

export const onRequestGet = withErrorHandling(async (context) => {
  const query = new URL(context.request.url).searchParams
  const requestedSite = query.get('site') || 'temple'
  const site = Object.hasOwn(HERITAGE_TEMPLATES, requestedSite) ? requestedSite : 'temple'
  const requestedFamilyId = query.get('family') || null
  const isLegacyClanPlotShare = query.get('share') === 'clan-plot' && site === 'clan-plot'
  const isShare = query.get('share') === '1' || isLegacyClanPlotShare
  const demoClan = isShare ? (query.get('demoClan') || '').trim().slice(0, 60) : ''

  const user = context.data?.user || null
  const hasPrivateDesigns = isPrivateClientOwner(user)

  if (isPrivateSite(site) && !hasPrivateDesigns && !isLegacyClanPlotShare) {
    throw new HttpError('Thiết kế 3D riêng này không thuộc tài khoản của bạn.', 403)
  }

  const sql = getDb(context)

  let families = []
  let activeFamily = null

  if (user && canViewHeritage(user)) {
    families = await sql`
      select f.id, f.name, f.visibility, fm.role
      from families f
      join family_members fm on fm.family_id = f.id
      where fm.user_id = ${user.id}
      order by f.created_at desc
    `
    if (requestedFamilyId) {
      activeFamily = families.find((f) => f.id === requestedFamilyId) || null
    }
    if (!activeFamily && !isShare && families.length > 0) {
      activeFamily = families[0]
    }
  }

  // Allow public / unlisted family access when opened via a share link.
  if (!activeFamily && requestedFamilyId) {
    const rows = await sql`
      select id, name, visibility
      from families
      where id = ${requestedFamilyId}
        and visibility in ('public', 'unlisted')
      limit 1
    `
    if (rows.length > 0) {
      activeFamily = rows[0]
    }
  }

  if (!user && !isShare) {
    throw new HttpError('Vui lòng đăng nhập để xem không gian 3D.', 401)
  }

  let memberCount = 0
  if (activeFamily) {
    const countRows = await sql`select count(*)::int as count from persons where family_id = ${activeFamily.id}`
    memberCount = countRows[0]?.count || 0
  }

  const baseModel = buildHeritageModel({
    site,
    familyName: activeFamily?.name || demoClan || null,
  })
  const dynamicSlotCount =
    site === 'temple'
      ? Math.min(1000, Math.max(baseModel.slotCount, memberCount))
      : site === 'standard-plot' || site === 'grand-plot'
        ? Math.min(200, Math.max(baseModel.slotCount, memberCount))
        : baseModel.slotCount

  const model = {
    ...baseModel,
    slotCount: dynamicSlotCount,
    memberCount,
  }

  return json(
    {
      ...model,
      familyId: activeFamily?.id || null,
      familyName: activeFamily?.name || null,
      hasPrivateDesigns,
      families: families.map((f) => ({ id: f.id, name: f.name, visibility: f.visibility })),
    },
    privateResponse
  )
})

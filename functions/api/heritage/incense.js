import { withErrorHandling, json, HttpError } from '../../../lib/http.js'

const ALLOWED_SITES = new Set(['original', 'clan-plot'])
const MAX_TRIBUTES = 50
const storeKey = (site) => `heritage-incense/${site}.json`

async function readStore(bucket, site) {
  if (!bucket) return { totalCount: 0, tributes: [] }
  try {
    const data = await (await bucket.get(storeKey(site)))?.json()
    if (data && Array.isArray(data.tributes)) {
      return { totalCount: Number(data.totalCount) || data.tributes.length, tributes: data.tributes }
    }
  } catch {}
  return { totalCount: 0, tributes: [] }
}

export const onRequestGet = withErrorHandling(async (context) => {
  const site = new URL(context.request.url).searchParams.get('site') || 'clan-plot'
  if (!ALLOWED_SITES.has(site)) throw new HttpError('Khu mộ không hợp lệ.', 400)
  const data = await readStore(context.env.PHOTOS, site)
  return json(data, { headers: { 'Cache-Control': 'no-store' } })
})

export const onRequestPost = withErrorHandling(async (context) => {
  const bucket = context.env.PHOTOS
  const body = await context.request.json().catch(() => {
    throw new HttpError('Dữ liệu không hợp lệ.', 400)
  })
  const site = ALLOWED_SITES.has(body?.site) ? body.site : 'clan-plot'
  const graveId = body?.graveId != null && String(body.graveId).trim() !== '' ? String(body.graveId).slice(0, 32) : null
  const graveLabel = typeof body?.graveLabel === 'string' ? body.graveLabel.trim().slice(0, 120) : 'bình phong tổ tiên'
  const senderName = typeof body?.senderName === 'string' ? body.senderName.trim().slice(0, 80) : ''
  const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 240) : ''

  const current = await readStore(bucket, site)
  const tribute = {
    id: crypto.randomUUID(),
    site,
    graveId,
    graveLabel,
    senderName: senderName || 'Con cháu trong họ',
    message,
    createdAt: new Date().toISOString(),
  }

  const next = {
    totalCount: current.totalCount + 1,
    tributes: [tribute, ...current.tributes].slice(0, MAX_TRIBUTES),
  }

  if (bucket) {
    await bucket.put(storeKey(site), JSON.stringify(next))
  }

  return json({ tribute, ...next }, { status: 201 })
})

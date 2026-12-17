import { z } from 'zod'
import { canViewHeritage } from '../../../lib/heritage.js'
import { HttpError, json, requireUser, withErrorHandling } from '../../../lib/http.js'

const prefix = 'heritage-feedback/clan-plot/'
const noStore = { 'Cache-Control': 'private, no-store' }
const feedbackSchema = z.object({
  topic: z.enum(['model', 'history', 'experience', 'other']),
  message: z.string().trim().min(5).max(1500),
})

async function readFeedback(request) {
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json' || !request.body) {
    throw new HttpError('Dữ liệu yêu cầu không hợp lệ.', 400)
  }
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let body = ''
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 10_000) {
        await reader.cancel()
        throw new HttpError('Nội dung góp ý quá dài.', 413)
      }
      body += decoder.decode(value, { stream: true })
    }
  } finally {
    reader.releaseLock()
  }
  try {
    return feedbackSchema.parse(JSON.parse(body + decoder.decode()))
  } catch {
    throw new HttpError('Nội dung góp ý hoặc chủ đề không hợp lệ.', 400)
  }
}

export const onRequestPost = withErrorHandling(async ({ env, request }) => {
  const feedback = await readFeedback(request)
  const now = Date.now()
  const newestFirst = String(9_999_999_999_999 - now).padStart(13, '0')
  await env.PHOTOS.put(prefix + newestFirst + '-' + crypto.randomUUID(), JSON.stringify({
    ...feedback,
    createdAt: new Date(now).toISOString(),
  }), {
    httpMetadata: { contentType: 'application/json' },
  })
  return json({ sent: true }, { status: 201, headers: noStore })
})

export const onRequestGet = withErrorHandling(async (context) => {
  if (!canViewHeritage(requireUser(context))) throw new HttpError('Không có quyền truy cập.', 403)
  const bucket = context.env.PHOTOS
  const cursor = new URL(context.request.url).searchParams.get('cursor') || undefined
  const page = await bucket.list({ prefix, cursor, limit: 25 })
  const entries = await Promise.all(page.objects.map(async ({ key }) => {
    const object = await bucket.get(key)
    return object ? object.json() : null
  }))
  return json({
    entries: entries.filter(Boolean),
    cursor: page.truncated ? page.cursor : null,
  }, { headers: noStore })
})

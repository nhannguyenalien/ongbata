import { getDb } from '../../lib/db.js'
import { canViewHeritage } from '../../lib/heritage.js'
import { HttpError, json, requireFamilyRole, requireUser, withErrorHandling } from '../../lib/http.js'
import { memberRows } from './heritage/grave-members.js'
import { contributionPoint, maxMediaBytes } from '../../lib/contributions.js'

const noStore = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const entryId = /^\d{13}-[0-9a-f-]{36}$/
const mediaExtension = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'image/heic': 'heic', 'image/heif': 'heif', 'image/gif': 'gif',
  'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm',
  'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/webm': 'webm', 'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-m4a': 'm4a',
}
const inviteKey = (token) => 'contributions/invites/' + token
const inboxPrefix = (scope) => 'contributions/inbox/' + scope + '/'
const fileKey = (scope, id) => 'contributions/media/' + scope + '/' + id

function reply(payload, status = 200) {
  return json(payload, { status, headers: noStore })
}

async function readObject(bucket, key) {
  return (await bucket.get(key))?.json()
}

async function requireInbox(context, scope) {
  const user = requireUser(context)
  if (scope === 'clan-plot' && canViewHeritage(user)) return user
  if (!uuid.test(scope)) throw new HttpError('Không có quyền truy cập.', 403)
  await requireFamilyRole(getDb(context), scope, user.id)
}

async function resolveTarget(bucket, params) {
  const proposal = params.get('mode') === 'grave-member'
  const token = params.get('invite')
  if (proposal && (token !== null || !/^grave-/.test(params.get('point') ?? ''))) {
    throw new HttpError('Hãy chọn mộ để gửi đề xuất.', 400)
  }
  if (token !== null) {
    const invite = uuid.test(token) && await readObject(bucket, inviteKey(token))
    if (!invite || invite.expiresAt <= Date.now()) throw new HttpError('Liên kết đã hết hạn hoặc đã được thu hồi. Hãy xin người phụ trách gửi liên kết mới.', 404)
    return { scope: invite.scope, person: invite.person, label: invite.label }
  }
  const point = params.get('point') ?? 'overview'
  const label = contributionPoint(point)
  if (params.get('site') !== 'clan-plot' || !label) throw new HttpError('Không tìm thấy nơi nhận tư liệu.', 404)
  return { scope: 'clan-plot', point, label, ...(proposal && { kind: 'grave-member' }) }
}

async function readLimited(request, limit) {
  const tooLarge = () => new HttpError(
    limit > maxMediaBytes ? 'Tệp quá lớn. Hãy chọn tệp tối đa 20 MB.' : 'Nội dung yêu cầu quá dài.',
    413,
  )
  if (Number(request.headers.get('Content-Length')) > limit) throw tooLarge()
  const reader = request.body?.getReader()
  if (!reader) throw new HttpError('Thiếu nội dung gửi.', 400)
  const chunks = []
  let count = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      count += value.byteLength
      if (count > limit) {
        await reader.cancel()
        throw tooLarge()
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  return new Response(new Blob(chunks), { headers: { 'Content-Type': request.headers.get('Content-Type') || '' } })
}

async function submit(context, bucket, query) {
  const target = await resolveTarget(bucket, query)
  if (context.request.headers.get('Content-Type')?.split(';')[0] !== 'multipart/form-data') {
    throw new HttpError('Định dạng gửi tư liệu không hợp lệ.', 400)
  }
  const proposal = target.kind === 'grave-member'
  const body = await readLimited(context.request, proposal ? 16384 : maxMediaBytes + 32768)
  const form = await body.formData().catch(() => { throw new HttpError('Không đọc được nội dung gửi.', 400) })
  const text = String(form.get('message') ?? '').trim()
  const sender = String(form.get('sender') ?? '').trim()
  const value = form.get('media')
  const file = value instanceof File && value.size ? value : null
  const proposedName = form.get('proposedName')
  const name = typeof proposedName === 'string' ? proposedName.trim() : ''
  const family = String(form.get('proposedFamily') ?? '').trim()
  if (proposal && (name.length < 2 || name.length > 100 || family.length > 100 || file)) {
    throw new HttpError('Hãy nhập họ tên người được đề xuất.', 400)
  }
  if (text.length > 3000 || sender.length > 100 || (!proposal && !text && !file)) {
    throw new HttpError('Hãy nhập lời nhắn hoặc chọn một tệp.', 400)
  }
  if (file && (!Object.hasOwn(mediaExtension, file.type) || file.size > maxMediaBytes)) {
    throw new HttpError('Hãy chọn ảnh, ghi âm hoặc video được hỗ trợ, tối đa 20 MB.', 400)
  }
  const now = Date.now()
  const id = String(9_999_999_999_999 - now) + '-' + crypto.randomUUID()
  const key = fileKey(target.scope, id)
  const entry = {
    id, ...target, sender, text, createdAt: new Date(now).toISOString(), status: 'pending',
    ...(proposal && { proposedName: name, proposedFamily: family }),
    media: file ? { type: file.type, size: file.size } : null,
  }
  if (file) await bucket.put(key, file)
  try {
    await bucket.put(inboxPrefix(target.scope) + id, JSON.stringify(entry))
  } catch (error) {
    if (file) await bucket.delete(key)
    throw error
  }
  return reply({ sent: true }, 201)
}

export const onRequestGet = withErrorHandling(async (context) => {
  const query = new URL(context.request.url).searchParams
  const bucket = context.env.PHOTOS
  const scope = query.get('inbox')
  if (!scope) {
    const { label, kind } = await resolveTarget(bucket, query)
    return reply({ label, kind })
  }
  await requireInbox(context, scope)
  if (query.has('attachment')) {
    const id = query.get('attachment')
    if (!entryId.test(id)) throw new HttpError('Không tìm thấy tệp.', 404)
    const entry = await readObject(bucket, inboxPrefix(scope) + id)
    const file = entry?.media && await bucket.get(fileKey(scope, id))
    if (!file) throw new HttpError('Không tìm thấy tệp.', 404)
    return new Response(file.body, { headers: {
      ...noStore,
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="tu-lieu.' + mediaExtension[entry.media.type] + '"',
      'X-Content-Type-Options': 'nosniff',
    } })
  }
  const page = await bucket.list({ prefix: inboxPrefix(scope), cursor: query.get('cursor') || undefined, limit: 30 })
  const entries = await Promise.all(page.objects.map(({ key }) => readObject(bucket, key)))
  return reply({ entries: entries.filter(Boolean), cursor: page.truncated ? page.cursor : null })
})

export const onRequestPost = withErrorHandling(async (context) => {
  const query = new URL(context.request.url).searchParams
  const bucket = context.env.PHOTOS
  const scope = query.get('inbox')
  if (!scope) return submit(context, bucket, query)
  const user = await requireInbox(context, scope)
  const request = await readLimited(context.request, 4096)
  const body = await request.json().catch(() => { throw new HttpError('Yêu cầu không hợp lệ.', 400) })
  if (body?.action === 'invite' && uuid.test(scope) && uuid.test(body.person)) {
    const sql = getDb(context)
    const [person] = await sql`select first_name, last_name from persons where id = ${body.person} and family_id = ${scope}`
    if (!person) throw new HttpError('Không tìm thấy hồ sơ trong gia phả.', 404)
    const token = crypto.randomUUID()
    const expiresAt = Date.now() + 30 * 86400_000
    const label = [person.last_name, person.first_name].filter(Boolean).join(' ') || 'Người thân'
    await bucket.put(inviteKey(token), JSON.stringify({ scope, person: body.person, label, expiresAt }))
    return reply({ token, expiresAt }, 201)
  }
  if (body?.action === 'revoke' && uuid.test(body.token)) {
    const key = inviteKey(body.token)
    const invite = await readObject(bucket, key)
    if (invite?.scope !== scope) throw new HttpError('Không tìm thấy liên kết.', 404)
    await bucket.delete(key)
    return reply({ ok: true })
  }
  if (body?.action === 'approve-grave-member' && scope === 'clan-plot' && entryId.test(body.id) && uuid.test(body.personId)) {
    const key = inboxPrefix(scope) + body.id
    const entry = await readObject(bucket, key)
    if (entry?.kind !== 'grave-member' || !entry.point?.startsWith('grave-') || !contributionPoint(entry.point)) {
      throw new HttpError('Không tìm thấy đề xuất.', 404)
    }
    if (entry.status !== 'pending') throw new HttpError('Đề xuất này đã được xử lý. Hãy tải lại hộp thư.', 409)
    const [person] = await memberRows(getDb(context), user.id, [body.personId], null)
    if (!person) throw new HttpError('Không tìm thấy người này trong gia phả của tài khoản.', 404)
    const grave = Number(entry.point.slice(6))
    const linkKey = `heritage-grave-members/${user.id}/clan-plot/${grave}`
    const conflict = () => new HttpError('Mộ đã gắn với người khác. Mở khu mộ 3D để kiểm tra liên kết trước.', 409)
    const current = await readObject(bucket, linkKey)
    if (current && current.personId !== person.id) throw conflict()
    if (!current && !await bucket.put(linkKey, JSON.stringify({ personId: person.id }), { onlyIf: { etagDoesNotMatch: '*' } })) {
      throw conflict()
    }
    await bucket.put(key, JSON.stringify({ ...entry, status: 'kept', approvedName: person.name }))
    return reply({ ok: true, approvedName: person.name })
  }
  if (body?.action === 'review' && entryId.test(body.id) && ['pending', 'kept', 'dismissed'].includes(body.status)) {
    const key = inboxPrefix(scope) + body.id
    const entry = await readObject(bucket, key)
    if (!entry) throw new HttpError('Không tìm thấy tư liệu.', 404)
    if (entry.kind === 'grave-member' && (entry.status !== 'pending' || body.status !== 'dismissed')) {
      throw new HttpError('Đề xuất chỉ có thể bỏ qua khi đang chờ duyệt.', 409)
    }
    await bucket.put(key, JSON.stringify({ ...entry, status: body.status }))
    return reply({ ok: true })
  }
  throw new HttpError('Yêu cầu không hợp lệ.', 400)
})

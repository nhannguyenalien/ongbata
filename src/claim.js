import '@tabler/core/dist/css/tabler.min.css'
import './style.css'
import { apiFetch, ApiError } from './lib/api.js'

const token = new URL(window.location.href).searchParams.get('token')
const loadingEl = document.getElementById('claim-loading')
const contentEl = document.getElementById('claim-content')

function show(html) {
  loadingEl.classList.add('d-none')
  contentEl.classList.remove('d-none')
  contentEl.innerHTML = html
}

const STATUS_MESSAGES = {
  expired: 'Lời mời này đã hết hạn.',
  accepted: 'Lời mời này đã được sử dụng.',
  revoked: 'Lời mời này đã bị thu hồi.',
}

async function init() {
  if (!token) {
    show('<div class="alert alert-danger">Thiếu mã lời mời.</div>')
    return
  }

  let invite
  try {
    ;({ invite } = await apiFetch(`/api/invites/${token}`))
  } catch (err) {
    show(`<div class="alert alert-danger">${err instanceof ApiError ? err.message : 'Không tải được lời mời.'}</div>`)
    return
  }

  if (invite.status !== 'pending') {
    show(`<div class="alert alert-warning">${STATUS_MESSAGES[invite.status] || 'Lời mời không còn hiệu lực.'}</div>`)
    return
  }

  const introHtml = `
    <h2 class="card-title mb-3">Lời mời tham gia</h2>
    <p>Bạn được mời liên kết với hồ sơ <strong>${invite.personName || ''}</strong> trong gia phả <strong>${invite.familyName}</strong>.</p>
  `

  let me = null
  try {
    ;({ user: me } = await apiFetch('/api/auth/me'))
  } catch {
    // not logged in
  }

  const nextUrl = `/claim.html?token=${token}`

  if (!me) {
    show(`
      ${introHtml}
      <p class="text-secondary">Đăng nhập hoặc đăng ký bằng email <strong>${invite.invitedEmail}</strong> để xác nhận.</p>
      <div class="d-flex gap-2 justify-content-center">
        <a class="btn btn-primary" href="/?email=${encodeURIComponent(invite.invitedEmail)}&next=${encodeURIComponent(nextUrl)}">Đăng nhập</a>
        <a class="btn btn-outline-primary" href="/register.html?email=${encodeURIComponent(invite.invitedEmail)}&next=${encodeURIComponent(nextUrl)}">Đăng ký</a>
      </div>
    `)
    return
  }

  if (me.email.toLowerCase() !== invite.invitedEmail.toLowerCase()) {
    show(`
      ${introHtml}
      <div class="alert alert-warning">Bạn đang đăng nhập bằng <strong>${me.email}</strong>, khác với email được mời (<strong>${invite.invitedEmail}</strong>).</div>
      <button id="logout-btn" type="button" class="btn btn-outline-secondary">Đăng xuất để đổi tài khoản</button>
    `)
    document.getElementById('logout-btn').addEventListener('click', async () => {
      await apiFetch('/api/auth/logout', { method: 'POST' })
      window.location.reload()
    })
    return
  }

  show(`
    ${introHtml}
    <div id="accept-error" class="alert alert-danger d-none" role="alert"></div>
    <button id="accept-btn" type="button" class="btn btn-primary">Xác nhận tham gia</button>
  `)
  document.getElementById('accept-btn').addEventListener('click', async () => {
    const errorEl = document.getElementById('accept-error')
    errorEl.classList.add('d-none')
    try {
      const { familyId } = await apiFetch(`/api/invites/${token}/accept`, { method: 'POST' })
      window.location.href = `/tree.html?family=${familyId}`
    } catch (err) {
      errorEl.textContent = err instanceof ApiError ? err.message : 'Xác nhận thất bại.'
      errorEl.classList.remove('d-none')
    }
  })
}

init()

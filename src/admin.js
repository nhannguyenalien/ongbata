import '@tabler/core/dist/css/tabler.min.css'
import './style.css'
import { mountAppShell } from './lib/shell.js'
import { apiFetch, ApiError } from './lib/api.js'

const errorEl = document.getElementById('admin-error')
const statsRow = document.getElementById('stats-row')
const usersBody = document.getElementById('users-tbody')
const familiesBody = document.getElementById('families-tbody')
const designRequestsBody = document.getElementById('design-requests-tbody')

function showError(err) {
  errorEl.textContent = err instanceof ApiError ? err.message : 'Đã xảy ra lỗi.'
  errorEl.classList.remove('d-none')
}

function statCard(label, value) {
  return `
    <div class="col-sm-6 col-lg-3">
      <div class="card card-sm">
        <div class="card-body">
          <div class="text-secondary">${label}</div>
          <div class="h1 mb-0">${value}</div>
        </div>
      </div>
    </div>`
}

async function loadStats(plans) {
  const stats = await apiFetch('/api/admin/stats')
  const planLabels = Object.entries(stats.planBreakdown)
    .map(([planId, count]) => `${plans.find((p) => p.id === planId)?.name || planId}: ${count}`)
    .join(' · ')

  statsRow.innerHTML = [
    statCard('Người dùng', stats.totalUsers),
    statCard('Gia phả', stats.totalFamilies),
    statCard('Tổng số người', stats.totalPersons),
    statCard('Theo gói', planLabels || '—'),
  ].join('')
}

async function loadUsers(plans) {
  const { users } = await apiFetch('/api/admin/users')
  const planOptions = plans.map((p) => `<option value="${p.id}">${p.name}</option>`).join('')

  usersBody.innerHTML = users
    .map(
      (u) => `
    <tr data-user-id="${u.id}">
      <td>${u.email}</td>
      <td>${u.displayName}</td>
      <td><select class="form-select form-select-sm plan-select">${planOptions}</select></td>
      <td>${u.subscriptionStatus || '—'}</td>
      <td>${new Date(u.createdAt).toLocaleDateString('vi-VN')}</td>
      <td><input type="checkbox" class="form-check-input admin-toggle" ${u.isAdmin ? 'checked' : ''} /></td>
      <td><span class="save-status text-secondary small"></span></td>
    </tr>`
    )
    .join('')

  usersBody.querySelectorAll('tr').forEach((row) => {
    const userId = row.dataset.userId
    const user = users.find((u) => u.id === userId)
    row.querySelector('.plan-select').value = user.planId

    async function save(patch) {
      const status = row.querySelector('.save-status')
      status.textContent = 'Đang lưu…'
      try {
        await apiFetch(`/api/admin/users/${userId}`, { method: 'PATCH', body: JSON.stringify(patch) })
        status.textContent = 'Đã lưu.'
      } catch (err) {
        status.textContent = err instanceof ApiError ? err.message : 'Lỗi.'
      }
    }

    row.querySelector('.plan-select').addEventListener('change', (e) => save({ planId: e.target.value }))
    row.querySelector('.admin-toggle').addEventListener('change', (e) => save({ isAdmin: e.target.checked }))
  })
}

async function loadFamilies() {
  const { families } = await apiFetch('/api/admin/families')

  familiesBody.innerHTML = families
    .map(
      (f) => `
    <tr>
      <td>${f.name}</td>
      <td>${f.ownerEmail}</td>
      <td>${f.personCount}</td>
      <td>${f.visibility}</td>
      <td>${new Date(f.createdAt).toLocaleDateString('vi-VN')}</td>
    </tr>`
    )
    .join('')
}

async function loadDesignRequests() {
  if (!designRequestsBody) return
  const { requests } = await apiFetch('/api/admin/design-requests')
  const tierLabels = {
    '3-5tr': 'Cơ bản (3 – 5 triệu)',
    '5-8tr': 'Tiêu chuẩn (5 – 8 triệu)',
    '8-10tr': 'Quần thể trọn bộ (8 – 10 triệu)',
  }
  if (!requests.length) {
    designRequestsBody.innerHTML = '<tr><td colspan="6" class="text-secondary">Chưa có yêu cầu thiết kế 3D nào.</td></tr>'
    return
  }
  designRequestsBody.innerHTML = requests
    .map(
      (r) => `
    <tr>
      <td><strong>${r.contactName}</strong>${r.userEmail ? `<div class="small text-secondary">${r.userEmail}</div>` : ''}</td>
      <td>${r.phone}</td>
      <td>${r.clanName || '—'}</td>
      <td><span class="badge bg-orange-lt text-orange">${tierLabels[r.packageTier] || r.packageTier}</span></td>
      <td>${r.notes || '—'}</td>
      <td>${new Date(r.createdAt).toLocaleDateString('vi-VN')}</td>
    </tr>`
    )
    .join('')
}

async function init() {
  let me
  try {
    ;({ user: me } = await apiFetch('/api/auth/me'))
  } catch {
    window.location.href = '/'
    return
  }

  mountAppShell({ activeHref: '/admin.html', userEmail: me.email, isAdmin: me.isAdmin })

  if (!me.isAdmin) {
    document.querySelector('.page-body .container-xl').innerHTML =
      '<div class="alert alert-danger">Bạn không có quyền truy cập trang này.</div>'
    return
  }

  try {
    const { plans } = await apiFetch('/api/plans')
    await Promise.all([loadStats(plans), loadUsers(plans), loadFamilies(), loadDesignRequests()])
  } catch (err) {
    showError(err)
  }
}

init()

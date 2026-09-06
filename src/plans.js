import '@tabler/core/dist/css/tabler.min.css'
import './style.css'
import { mountAppShell } from './lib/shell.js'
import { apiFetch, ApiError } from './lib/api.js'

const listEl = document.getElementById('plans-list')
const errorEl = document.getElementById('plans-error')

function formatPrice(cents, currency) {
  if (cents === 0) return 'Miễn phí'
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100) + '/tháng'
}

function renderPlans(plans, me) {
  listEl.innerHTML = plans
    .map((p) => {
      const isCurrent = p.id === me.planId
      const actionHtml = isCurrent
        ? '<span class="badge bg-green-lt">Gói hiện tại</span>'
        : p.id === 'free'
          ? ''
          : `<button type="button" class="btn btn-primary w-100 upgrade-btn" data-plan-id="${p.id}">Nâng cấp</button>`

      return `
    <div class="col-md-6 col-lg-4">
      <div class="card">
        <div class="card-body">
          <h3 class="card-title">${p.name}</h3>
          <div class="text-secondary mb-3">${formatPrice(p.priceCents, p.currency)}</div>
          <ul class="mb-3">
            <li>Tối đa ${p.maxFamilies} cây gia phả</li>
            <li>Tối đa ${p.maxPersonsPerFamily} người / cây</li>
          </ul>
          ${actionHtml}
        </div>
      </div>
    </div>`
    })
    .join('')

  listEl.querySelectorAll('.upgrade-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true
      btn.textContent = 'Đang chuyển hướng…'
      try {
        const { url } = await apiFetch('/api/billing/checkout', {
          method: 'POST',
          body: JSON.stringify({ planId: btn.dataset.planId }),
        })
        window.location.href = url
      } catch (err) {
        errorEl.textContent = err instanceof ApiError ? err.message : 'Không thể bắt đầu thanh toán.'
        errorEl.classList.remove('d-none')
        btn.disabled = false
        btn.textContent = 'Nâng cấp'
      }
    })
  })
}

async function init() {
  let me
  try {
    ;({ user: me } = await apiFetch('/api/auth/me'))
  } catch {
    window.location.href = '/'
    return
  }

  mountAppShell({ activeHref: '/plans.html', userEmail: me.email, isAdmin: me.isAdmin })

  try {
    const { plans } = await apiFetch('/api/plans')
    renderPlans(plans, me)
  } catch (err) {
    errorEl.textContent = err instanceof ApiError ? err.message : 'Không tải được danh sách gói cước.'
    errorEl.classList.remove('d-none')
  }
}

init()

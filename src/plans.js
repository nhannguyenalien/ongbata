import '@tabler/core/dist/css/tabler.min.css'
import './style.css'
import { mountAppShell } from './lib/shell.js'
import { apiFetch, ApiError } from './lib/api.js'

const listEl = document.getElementById('plans-list')
const errorEl = document.getElementById('plans-error')
const toggleButtons = document.querySelectorAll('.mh-billing-option')
const designForm = document.getElementById('design-request-form')
const designError = document.getElementById('design-request-error')
const designSuccess = document.getElementById('design-request-success')
const designTierSelect = document.getElementById('dr-tier')
const designSubmitBtn = document.getElementById('dr-submit')

let currentInterval = 'year'
let cachedPlans = []
let currentUser = null

function formatVnd(amount) {
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount)) + 'đ'
}

function renderPriceHtml(plan, interval) {
  if (plan.priceCents === 0) {
    return `
      <div class="mh-plan-price">Miễn phí</div>
      <div class="mh-plan-subprice">Sử dụng mãi mãi · Không cần thẻ</div>
    `
  }

  const currency = (plan.currency || 'vnd').toLowerCase()
  const isYearly = interval === 'year'

  if (currency === 'vnd') {
    const yearlyTotal = plan.priceCents
    const monthlyRate = plan.monthlyPriceCents || 50000

    if (isYearly) {
      const effectiveMonthly = Math.round(yearlyTotal / 12)
      const yearlyWithoutDiscount = monthlyRate * 12
      return `
        <div class="mh-plan-price">
          ${formatVnd(effectiveMonthly)} <span class="mh-plan-unit">/tháng</span>
        </div>
        <div class="mh-plan-subprice">
          Thanh toán theo năm: <s class="text-muted me-1">${formatVnd(yearlyWithoutDiscount)}</s><strong>${formatVnd(yearlyTotal)}/năm</strong>
          <span class="text-success fw-semibold ms-1">(tiết kiệm ${formatVnd(yearlyWithoutDiscount - yearlyTotal)})</span>
        </div>
      `
    }

    return `
      <div class="mh-plan-price">
        ${formatVnd(monthlyRate)} <span class="mh-plan-unit">/tháng</span>
      </div>
      <div class="mh-plan-subprice">
        Thanh toán hàng tháng qua Whop · Hủy bất cứ lúc nào
      </div>
    `
  }

  const formatted = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: currency.toUpperCase() }).format(
    plan.priceCents / 100
  )
  return `
    <div class="mh-plan-price">${formatted} <span class="mh-plan-unit">${isYearly ? '/năm' : '/tháng'}</span></div>
    <div class="mh-plan-subprice">Thanh toán an toàn qua Whop</div>
  `
}

function renderFeatures(plan) {
  const personLimitLine =
    plan.unlimitedPersons || plan.maxPersonsPerFamily === null
      ? '<strong>Không giới hạn</strong> thành viên / cây'
      : `Tối đa <strong>${new Intl.NumberFormat('vi-VN').format(plan.maxPersonsPerFamily)}</strong> thành viên / cây`

  const base = [
    `Tối đa <strong>${plan.maxFamilies}</strong> cây gia phả${plan.id === 'free' ? ' (đủ bên Nội &amp; bên Ngoại)' : ''}`,
    personLimitLine,
    '<strong>Miễn phí</strong> 3 mẫu 3D Nhà thờ tộc &amp; Khu mộ Cung Đình Huế',
  ]
  if (plan.id !== 'free') {
    base.push('Xuất sơ đồ <strong>PDF khổ A3/A4</strong> sắc nét, lưu ảnh/video kỷ niệm lớn')
    base.push('Gắn thành viên vào 3D, bản đồ GPS &amp; chia sẻ không giới hạn')
    base.push('Thanh toán nhanh qua <strong>Whop</strong> (Visa / Mastercard / Apple Pay)')
  } else {
    base.push('Bản đồ định vị mộ GPS, xuất PDF &amp; chia sẻ liên kết gia phả')
  }
  return base.map((item) => `<li><span>${item}</span></li>`).join('')
}

function renderPlans(plans, me) {
  const isYearly = currentInterval === 'year'

  listEl.innerHTML = plans
    .map((p) => {
      const isCurrent = p.id === me.planId
      const isPremium = p.id !== 'free'
      const ctaLabel = isYearly ? 'Nâng cấp gói năm (300k/năm)' : 'Nâng cấp gói tháng (50k/tháng)'
      const actionHtml = isCurrent
        ? '<span class="mh-badge-visibility py-2 px-3 w-100 justify-content-center">✓ Gói hiện tại của bạn</span>'
        : p.id === 'free'
          ? ''
          : `<button type="button" class="btn btn-primary w-100 upgrade-btn" data-plan-id="${p.id}">${ctaLabel}</button>`

      const badgeHtml = isPremium
        ? isYearly
          ? '<span class="badge bg-orange-lt text-orange">Khuyên dùng · Tiết kiệm 50%</span>'
          : '<span class="badge bg-blue-lt text-blue">Linh hoạt theo tháng</span>'
        : '<span class="badge bg-secondary-lt text-secondary">Khởi đầu</span>'

      return `
    <div class="col-md-6">
      <div class="card mh-plan-card ${isCurrent ? 'is-current' : ''} ${isPremium ? 'is-featured' : ''}">
        <div class="card-body d-flex flex-column">
          <div class="d-flex align-items-center justify-content-between gap-2 mb-1">
            <h2 class="card-title mb-0">${p.name}</h2>
            ${badgeHtml}
          </div>
          ${renderPriceHtml(p, currentInterval)}
          <ul class="mh-plan-features">
            ${renderFeatures(p)}
          </ul>
          <div class="mt-auto">${actionHtml}</div>
        </div>
      </div>
    </div>`
    })
    .join('')

  listEl.querySelectorAll('.upgrade-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      errorEl.classList.add('d-none')
      const originalText = btn.textContent
      btn.disabled = true
      btn.textContent = 'Đang chuyển sang Whop…'
      try {
        const { url } = await apiFetch('/api/billing/checkout', {
          method: 'POST',
          body: JSON.stringify({
            planId: btn.dataset.planId,
            billingInterval: currentInterval,
          }),
        })
        window.location.href = url
      } catch (err) {
        errorEl.textContent = err instanceof ApiError ? err.message : 'Không thể bắt đầu thanh toán.'
        errorEl.classList.remove('d-none')
        btn.disabled = false
        btn.textContent = originalText
      }
    })
  })
}

toggleButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = btn.dataset.interval
    if (!next || next === currentInterval) return
    currentInterval = next
    toggleButtons.forEach((b) => {
      const active = b.dataset.interval === currentInterval
      b.classList.toggle('is-active', active)
      b.setAttribute('aria-pressed', active ? 'true' : 'false')
    })
    if (cachedPlans.length && currentUser) {
      renderPlans(cachedPlans, currentUser)
    }
  })
})

document.querySelectorAll('.select-3d-tier').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (designTierSelect && btn.dataset.tier) {
      designTierSelect.value = btn.dataset.tier
    }
    const card = document.getElementById('design-request-card')
    card?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    document.getElementById('dr-name')?.focus()
  })
})

designForm?.addEventListener('submit', async (e) => {
  e.preventDefault()
  designError.classList.add('d-none')
  designSuccess.classList.add('d-none')
  designSubmitBtn.disabled = true
  designSubmitBtn.textContent = 'Đang gửi…'

  const formData = new FormData(designForm)
  try {
    await apiFetch('/api/design-requests', {
      method: 'POST',
      body: JSON.stringify({
        contactName: formData.get('contactName'),
        phone: formData.get('phone'),
        clanName: formData.get('clanName'),
        packageTier: formData.get('packageTier'),
        notes: formData.get('notes'),
      }),
    })
    designForm.reset()
    designSuccess.textContent =
      'Đã nhận yêu cầu thiết kế 3D của dòng họ! Chúng tôi sẽ liên hệ qua số điện thoại / Zalo trong vòng 24 giờ.'
    designSuccess.classList.remove('d-none')
  } catch (err) {
    designError.textContent = err instanceof ApiError ? err.message : 'Không gửi được yêu cầu. Vui lòng thử lại.'
    designError.classList.remove('d-none')
  } finally {
    designSubmitBtn.disabled = false
    designSubmitBtn.textContent = 'Gửi yêu cầu báo giá 3D'
  }
})

async function init() {
  let me
  try {
    ;({ user: me } = await apiFetch('/api/auth/me'))
  } catch {
    window.location.href = '/'
    return
  }

  currentUser = me
  mountAppShell({ activeHref: '/plans.html', userEmail: me.email, isAdmin: me.isAdmin })

  if (designForm?.elements.contactName && me.displayName) {
    designForm.elements.contactName.value = me.displayName
  }

  try {
    const { plans } = await apiFetch('/api/plans')
    cachedPlans = plans
    renderPlans(plans, me)
  } catch (err) {
    errorEl.textContent = err instanceof ApiError ? err.message : 'Không tải được danh sách gói cước.'
    errorEl.classList.remove('d-none')
  }
}

init()

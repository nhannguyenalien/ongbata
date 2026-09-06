import '@tabler/core/dist/css/tabler.min.css'
import './style.css'
import { mountAppShell } from './lib/shell.js'
import { apiFetch, ApiError } from './lib/api.js'

const profileForm = document.getElementById('profile-form')
const profileError = document.getElementById('profile-error')
const profileSuccess = document.getElementById('profile-success')

const passwordForm = document.getElementById('password-form')
const passwordError = document.getElementById('password-error')
const passwordSuccess = document.getElementById('password-success')

const billingError = document.getElementById('billing-error')
const billingPlanName = document.getElementById('billing-plan-name')
const billingPortalBtn = document.getElementById('billing-portal-btn')
const checkoutNotice = document.getElementById('checkout-notice')

function showCheckoutNotice() {
  const status = new URL(window.location.href).searchParams.get('checkout')
  if (status === 'success') {
    checkoutNotice.textContent = 'Thanh toán thành công! Gói cước của bạn sẽ được cập nhật trong giây lát.'
    checkoutNotice.classList.add('alert-success')
    checkoutNotice.classList.remove('d-none')
  } else if (status === 'cancel') {
    checkoutNotice.textContent = 'Đã hủy thanh toán.'
    checkoutNotice.classList.add('alert-warning')
    checkoutNotice.classList.remove('d-none')
  }
}

async function init() {
  let me
  try {
    ;({ user: me } = await apiFetch('/api/auth/me'))
  } catch {
    window.location.href = '/'
    return
  }

  mountAppShell({ activeHref: '/account.html', userEmail: me.email, isAdmin: me.isAdmin })
  profileForm.elements.displayName.value = me.displayName
  profileForm.elements.email.value = me.email
  showCheckoutNotice()

  try {
    const { plans } = await apiFetch('/api/plans')
    const plan = plans.find((p) => p.id === me.planId)
    billingPlanName.textContent = plan?.name || me.planId
  } catch {
    billingPlanName.textContent = me.planId
  }

  if (me.planId !== 'free') {
    billingPortalBtn.classList.remove('d-none')
    billingPortalBtn.addEventListener('click', async () => {
      try {
        const { url } = await apiFetch('/api/billing/portal', { method: 'POST' })
        window.location.href = url
      } catch (err) {
        billingError.textContent = err instanceof ApiError ? err.message : 'Không mở được trang quản lý thanh toán.'
        billingError.classList.remove('d-none')
      }
    })
  }
}

profileForm.addEventListener('submit', async (e) => {
  e.preventDefault()
  profileError.classList.add('d-none')
  profileSuccess.classList.add('d-none')

  const formData = new FormData(profileForm)
  try {
    await apiFetch('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify({ displayName: formData.get('displayName') }),
    })
    profileSuccess.textContent = 'Đã lưu thông tin.'
    profileSuccess.classList.remove('d-none')
  } catch (err) {
    profileError.textContent = err instanceof ApiError ? err.message : 'Không lưu được thông tin.'
    profileError.classList.remove('d-none')
  }
})

passwordForm.addEventListener('submit', async (e) => {
  e.preventDefault()
  passwordError.classList.add('d-none')
  passwordSuccess.classList.add('d-none')

  const formData = new FormData(passwordForm)
  try {
    await apiFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        currentPassword: formData.get('currentPassword'),
        newPassword: formData.get('newPassword'),
      }),
    })
    passwordForm.reset()
    passwordSuccess.textContent = 'Đã đổi mật khẩu.'
    passwordSuccess.classList.remove('d-none')
  } catch (err) {
    passwordError.textContent = err instanceof ApiError ? err.message : 'Không đổi được mật khẩu.'
    passwordError.classList.remove('d-none')
  }
})

init()

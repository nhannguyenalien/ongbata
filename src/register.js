import '@tabler/core/dist/css/tabler.min.css'
import './style.css'
import { apiFetch, ApiError } from './lib/api.js'
import { getSafeNext } from './lib/redirect.js'
import { renderGoogleButton } from './lib/google-signin.js'

const form = document.getElementById('register-form')
const errorBox = document.getElementById('form-error')

const params = new URL(window.location.href).searchParams
if (params.get('email')) form.elements.email.value = params.get('email')
document.getElementById('login-link').href = `/${window.location.search}`

form.addEventListener('submit', async (e) => {
  e.preventDefault()
  errorBox.classList.add('d-none')

  const formData = new FormData(form)
  try {
    await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        displayName: formData.get('displayName'),
        email: formData.get('email'),
        password: formData.get('password'),
      }),
    })
    window.location.href = getSafeNext('/trees.html')
  } catch (err) {
    errorBox.textContent = err instanceof ApiError ? err.message : 'Đăng ký thất bại.'
    errorBox.classList.remove('d-none')
  }
})

async function handleGoogleCredential(idToken) {
  errorBox.classList.add('d-none')
  try {
    await apiFetch('/api/auth/google', { method: 'POST', body: JSON.stringify({ idToken }) })
    await apiFetch('/api/auth/me', { cache: 'no-store' })
    window.location.href = getSafeNext('/trees.html')
  } catch (err) {
    errorBox.textContent = err instanceof ApiError ? err.message : 'Đăng ký Google thất bại.'
    errorBox.classList.remove('d-none')
  }
}

renderGoogleButton('google-signin-btn', handleGoogleCredential).then((rendered) => {
  if (rendered) document.getElementById('google-signin-wrap').classList.remove('d-none')
})

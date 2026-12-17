import '@tabler/core/dist/css/tabler.min.css'
import './style.css'
import './home.css'
import { apiFetch, ApiError } from './lib/api.js'
import { getSafeNext } from './lib/redirect.js'
import { renderGoogleButton } from './lib/google-signin.js'
import { initPwa } from './lib/pwa.js'

const FONT_SCALE_KEY = 'mh-font-scale'
const VALID_SCALES = ['normal', 'large', 'xlarge']

function applyFontScale(scale) {
  const next = VALID_SCALES.includes(scale) ? scale : 'normal'
  if (next === 'normal') {
    document.documentElement.removeAttribute('data-font-scale')
  } else {
    document.documentElement.setAttribute('data-font-scale', next)
  }
  localStorage.setItem(FONT_SCALE_KEY, next)
  document.querySelectorAll('.mh-font-btn').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.scale === next))
  })
}

applyFontScale(localStorage.getItem(FONT_SCALE_KEY) || 'normal')
document.querySelectorAll('.mh-font-btn').forEach((btn) => {
  btn.addEventListener('click', () => applyFontScale(btn.dataset.scale))
})
initPwa()

const heroVideo = document.getElementById('hero-video')
const heroVideoToggle = document.getElementById('hero-video-toggle')
if (heroVideo && heroVideoToggle) {
  heroVideoToggle.addEventListener('click', () => {
    if (heroVideo.paused) {
      heroVideo.play().catch(() => {})
      heroVideoToggle.textContent = '⏸ Tạm dừng video nền'
      heroVideoToggle.setAttribute('aria-pressed', 'false')
    } else {
      heroVideo.pause()
      heroVideoToggle.textContent = '▶ Phát video nền'
      heroVideoToggle.setAttribute('aria-pressed', 'true')
    }
  })
}

const form = document.getElementById('login-form')
const errorBox = document.getElementById('form-error')

const params = new URL(window.location.href).searchParams
if (params.get('email')) form.elements.email.value = params.get('email')
document.getElementById('register-link').href = `/register.html${window.location.search}`

// If user already has an active session and didn't arrive via an invite email link, show a quick jump button
if (!params.get('email')) {
  apiFetch('/api/auth/me')
    .then(({ user }) => {
      const banner = document.getElementById('already-signed-in')
      const emailEl = document.getElementById('signed-in-email')
      if (banner && emailEl && user?.email) {
        emailEl.textContent = user.email
        banner.classList.remove('d-none')
      }
    })
    .catch(() => {})
}

form.addEventListener('submit', async (e) => {
  e.preventDefault()
  errorBox.classList.add('d-none')

  const formData = new FormData(form)
  try {
    await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: formData.get('email'),
        password: formData.get('password'),
      }),
    })
    window.location.href = getSafeNext('/trees.html')
  } catch (err) {
    errorBox.textContent = err instanceof ApiError ? err.message : 'Đăng nhập thất bại.'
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
    errorBox.textContent = err instanceof ApiError ? err.message : 'Đăng nhập Google thất bại.'
    errorBox.classList.remove('d-none')
  }
}

renderGoogleButton('google-signin-btn', handleGoogleCredential).then((rendered) => {
  if (rendered) document.getElementById('google-signin-wrap').classList.remove('d-none')
})

/* =========================================================
   Interactive Landing Page Demos (Kinship Tree + Live 3D)
   ========================================================= */
const DEMO_KINSHIP = {
  ong: {
    ong: 'Vị trí của bạn',
    ba: 'Vợ',
    cha: 'Con trai',
    me: 'Con dâu',
    con: 'Cháu nội',
    extra: 'Cháu nội',
  },
  ba: {
    ong: 'Chồng',
    ba: 'Vị trí của bạn',
    cha: 'Con trai',
    me: 'Con dâu',
    con: 'Cháu nội',
    extra: 'Cháu nội',
  },
  cha: {
    ong: 'Cha',
    ba: 'Mẹ',
    cha: 'Vị trí của bạn',
    me: 'Vợ',
    con: 'Con trai',
    extra: 'Con',
  },
  me: {
    ong: 'Bố chồng',
    ba: 'Mẹ chồng',
    cha: 'Chồng',
    me: 'Vị trí của bạn',
    con: 'Con trai',
    extra: 'Con',
  },
  con: {
    ong: 'Ông nội',
    ba: 'Bà nội',
    cha: 'Cha',
    me: 'Mẹ',
    con: 'Vị trí của bạn',
    extra: 'Em ruột',
  },
}

const demoTreeEl = document.getElementById('demo-tree-canvas')
const demoAddForm = document.getElementById('demo-add-member-form')
const demoNameInput = document.getElementById('demo-member-name')

if (demoTreeEl) {
  let activeViewer = 'con'
  const extraChildren = []

  const basePeople = [
    { id: 'ong', gen: 1, gender: 'male', avatar: 'Ô', name: 'Nguyễn Văn Minh', years: 'Sinh 1940' },
    { id: 'ba', gen: 1, gender: 'female', avatar: 'B', name: 'Trần Thị Hoa', years: 'Sinh 1943' },
    { id: 'cha', gen: 2, gender: 'male', avatar: 'B', name: 'Nguyễn Văn Hùng', years: 'Sinh 1966' },
    { id: 'me', gen: 2, gender: 'female', avatar: 'M', name: 'Lê Thị Lan', years: 'Sinh 1969' },
    { id: 'con', gen: 3, gender: 'male', avatar: 'A', name: 'Nguyễn Hoàng An', years: 'Sinh 1995' },
  ]

  function escapeDemoHtml(str) {
    const d = document.createElement('div')
    d.textContent = str
    return d.innerHTML
  }

  function renderDemoNode(person, kinLabel, isSelected) {
    return `
      <button
        type="button"
        class="mh-preview-node mh-preview-node-btn is-${person.gender} ${isSelected ? 'is-viewer' : ''}"
        data-demo-person="${person.id}"
        aria-pressed="${isSelected ? 'true' : 'false'}"
      >
        <span class="mh-preview-avatar" aria-hidden="true">${escapeDemoHtml(person.avatar)}</span>
        <span class="mh-preview-meta">
          <span class="mh-preview-kin">Đời thứ ${person.gen} · ${escapeDemoHtml(kinLabel)}</span>
          <span class="mh-preview-name">${escapeDemoHtml(person.name)}</span>
          <span class="mh-preview-years">${escapeDemoHtml(person.years)}</span>
        </span>
      </button>
    `
  }

  function renderDemoTree() {
    const map = DEMO_KINSHIP[activeViewer] || DEMO_KINSHIP.con
    const gen1 = basePeople.filter((p) => p.gen === 1)
    const gen2 = basePeople.filter((p) => p.gen === 2)
    const gen3 = [
      ...basePeople.filter((p) => p.gen === 3),
      ...extraChildren,
    ]

    demoTreeEl.innerHTML = `
      <div class="mh-preview-row">
        ${gen1.map((p) => renderDemoNode(p, map[p.id], activeViewer === p.id)).join('')}
      </div>
      <div class="mh-preview-connector" aria-hidden="true"></div>
      <div class="mh-preview-row">
        ${gen2.map((p) => renderDemoNode(p, map[p.id], activeViewer === p.id)).join('')}
      </div>
      <div class="mh-preview-connector" aria-hidden="true"></div>
      <div class="mh-preview-row">
        ${gen3
          .map((p) => {
            const label = p.id.startsWith('extra-')
              ? activeViewer === p.id
                ? 'Vị trí của bạn'
                : activeViewer.startsWith('extra-')
                  ? 'Anh/Chị/Em'
                  : map.extra
              : activeViewer.startsWith('extra-')
                ? p.id === 'con'
                  ? 'Anh trai'
                  : DEMO_KINSHIP.con[p.id]
                : map[p.id]
            return renderDemoNode(p, label, activeViewer === p.id)
          })
          .join('')}
      </div>
    `

    demoTreeEl.querySelectorAll('[data-demo-person]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeViewer = btn.dataset.demoPerson
        renderDemoTree()
      })
    })
  }

  renderDemoTree()

  demoAddForm?.addEventListener('submit', (e) => {
    e.preventDefault()
    const raw = demoNameInput?.value.trim()
    if (!raw) return
    const parts = raw.split(/\s+/)
    const initial = (parts[parts.length - 1]?.[0] || raw[0] || 'C').toUpperCase()
    const newId = `extra-${extraChildren.length + 1}`
    if (extraChildren.length >= 2) extraChildren.shift()
    extraChildren.push({
      id: newId,
      gen: 3,
      gender: extraChildren.length % 2 === 0 ? 'female' : 'male',
      avatar: initial,
      name: raw,
      years: 'Thành viên mới',
    })
    demoNameInput.value = ''
    renderDemoTree()
  })
}

const demo3dForm = document.getElementById('demo-3d-form')
const demoClanInput = document.getElementById('demo-clan-name')
const demo3dIframe = document.getElementById('demo-3d-iframe')
const demo3dFullLink = document.getElementById('demo-3d-open-full')
const demo3dTabs = document.querySelectorAll('.demo-3d-tab')

if (demo3dIframe) {
  let demoSite = 'temple'

  function syncDemo3d() {
    const clan = (demoClanInput?.value || '').trim() || 'Họ Nguyễn Gia'
    const embedParams = new URLSearchParams({ site: demoSite, share: '1', embed: '1', demoClan: clan })
    const fullParams = new URLSearchParams({ site: demoSite, share: '1', demoClan: clan })
    demo3dIframe.src = `/heritage.html?${embedParams.toString()}`
    if (demo3dFullLink) demo3dFullLink.href = `/heritage.html?${fullParams.toString()}`
    demo3dTabs.forEach((btn) => {
      const active = btn.dataset.site === demoSite
      btn.classList.toggle('btn-primary', active)
      btn.classList.toggle('btn-outline-primary', !active)
      btn.setAttribute('aria-pressed', active ? 'true' : 'false')
    })
  }

  demo3dForm?.addEventListener('submit', (e) => {
    e.preventDefault()
    syncDemo3d()
  })

  demo3dTabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      demoSite = btn.dataset.site || 'temple'
      syncDemo3d()
    })
  })
}

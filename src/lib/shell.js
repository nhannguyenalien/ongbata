import '@tabler/core/dist/js/tabler.esm.js' // registers data-bs-toggle="dropdown" auto-init
import { initPwa } from './pwa.js'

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

// Apply persisted font scale immediately on script load
applyFontScale(localStorage.getItem(FONT_SCALE_KEY) || 'normal')

const NAV_ITEMS = [
  { href: '/trees.html', label: 'Cây gia phả của tôi', icon: 'tree' },
  { href: '/personal-journal.html', label: 'Nhật ký cá nhân', icon: 'book' },
  { href: '/heritage.html', label: 'Không gian 3D', icon: 'shield' },
  { href: '/plans.html', label: 'Gói cước', icon: 'star' },
  { href: '/account.html', label: 'Tài khoản', icon: 'user' },
]

const ICONS = {
  brand:
    '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 64 64" fill="none"><path d="M12 24C19 22 25.5 18 32 13C38.5 18 45 22 52 24" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M32 25V52M32 40L19 31M32 40L45 31" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="32" cy="25" r="4.5" fill="currentColor"/><circle cx="19" cy="31" r="4" fill="currentColor"/><circle cx="45" cy="31" r="4" fill="currentColor"/></svg>',
  tree: '<svg xmlns="http://www.w3.org/2000/svg" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M8 7l4-4 4 4M6 13l6-6 6 6M4 19l8-8 8 8" /></svg>',
  book: '<svg xmlns="http://www.w3.org/2000/svg" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  user: '<svg xmlns="http://www.w3.org/2000/svg" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7" r="4"/><path d="M5.5 21a6.5 6.5 0 0 1 13 0"/></svg>',
  star: '<svg xmlns="http://www.w3.org/2000/svg" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17.75l-6.172 3.245 1.179-6.873-5-4.867 6.9-1.002L12 2l3.093 6.253 6.9 1.002-5 4.867 1.179 6.873z"/></svg>',
  bell: '<svg xmlns="http://www.w3.org/2000/svg" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3H4a4 4 0 0 0 2-3v-3a7 7 0 0 1 4-6" /><path d="M9 17v1a3 3 0 0 0 6 0v-1" /></svg>',
  shield: '<svg xmlns="http://www.w3.org/2000/svg" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 4v5c0 5-3.5 7.5-8 9c-4.5-1.5-8-4-8-9V7z" /></svg>',
  logout: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 8v-2a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2"/><path d="M9 12h12l-3-3"/><path d="M18 15l3-3"/></svg>',
}

function timeAgo(iso) {
  const diffMs = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'vừa xong'
  if (mins < 60) return `${mins} phút trước`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} giờ trước`
  return `${Math.floor(hours / 24)} ngày trước`
}

async function loadNotifications() {
  const { apiFetch } = await import('./api.js')
  const badge = document.getElementById('notif-badge')
  const list = document.getElementById('notif-list')

  try {
    const { notifications, unreadCount } = await apiFetch('/api/notifications')

    if (unreadCount > 0) {
      badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount)
      badge.classList.remove('d-none')
    } else {
      badge.classList.add('d-none')
    }

    list.innerHTML =
      notifications.length === 0
        ? '<div class="dropdown-item text-secondary">Chưa có thông báo mới</div>'
        : notifications
            .map(
              (n) => `
        <a href="${n.familyId ? `/tree.html?family=${n.familyId}` : '#'}" class="dropdown-item ${n.isRead ? '' : 'fw-bold'}" data-notif-id="${n.id}">
          <div>${n.message}</div>
          <div class="text-secondary small mt-1">${timeAgo(n.createdAt)}</div>
        </a>`
            )
            .join('')

    list.querySelectorAll('[data-notif-id]').forEach((el) => {
      el.addEventListener('click', () => {
        apiFetch(`/api/notifications/${el.dataset.notifId}/read`, { method: 'POST' }).catch(() => {})
      })
    })
  } catch {
    list.innerHTML = '<div class="dropdown-item text-danger">Không tải được thông báo</div>'
  }
}

function renderNavItems(navItems, activeHref) {
  return navItems
    .map(
      (item) => `
      <li>
        <a class="mh-nav-link ${item.href === activeHref ? 'active' : ''}" href="${item.href}" ${item.href === activeHref ? 'aria-current="page"' : ''}>
          ${ICONS[item.icon]}
          <span>${item.label}</span>
        </a>
      </li>`
    )
    .join('')
}

export function mountAppShell({ activeHref, userEmail = '', isAdmin = false }) {
  const root = document.getElementById('app-shell')
  if (!root) return

  const navItems = isAdmin ? [...NAV_ITEMS, { href: '/admin.html', label: 'Quản trị', icon: 'shield' }] : NAV_ITEMS
  const currentScale = localStorage.getItem(FONT_SCALE_KEY) || 'normal'

  root.innerHTML = `
    <header class="mh-shell d-print-none">
      <div class="container-xl">
        <div class="mh-topbar">
          <div class="d-flex align-items-center gap-4 min-w-0">
            <a href="/trees.html" class="mh-brand">
              <span class="mh-brand-mark" aria-hidden="true">${ICONS.brand}</span>
              <span class="mh-brand-text">
                <span class="mh-brand-name">Gia Phả</span>
                <span class="mh-brand-tagline">Lưu giữ cội nguồn</span>
              </span>
            </a>
            <nav class="mh-desktop-nav" aria-label="Điều hướng chính">
              <ul class="mh-nav-list">
                ${renderNavItems(navItems, activeHref)}
              </ul>
            </nav>
          </div>

          <div class="mh-shell-tools">
            <button type="button" class="btn btn-outline-primary btn-sm" data-pwa-install hidden title="Thêm Gia Phả vào màn hình chính điện thoại">
              📲 <span>Cài app</span>
            </button>
            <div class="mh-font-control" role="group" aria-label="Cỡ chữ hiển thị" title="Chỉnh cỡ chữ cho dễ đọc">
              <button type="button" class="mh-font-btn" data-scale="normal" aria-pressed="${currentScale === 'normal'}" title="Cỡ chữ bình thường">A</button>
              <button type="button" class="mh-font-btn" data-scale="large" aria-pressed="${currentScale === 'large'}" title="Cỡ chữ lớn">A+</button>
              <button type="button" class="mh-font-btn" data-scale="xlarge" aria-pressed="${currentScale === 'xlarge'}" title="Cỡ chữ rất lớn">A++</button>
            </div>

            ${
              userEmail
                ? `
            <div class="dropdown">
              <a href="#" class="mh-notif-btn" data-bs-toggle="dropdown" aria-label="Thông báo" title="Thông báo">
                ${ICONS.bell}
                <span id="notif-badge" class="mh-notif-badge d-none"></span>
              </a>
              <div class="dropdown-menu dropdown-menu-end mh-notif-dropdown">
                <div class="px-3 py-2 fw-bold border-bottom">Thông báo</div>
                <div id="notif-list"><div class="dropdown-item text-secondary">Đang tải…</div></div>
                <div class="dropdown-divider my-1"></div>
                <button id="notif-read-all" type="button" class="dropdown-item text-center text-secondary fw-semibold">Đánh dấu tất cả đã đọc</button>
              </div>
            </div>
            <span class="mh-user-email" title="${userEmail}">${userEmail}</span>
            <button id="logout-btn" type="button" class="btn btn-outline-secondary btn-sm">
              ${ICONS.logout}
              <span>Đăng xuất</span>
            </button>`
                : ''
            }
          </div>
        </div>
      </div>
      <nav class="mh-mobile-nav" aria-label="Điều hướng di động">
        <div class="container-xl">
          <ul class="mh-nav-list">
            ${renderNavItems(navItems, activeHref)}
          </ul>
        </div>
      </nav>
    </header>
  `

  root.querySelectorAll('.mh-font-btn').forEach((btn) => {
    btn.addEventListener('click', () => applyFontScale(btn.dataset.scale))
  })
  initPwa()

  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    const { apiFetch } = await import('./api.js')
    await apiFetch('/api/auth/logout', { method: 'POST' })
    window.location.href = '/'
  })

  if (userEmail) {
    loadNotifications()
    document.getElementById('notif-read-all')?.addEventListener('click', async () => {
      const { apiFetch } = await import('./api.js')
      await apiFetch('/api/notifications/read-all', { method: 'POST' })
      await loadNotifications()
    })
  }
}

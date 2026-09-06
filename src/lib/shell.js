import '@tabler/core/dist/js/tabler.esm.js' // registers data-bs-toggle="dropdown" auto-init

const NAV_ITEMS = [
  { href: '/trees.html', label: 'Cây gia phả của tôi', icon: 'tree' },
  { href: '/plans.html', label: 'Gói cước', icon: 'star' },
  { href: '/account.html', label: 'Tài khoản', icon: 'user' },
]

const ICONS = {
  tree: '<svg xmlns="http://www.w3.org/2000/svg" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v18M8 7l4-4 4 4M6 13l6-6 6 6M4 19l8-8 8 8" /></svg>',
  user: '<svg xmlns="http://www.w3.org/2000/svg" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="7" r="4"/><path d="M5.5 21a6.5 6.5 0 0 1 13 0"/></svg>',
  star: '<svg xmlns="http://www.w3.org/2000/svg" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 17.75l-6.172 3.245 1.179-6.873-5-4.867 6.9-1.002L12 2l3.093 6.253 6.9 1.002-5 4.867 1.179 6.873z"/></svg>',
  bell: '<svg xmlns="http://www.w3.org/2000/svg" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3H4a4 4 0 0 0 2-3v-3a7 7 0 0 1 4-6" /><path d="M9 17v1a3 3 0 0 0 6 0v-1" /></svg>',
  shield: '<svg xmlns="http://www.w3.org/2000/svg" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l8 4v5c0 5-3.5 7.5-8 9c-4.5-1.5-8-4-8-9V7z" /></svg>',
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
        ? '<div class="dropdown-item text-secondary">Không có thông báo</div>'
        : notifications
            .map(
              (n) => `
        <a href="${n.familyId ? `/tree.html?family=${n.familyId}` : '#'}" class="dropdown-item ${n.isRead ? '' : 'fw-bold'}" data-notif-id="${n.id}">
          <div>${n.message}</div>
          <div class="text-secondary small">${timeAgo(n.createdAt)}</div>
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

export function mountAppShell({ activeHref, userEmail = '', isAdmin = false }) {
  const root = document.getElementById('app-shell')
  if (!root) return

  const navItems = isAdmin ? [...NAV_ITEMS, { href: '/admin.html', label: 'Quản trị', icon: 'shield' }] : NAV_ITEMS

  root.innerHTML = `
    <header class="navbar navbar-expand-md navbar-light d-print-none">
      <div class="container-xl">
        <a href="/trees.html" class="navbar-brand navbar-brand-autodark">Gia Phả</a>
        <div class="navbar-nav flex-row order-md-last align-items-center">
          ${
            userEmail
              ? `
          <div class="nav-item dropdown me-2">
            <a href="#" class="nav-link px-2 position-relative" data-bs-toggle="dropdown">
              ${ICONS.bell}
              <span id="notif-badge" class="badge bg-red d-none" style="position:absolute; top:4px; right:0;"></span>
            </a>
            <div class="dropdown-menu dropdown-menu-end dropdown-menu-arrow" style="min-width:300px; max-height:400px; overflow-y:auto;">
              <div id="notif-list"><div class="dropdown-item text-secondary">Đang tải…</div></div>
              <div class="dropdown-divider"></div>
              <button id="notif-read-all" type="button" class="dropdown-item text-center text-secondary">Đánh dấu tất cả đã đọc</button>
            </div>
          </div>`
              : ''
          }
          <div class="nav-item d-flex align-items-center gap-2">
            <span class="text-secondary small">${userEmail}</span>
            ${userEmail ? '<button id="logout-btn" type="button" class="btn btn-outline-secondary btn-sm">Đăng xuất</button>' : ''}
          </div>
        </div>
      </div>
    </header>
    <div class="navbar-expand-md">
      <div class="collapse navbar-collapse" id="navbar-menu">
        <div class="navbar navbar-light">
          <div class="container-xl">
            <ul class="navbar-nav">
              ${navItems.map(
                (item) => `
                <li class="nav-item ${item.href === activeHref ? 'active' : ''}">
                  <a class="nav-link" href="${item.href}">
                    <span class="nav-link-icon d-md-none d-lg-inline-block">${ICONS[item.icon]}</span>
                    <span class="nav-link-title">${item.label}</span>
                  </a>
                </li>`
              ).join('')}
            </ul>
          </div>
        </div>
      </div>
    </div>
  `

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

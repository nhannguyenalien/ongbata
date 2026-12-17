/**
 * Registers the PWA Service Worker, manages the "Cài vào màn hình chính" button
 * (native install prompt on Android/Chrome/Edge + friendly 2-step guide on iPhone Safari),
 * and provides a helper for showing browser notifications via the Service Worker.
 */

let deferredInstallPrompt = null
let swRegistration = null
let pwaInitialized = false

function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  )
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
}

function updateInstallButtons() {
  const buttons = document.querySelectorAll('[data-pwa-install]')
  const installed = isStandalone()
  for (const btn of buttons) {
    btn.hidden = installed
  }
}

function showIosInstallGuide() {
  let dialog = document.getElementById('pwa-ios-dialog')
  if (!dialog) {
    dialog = document.createElement('dialog')
    dialog.id = 'pwa-ios-dialog'
    dialog.style.cssText =
      'max-width:420px;width:calc(100% - 28px);border:0;border-top:4px solid #e96e24;border-radius:16px;padding:22px;box-shadow:0 20px 50px rgba(0,0,0,0.28);font-family:inherit;color:#24211e;'
    dialog.innerHTML = `
      <h2 style="margin:0 0 10px;font-family:var(--tblr-font-serif,Georgia,serif);font-size:1.3rem;">📲 Cài Gia Phả vào màn hình chính</h2>
      <p style="margin:0 0 12px;color:#57524c;">Chỉ cần 2 bước để tạo biểu tượng <strong>Gia Phả</strong> ngay ngoài màn hình điện thoại:</p>
      <ol style="margin:0 0 18px;padding-left:20px;line-height:1.7;">
        <li>Bấm nút <strong>Chia sẻ (biểu tượng mũi tên lên ⬆️)</strong> ở thanh dưới cùng (hoặc dấu <strong>⋮</strong> ở góc trên nếu dùng Chrome).</li>
        <li>Cuộn xuống chọn <strong>“Thêm vào MH chính”</strong> (Add to Home Screen) rồi bấm <strong>Thêm</strong>.</li>
      </ol>
      <button type="button" id="pwa-ios-close" class="btn btn-primary w-100">Đã hiểu</button>
    `
    document.body.append(dialog)
    dialog.querySelector('#pwa-ios-close').addEventListener('click', () => dialog.close())
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close()
    })
  }
  dialog.showModal()
}

export function initPwa() {
  if (!pwaInitialized) {
    pwaInitialized = true

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          swRegistration = reg
        })
        .catch(() => {})
    }

    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault()
      deferredInstallPrompt = event
      updateInstallButtons()
    })

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null
      updateInstallButtons()
    })
  }

  updateInstallButtons()
  document.querySelectorAll('[data-pwa-install]').forEach((btn) => {
    if (btn.dataset.pwaBound) return
    btn.dataset.pwaBound = '1'
    btn.addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt()
        await deferredInstallPrompt.userChoice.catch(() => {})
        deferredInstallPrompt = null
        updateInstallButtons()
      } else if (isIos()) {
        showIosInstallGuide()
      } else {
        showIosInstallGuide()
      }
    })
  })
}

export async function requestAnniversaryNotifications() {
  if (!('Notification' in window)) {
    return { supported: false, permission: 'unsupported' }
  }
  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission()
  return { supported: true, permission }
}

export async function showBrowserNotification(title, body, url = '/trees.html') {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false
  try {
    const reg = swRegistration || (await navigator.serviceWorker?.ready)
    if (reg?.showNotification) {
      await reg.showNotification(title, {
        body,
        icon: '/favicon.svg',
        badge: '/favicon.svg',
        data: { url },
      })
      return true
    }
    new Notification(title, { body, icon: '/favicon.svg' })
    return true
  } catch {
    return false
  }
}

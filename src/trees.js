import '@tabler/core/dist/css/tabler.min.css'
import './style.css'
import { Modal } from '@tabler/core/dist/js/tabler.esm.js'
import { mountAppShell } from './lib/shell.js'
import { apiFetch, ApiError } from './lib/api.js'

const listEl = document.getElementById('trees-list')
const emptyEl = document.getElementById('trees-empty')
const errorEl = document.getElementById('trees-error')

const VISIBILITY_LABEL = {
  private: 'Riêng tư',
  unlisted: 'Không công khai',
  public: 'Công khai',
  password_protected: 'Bảo vệ bằng mật khẩu',
}

function renderTrees(families) {
  emptyEl.classList.toggle('d-none', families.length > 0)
  listEl.innerHTML = families
    .map(
      (f) => `
    <div class="col-md-6 col-lg-4">
      <div class="card mh-tree-card">
        <div class="card-body d-flex flex-column">
          <div class="d-flex align-items-start justify-content-between gap-2 mb-3">
            <div class="d-flex align-items-center gap-3 min-w-0">
              <span class="mh-tree-card-icon" aria-hidden="true">
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21v-7"/><path d="M12 14c-3.5 0-6-2.5-6-5.5a5.5 5.5 0 0 1 3.2-5 4 4 0 0 1 5.6 0 5.5 5.5 0 0 1 3.2 5c0 3-2.5 5.5-6 5.5z"/></svg>
              </span>
              <h3 class="card-title mb-0 text-truncate" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</h3>
            </div>
            <span class="mh-badge-visibility flex-shrink-0">${VISIBILITY_LABEL[f.visibility] || f.visibility}</span>
          </div>
          <p class="text-secondary mb-4">Vai trò của bạn: <strong>${f.role === 'owner' ? 'Chủ sở hữu' : 'Quản trị viên'}</strong></p>
          <div class="d-flex gap-2 mt-auto">
            <a href="/tree.html?family=${f.id}" class="btn btn-primary flex-grow-1">Mở cây gia phả →</a>
            <a href="/journal.html?family=${f.id}" class="btn btn-outline-primary" title="Mở Nhật ký & Hồi ký của gia phả này">📖 Nhật ký</a>
            <a href="/heritage.html?family=${f.id}&site=temple" class="btn btn-outline-primary" title="Mở Nhà thờ tộc & Khu mộ 3D của gia phả này">🏛️ 3D</a>
          </div>
        </div>
      </div>
    </div>`
    )
    .join('')
}

function escapeHtml(str) {
  const div = document.createElement('div')
  div.textContent = str
  return div.innerHTML
}

async function loadTrees() {
  try {
    const { families } = await apiFetch('/api/families')
    renderTrees(families)
  } catch (err) {
    errorEl.textContent = err instanceof ApiError ? err.message : 'Không tải được danh sách cây gia phả.'
    errorEl.classList.remove('d-none')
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

  document.getElementById('heritage-entry').hidden = false
  mountAppShell({ activeHref: '/trees.html', userEmail: me.email, isAdmin: me.isAdmin })
  await loadTrees()
}

const createForm = document.getElementById('create-tree-form')
const createErrorEl = document.getElementById('create-tree-error')

createForm.addEventListener('submit', async (e) => {
  e.preventDefault()
  createErrorEl.classList.add('d-none')

  const formData = new FormData(createForm)
  try {
    await apiFetch('/api/families', {
      method: 'POST',
      body: JSON.stringify({ name: formData.get('name') }),
    })
    createForm.reset()
    Modal.getOrCreateInstance(document.getElementById('create-tree-modal')).hide()
    await loadTrees()
  } catch (err) {
    const message = err instanceof ApiError ? err.message : 'Không tạo được cây gia phả.'
    createErrorEl.innerHTML =
      err instanceof ApiError && err.status === 402 ? `${message} <a href="/plans.html">Xem các gói</a>` : message
    createErrorEl.classList.remove('d-none')
  }
})

init()

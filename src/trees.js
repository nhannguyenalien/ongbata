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
      <div class="card">
        <div class="card-body">
          <div class="d-flex align-items-center justify-content-between mb-2">
            <h3 class="card-title mb-0">${escapeHtml(f.name)}</h3>
            <span class="badge bg-blue-lt">${VISIBILITY_LABEL[f.visibility] || f.visibility}</span>
          </div>
          <p class="text-secondary mb-3">Vai trò: ${f.role === 'owner' ? 'Chủ sở hữu' : 'Quản trị viên'}</p>
          <a href="/tree.html?family=${f.id}" class="btn btn-primary w-100">Mở cây gia phả</a>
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

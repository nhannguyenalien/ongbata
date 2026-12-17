import '@tabler/core/dist/css/tabler.min.css'
import './style.css'
import './journal.css'
import { Modal } from '@tabler/core/dist/js/tabler.esm.js'
import { mountAppShell } from './lib/shell.js'
import { apiFetch, ApiError } from './lib/api.js'
import { solarToLunar, formatLunarShort } from './lib/lunar.js'

const params = new URLSearchParams(window.location.search)
const familyId = params.get('family')
const viewPassword = params.get('vp') || ''
const shareToken = params.get('t') || ''

const accessParams = new URLSearchParams()
if (viewPassword) accessParams.set('vp', viewPassword)
if (shareToken) accessParams.set('t', shareToken)

const CATEGORY_META = {
  memoir: { label: 'Hồi ký', icon: '📜' },
  memory: { label: 'Kỷ niệm', icon: '💛' },
  anniversary: { label: 'Ngày giỗ', icon: '🕯️' },
  holiday: { label: 'Lễ Tết', icon: '🏮' },
  event: { label: 'Sự kiện', icon: '🎉' },
  milestone: { label: 'Cột mốc', icon: '🌱' },
}

const VISIBILITY_META = {
  family: { label: 'Gia đình', icon: '👨‍👩‍👧‍👦' },
  public: { label: 'Công khai', icon: '🌐' },
  private: { label: 'Chỉ mình tôi', icon: '🔒' },
}

const WRITING_PROMPTS = [
  { title: 'Kỷ niệm đáng nhớ nhất với ông bà', category: 'memoir' },
  { title: 'Câu chuyện về quê hương và nguồn cội của gia đình', category: 'memoir' },
  { title: 'Một dịp Tết sum họp khó quên của cả nhà', category: 'holiday' },
  { title: 'Lời dặn dò của cha mẹ / ông bà muốn lưu lại cho con cháu', category: 'memoir' },
  { title: 'Ngày giỗ và những món ăn truyền thống nhà mình', category: 'anniversary' },
  { title: 'Bức ảnh cũ này được chụp ở đâu và vào dịp nào?', category: 'memory' },
  { title: 'Một cột mốc tự hào của con cháu trong năm nay', category: 'milestone' },
  { title: 'Ngày đầu tiên gia đình chuyển đến ngôi nhà hiện tại', category: 'event' },
]

// State
const state = {
  family: null,
  canWrite: false,
  currentUserId: null,
  persons: [],
  years: [],
  onThisDay: [],
  entries: [],
  totalCount: 0,
  filters: {
    q: params.get('q') || '',
    personId: params.get('person') || '',
    category: params.get('category') || '',
    year: params.get('year') || '',
  },
  editingEntryId: null,
  selectedPersonIds: new Set(),
  existingPhotos: [], // { id, url, caption }
  removedPhotoIds: new Set(),
  pendingFiles: [], // { file, previewUrl }
  promptOffset: 0,
}

// DOM refs
const familyNameEl = document.getElementById('journal-family-name')
const newEntryBtn = document.getElementById('new-entry-btn')
const emptyNewEntryBtn = document.getElementById('empty-new-entry-btn')
const personalJournalLink = document.getElementById('personal-journal-link')
const tombMapLink = document.getElementById('tomb-map-link')
const backTreeLink = document.getElementById('back-tree-link')
const errorEl = document.getElementById('journal-error')
const feedbackEl = document.getElementById('journal-feedback')
const otdCard = document.getElementById('on-this-day-card')
const otdDateEl = document.getElementById('on-this-day-date')
const otdListEl = document.getElementById('on-this-day-list')
const promptsSection = document.getElementById('prompts-section')
const promptsListEl = document.getElementById('prompts-list')
const shufflePromptsBtn = document.getElementById('shuffle-prompts-btn')
const controlsEl = document.getElementById('journal-controls')
const filterSearchEl = document.getElementById('filter-search')
const filterPersonEl = document.getElementById('filter-person')
const filterYearEl = document.getElementById('filter-year')
const filterCategoriesEl = document.getElementById('filter-categories')
const activeFilterBar = document.getElementById('active-filter-bar')
const filterSummaryEl = document.getElementById('filter-summary')
const clearFiltersBtn = document.getElementById('clear-filters-btn')
const loadingEl = document.getElementById('journal-loading')
const emptyEl = document.getElementById('journal-empty')
const emptyTitleEl = document.getElementById('journal-empty-title')
const emptyDescEl = document.getElementById('journal-empty-desc')
const feedEl = document.getElementById('journal-feed')

// Modal refs
const entryModalEl = document.getElementById('entry-modal')
const entryModalTitle = document.getElementById('entry-modal-title')
const entryForm = document.getElementById('entry-form')
const entryFormError = document.getElementById('entry-form-error')
const entryTitleInput = document.getElementById('entry-title')
const entryCategoryInput = document.getElementById('entry-category')
const entryDateInput = document.getElementById('entry-date')
const entryLunarInput = document.getElementById('entry-lunar')
const entryLunarHint = document.getElementById('entry-lunar-hint')
const entryLocationInput = document.getElementById('entry-location')
const entryVisibilityInput = document.getElementById('entry-visibility')
const entryContentInput = document.getElementById('entry-content')
const entryPinnedInput = document.getElementById('entry-pinned')
const entrySubmitBtn = document.getElementById('entry-submit-btn')
const selectedPersonsChipsEl = document.getElementById('selected-persons-chips')
const personTagSearchEl = document.getElementById('person-tag-search')
const personTagListEl = document.getElementById('person-tag-list')
const existingPhotosPreviewEl = document.getElementById('existing-photos-preview')
const pendingPhotosPreviewEl = document.getElementById('pending-photos-preview')
const entryPhotosInput = document.getElementById('entry-photos-input')

const lightboxModalEl = document.getElementById('lightbox-modal')
const lightboxImgEl = document.getElementById('lightbox-img')
const lightboxCaptionEl = document.getElementById('lightbox-caption')

function escapeHtml(str) {
  const div = document.createElement('div')
  div.textContent = str ?? ''
  return div.innerHTML
}

function formatDateVi(isoDate) {
  if (!isoDate) return ''
  const [y, m, d] = isoDate.slice(0, 10).split('-')
  if (!y || !m || !d) return isoDate
  return `${d}/${m}/${y}`
}

function todayIso() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function personInitials(name) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return parts[parts.length - 1][0].toUpperCase()
}

function showFeedback(message) {
  feedbackEl.textContent = message
  feedbackEl.hidden = false
  setTimeout(() => {
    feedbackEl.hidden = true
  }, 4000)
}

function showError(message) {
  errorEl.textContent = message
  errorEl.hidden = false
}

function buildJournalApiUrl() {
  const qs = new URLSearchParams(accessParams)
  if (state.filters.personId) qs.set('personId', state.filters.personId)
  if (state.filters.category) qs.set('category', state.filters.category)
  if (state.filters.year) qs.set('year', state.filters.year)
  if (state.filters.q.trim()) qs.set('q', state.filters.q.trim())
  const suffix = qs.toString()
  return `/api/families/${familyId}/journal${suffix ? `?${suffix}` : ''}`
}

function syncUrlFilters() {
  const next = new URLSearchParams()
  if (familyId) next.set('family', familyId)
  if (viewPassword) next.set('vp', viewPassword)
  if (shareToken) next.set('t', shareToken)
  if (state.filters.personId) next.set('person', state.filters.personId)
  if (state.filters.category) next.set('category', state.filters.category)
  if (state.filters.year) next.set('year', state.filters.year)
  if (state.filters.q.trim()) next.set('q', state.filters.q.trim())
  const url = `${window.location.pathname}?${next.toString()}`
  window.history.replaceState(null, '', url)
}

async function compressImageIfNeeded(file) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.size <= 1.2 * 1024 * 1024) {
    return file
  }
  try {
    const bitmap = await createImageBitmap(file)
    const maxDim = 1800
    let { width, height } = bitmap
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height)
      width = Math.round(width * ratio)
      height = Math.round(height * ratio)
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.84))
    if (blob && blob.size < file.size) {
      return new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' })
    }
  } catch {
    // Fallback to original file if canvas/bitmap fails
  }
  return file
}

function renderPrompts() {
  if (!state.canWrite) {
    promptsSection.hidden = true
    return
  }
  promptsSection.hidden = false
  const slice = []
  for (let i = 0; i < 4; i++) {
    slice.push(WRITING_PROMPTS[(state.promptOffset + i) % WRITING_PROMPTS.length])
  }
  promptsListEl.innerHTML = slice
    .map(
      (p, idx) => `
      <button type="button" class="journal-prompt-btn" data-prompt-idx="${idx}">
        ${CATEGORY_META[p.category]?.icon || '✍️'} ${escapeHtml(p.title)}
      </button>`
    )
    .join('')

  promptsListEl.querySelectorAll('[data-prompt-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prompt = slice[Number(btn.dataset.promptIdx)]
      openEntryModal(null, { title: prompt.title, category: prompt.category })
    })
  })
}

function renderOnThisDay() {
  if (state.onThisDay.length === 0) {
    otdCard.hidden = true
    return
  }
  const now = new Date()
  otdDateEl.textContent = `Hôm nay, ngày ${now.getDate()}/${now.getMonth() + 1}`
  otdListEl.innerHTML = state.onThisDay
    .map((entry) => {
      const yearsAgo = now.getFullYear() - Number(entry.entryDate.slice(0, 4))
      return `
        <div class="journal-otd-item" data-scroll-entry="${entry.id}">
          <div class="small fw-semibold text-primary mb-1">${yearsAgo} năm trước (${formatDateVi(entry.entryDate)})</div>
          <div class="fw-bold mb-1">${escapeHtml(entry.title)}</div>
          <div class="small text-secondary text-truncate">${escapeHtml(entry.content)}</div>
        </div>`
    })
    .join('')

  otdListEl.querySelectorAll('[data-scroll-entry]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = document.getElementById(`entry-${el.dataset.scrollEntry}`)
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  })
  otdCard.hidden = false
}

function renderFilterOptions() {
  const prevPerson = state.filters.personId
  filterPersonEl.innerHTML =
    '<option value="">Tất cả thành viên</option>' +
    state.persons.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')
  filterPersonEl.value = prevPerson

  const prevYear = state.filters.year
  filterYearEl.innerHTML =
    '<option value="">Tất cả các năm</option>' +
    state.years.map((y) => `<option value="${y}">Năm ${y}</option>`).join('')
  filterYearEl.value = prevYear

  filterSearchEl.value = state.filters.q
  filterCategoriesEl.querySelectorAll('.journal-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.category === state.filters.category)
  })

  const hasFilter = Boolean(
    state.filters.q.trim() || state.filters.personId || state.filters.category || state.filters.year
  )
  activeFilterBar.hidden = !hasFilter
  if (hasFilter) {
    const parts = [`Hiển thị ${state.entries.length} / ${state.totalCount} bài`]
    if (state.filters.personId) {
      const p = state.persons.find((x) => x.id === state.filters.personId)
      if (p) parts.push(`Thành viên: ${p.name}`)
    }
    if (state.filters.category) {
      parts.push(`Chủ đề: ${CATEGORY_META[state.filters.category]?.label || state.filters.category}`)
    }
    if (state.filters.year) parts.push(`Năm ${state.filters.year}`)
    filterSummaryEl.textContent = parts.join(' • ')
  }
}

function renderEntryCard(entry) {
  const cat = CATEGORY_META[entry.category] || CATEGORY_META.memory
  const vis = VISIBILITY_META[entry.visibility] || VISIBILITY_META.family
  const isLong = entry.content.length > 420 || entry.content.split('\n').length > 6

  const photosHtml =
    entry.photos.length > 0
      ? `<div class="journal-photo-grid ${entry.photos.length === 1 ? 'is-single' : ''}">
          ${entry.photos
            .map(
              (ph) => `
            <div class="journal-photo-thumb" data-lightbox-url="${escapeHtml(ph.url)}" data-lightbox-caption="${escapeHtml(ph.caption || entry.title)}">
              <img src="${escapeHtml(ph.url)}" alt="${escapeHtml(ph.caption || entry.title)}" loading="lazy" />
            </div>`
            )
            .join('')}
        </div>`
      : ''

  const personsHtml =
    entry.persons.length > 0
      ? `<div class="journal-person-chips">
          ${entry.persons
            .map(
              (p) => `
            <button type="button" class="journal-person-chip" data-filter-person="${p.id}" title="Xem tất cả kỷ niệm của ${escapeHtml(p.name)}">
              <span class="journal-person-dot ${p.gender === 'M' ? 'is-male' : p.gender === 'F' ? 'is-female' : ''}">${escapeHtml(personInitials(p.name))}</span>
              <span>${escapeHtml(p.name)}</span>
            </button>`
            )
            .join('')}
        </div>`
      : ''

  const actionsHtml = entry.canEdit
    ? `<div class="d-flex gap-1">
        <button type="button" class="btn btn-sm btn-outline-secondary" data-edit-entry="${entry.id}">Sửa</button>
        <button type="button" class="btn btn-sm btn-outline-danger" data-delete-entry="${entry.id}">Xóa</button>
      </div>`
    : ''

  return `
    <article class="journal-entry-card ${entry.pinned ? 'is-pinned' : ''}" id="entry-${entry.id}">
      <div class="journal-entry-header">
        <div class="journal-entry-meta">
          ${entry.pinned ? '<span class="badge bg-orange-lt">📌 Đã ghim</span>' : ''}
          <span class="journal-cat-badge">${cat.icon} ${cat.label}</span>
          <span>📅 ${formatDateVi(entry.entryDate)}</span>
          ${entry.lunarDateText ? `<span>• 🌙 ${escapeHtml(entry.lunarDateText)}</span>` : ''}
          ${entry.location ? `<span>• 📍 ${escapeHtml(entry.location)}</span>` : ''}
        </div>
        <span class="journal-vis-badge">${vis.icon} ${vis.label}</span>
      </div>

      <div class="journal-entry-body">
        <h3 class="journal-entry-title">${escapeHtml(entry.title)}</h3>
        <div class="journal-entry-content ${isLong ? 'is-clamped' : ''}" data-content-id="${entry.id}">${escapeHtml(entry.content)}</div>
        ${isLong ? `<button type="button" class="btn btn-link btn-sm px-0 mb-2" data-toggle-expand="${entry.id}">Đọc tiếp…</button>` : ''}
        ${photosHtml}
        ${personsHtml}
      </div>

      <div class="journal-entry-footer">
        <span>✍️ Ghi lại bởi <strong>${escapeHtml(entry.authorName)}</strong></span>
        ${actionsHtml}
      </div>
    </article>`
}

function renderFeed() {
  loadingEl.hidden = true
  controlsEl.hidden = false

  if (state.entries.length === 0) {
    feedEl.hidden = true
    emptyEl.hidden = false
    const hasFilter = Boolean(
      state.filters.q.trim() || state.filters.personId || state.filters.category || state.filters.year
    )
    if (hasFilter) {
      emptyTitleEl.textContent = 'Không tìm thấy bài nhật ký phù hợp'
      emptyDescEl.textContent = 'Thử đổi từ khóa hoặc xóa bộ lọc để xem lại toàn bộ nhật ký gia đình.'
      emptyNewEntryBtn.hidden = true
    } else {
      emptyTitleEl.textContent = 'Chưa có trang nhật ký nào'
      emptyDescEl.textContent =
        'Hãy bắt đầu ghi lại một kỷ niệm đẹp, một câu chuyện cũ của ông bà hoặc một dịp sum họp gia đình.'
      emptyNewEntryBtn.hidden = !state.canWrite
    }
    return
  }

  emptyEl.hidden = true
  feedEl.hidden = false

  // Separate pinned entries at top, then group remaining by year
  const pinned = state.entries.filter((e) => e.pinned)
  const regular = state.entries.filter((e) => !e.pinned)

  let html = ''
  if (pinned.length > 0) {
    html += `
      <div class="journal-year-heading">
        <span class="journal-year-badge">📌 Kỷ niệm nổi bật</span>
        <span class="journal-year-line"></span>
      </div>
      ${pinned.map(renderEntryCard).join('')}`
  }

  const byYear = new Map()
  for (const e of regular) {
    const year = e.entryDate ? e.entryDate.slice(0, 4) : 'Khác'
    if (!byYear.has(year)) byYear.set(year, [])
    byYear.get(year).push(e)
  }

  for (const [year, items] of byYear.entries()) {
    html += `
      <div class="journal-year-heading">
        <span class="journal-year-badge">Năm ${escapeHtml(year)}</span>
        <span class="journal-year-line"></span>
      </div>
      ${items.map(renderEntryCard).join('')}`
  }

  feedEl.innerHTML = html

  // Wire card interactions
  feedEl.querySelectorAll('[data-toggle-expand]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const contentEl = feedEl.querySelector(`[data-content-id="${btn.dataset.toggleExpand}"]`)
      if (!contentEl) return
      const expanded = !contentEl.classList.toggle('is-clamped')
      btn.textContent = expanded ? 'Thu gọn' : 'Đọc tiếp…'
    })
  })

  feedEl.querySelectorAll('[data-lightbox-url]').forEach((el) => {
    el.addEventListener('click', () => {
      lightboxImgEl.src = el.dataset.lightboxUrl
      lightboxCaptionEl.textContent = el.dataset.lightboxCaption || ''
      Modal.getOrCreateInstance(lightboxModalEl).show()
    })
  })

  feedEl.querySelectorAll('[data-filter-person]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filters.personId = btn.dataset.filterPerson
      syncUrlFilters()
      loadJournal()
    })
  })

  feedEl.querySelectorAll('[data-edit-entry]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const entry = state.entries.find((e) => e.id === btn.dataset.editEntry)
      if (entry) openEntryModal(entry)
    })
  })

  feedEl.querySelectorAll('[data-delete-entry]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const entry = state.entries.find((e) => e.id === btn.dataset.deleteEntry)
      if (!entry) return
      if (!window.confirm(`Xóa bài nhật ký "${entry.title}"? Hành động này không thể hoàn tác.`)) return
      try {
        await apiFetch(`/api/families/${familyId}/journal/${entry.id}`, { method: 'DELETE' })
        showFeedback('Đã xóa bài nhật ký.')
        await loadJournal()
      } catch (err) {
        showError(err instanceof ApiError ? err.message : 'Không xóa được bài nhật ký.')
      }
    })
  })
}

function renderPersonPicker() {
  const q = personTagSearchEl.value.trim().toLowerCase()
  const selected = state.persons.filter((p) => state.selectedPersonIds.has(p.id))

  selectedPersonsChipsEl.innerHTML =
    selected.length === 0
      ? '<span class="small text-secondary">Chưa gắn thẻ thành viên nào (tùy chọn).</span>'
      : selected
          .map(
            (p) => `
          <span class="journal-selected-chip">
            ${escapeHtml(p.name)}
            <button type="button" data-untag-person="${p.id}" aria-label="Bỏ gắn thẻ ${escapeHtml(p.name)}">×</button>
          </span>`
          )
          .join('')

  selectedPersonsChipsEl.querySelectorAll('[data-untag-person]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedPersonIds.delete(btn.dataset.untagPerson)
      renderPersonPicker()
    })
  })

  const filtered = state.persons.filter((p) => !q || p.name.toLowerCase().includes(q))
  if (filtered.length === 0) {
    personTagListEl.innerHTML = '<span class="small text-secondary p-1">Không tìm thấy thành viên nào.</span>'
    return
  }

  personTagListEl.innerHTML = filtered
    .slice(0, 80)
    .map((p) => {
      const active = state.selectedPersonIds.has(p.id)
      return `<button type="button" class="journal-picker-item ${active ? 'is-selected' : ''}" data-toggle-person="${p.id}">${escapeHtml(p.name)}</button>`
    })
    .join('')

  personTagListEl.querySelectorAll('[data-toggle-person]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.togglePerson
      if (state.selectedPersonIds.has(id)) {
        state.selectedPersonIds.delete(id)
      } else {
        state.selectedPersonIds.add(id)
      }
      renderPersonPicker()
    })
  })
}

function renderPhotoPreviews() {
  const activeExisting = state.existingPhotos.filter((p) => !state.removedPhotoIds.has(p.id))
  existingPhotosPreviewEl.innerHTML = activeExisting
    .map(
      (p) => `
      <div class="journal-upload-item">
        <img src="${escapeHtml(p.url)}" alt="Ảnh đã lưu" />
        <button type="button" class="journal-upload-remove" data-remove-existing-photo="${p.id}" title="Xóa ảnh này">×</button>
      </div>`
    )
    .join('')

  existingPhotosPreviewEl.querySelectorAll('[data-remove-existing-photo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.removedPhotoIds.add(btn.dataset.removeExistingPhoto)
      renderPhotoPreviews()
    })
  })

  pendingPhotosPreviewEl.innerHTML = state.pendingFiles
    .map(
      (item, idx) => `
      <div class="journal-upload-item">
        <img src="${item.previewUrl}" alt="Ảnh sắp tải lên" />
        <button type="button" class="journal-upload-remove" data-remove-pending-photo="${idx}" title="Bỏ ảnh này">×</button>
      </div>`
    )
    .join('')

  pendingPhotosPreviewEl.querySelectorAll('[data-remove-pending-photo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.removePendingPhoto)
      const [removed] = state.pendingFiles.splice(idx, 1)
      if (removed) URL.revokeObjectURL(removed.previewUrl)
      renderPhotoPreviews()
    })
  })
}

function clearPendingFiles() {
  for (const item of state.pendingFiles) URL.revokeObjectURL(item.previewUrl)
  state.pendingFiles = []
  entryPhotosInput.value = ''
}

function updateLunarHint() {
  if (!entryLunarHint) return
  const val = entryDateInput.value
  const m = val && val.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) {
    entryLunarHint.textContent = ''
    return
  }
  const lunar = solarToLunar(Number(m[3]), Number(m[2]), Number(m[1]))
  const formatted = formatLunarShort(lunar.day, lunar.month, lunar.leap)
  entryLunarHint.innerHTML = `Âm lịch tương ứng: <button type="button" class="btn btn-link btn-sm p-0 align-baseline" id="fill-lunar-btn">${formatted}</button>`
  document.getElementById('fill-lunar-btn')?.addEventListener('click', () => {
    entryLunarInput.value = formatted
  })
}

function openEntryModal(entry = null, preset = null) {
  entryFormError.classList.add('d-none')
  clearPendingFiles()
  state.removedPhotoIds.clear()
  personTagSearchEl.value = ''

  const privateOption = entryVisibilityInput.querySelector('option[value="private"]')

  if (entry) {
    state.editingEntryId = entry.id
    entryModalTitle.textContent = 'Chỉnh sửa nhật ký'
    entrySubmitBtn.textContent = 'Lưu thay đổi'
    entryTitleInput.value = entry.title
    entryCategoryInput.value = entry.category
    entryDateInput.value = entry.entryDate || todayIso()
    entryLunarInput.value = entry.lunarDateText || ''
    entryLocationInput.value = entry.location || ''
    entryVisibilityInput.value = entry.visibility
    entryContentInput.value = entry.content
    entryPinnedInput.checked = Boolean(entry.pinned)
    state.selectedPersonIds = new Set(entry.persons.map((p) => p.id))
    state.existingPhotos = [...entry.photos]
    if (privateOption) privateOption.disabled = entry.authorUserId !== state.currentUserId
  } else {
    state.editingEntryId = null
    entryModalTitle.textContent = 'Viết nhật ký / hồi ký'
    entrySubmitBtn.textContent = 'Lưu nhật ký'
    entryForm.reset()
    entryTitleInput.value = preset?.title || ''
    entryCategoryInput.value = preset?.category || 'memory'
    entryDateInput.value = todayIso()
    entryVisibilityInput.value = 'family'
    entryPinnedInput.checked = false
    state.selectedPersonIds = new Set(state.filters.personId ? [state.filters.personId] : [])
    state.existingPhotos = []
    if (privateOption) privateOption.disabled = false
  }

  updateLunarHint()
  renderPersonPicker()
  renderPhotoPreviews()
  Modal.getOrCreateInstance(entryModalEl).show()
}

async function loadJournal() {
  errorEl.hidden = true
  try {
    const data = await apiFetch(buildJournalApiUrl())
    state.family = data.family
    state.canWrite = data.canWrite
    state.currentUserId = data.currentUserId
    state.persons = data.persons || []
    state.years = data.years || []
    state.onThisDay = data.onThisDay || []
    state.entries = data.entries || []
    state.totalCount = data.totalCount ?? state.entries.length

    familyNameEl.textContent = `Nhật ký gia phả ${data.family.name}`
    document.title = `Nhật ký ${data.family.name} — Gia Phả`
    newEntryBtn.hidden = !state.canWrite

    renderOnThisDay()
    renderPrompts()
    renderFilterOptions()
    renderFeed()
  } catch (err) {
    loadingEl.hidden = true
    showError(err instanceof ApiError ? err.message : 'Không tải được nhật ký gia đình.')
  }
}

// Event listeners
newEntryBtn.addEventListener('click', () => openEntryModal(null))
emptyNewEntryBtn.addEventListener('click', () => openEntryModal(null))

shufflePromptsBtn.addEventListener('click', () => {
  state.promptOffset = (state.promptOffset + 4) % WRITING_PROMPTS.length
  renderPrompts()
})

let searchTimer = null
filterSearchEl.addEventListener('input', () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    state.filters.q = filterSearchEl.value
    syncUrlFilters()
    loadJournal()
  }, 260)
})

filterPersonEl.addEventListener('change', () => {
  state.filters.personId = filterPersonEl.value
  syncUrlFilters()
  loadJournal()
})

filterYearEl.addEventListener('change', () => {
  state.filters.year = filterYearEl.value
  syncUrlFilters()
  loadJournal()
})

filterCategoriesEl.querySelectorAll('.journal-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.filters.category = btn.dataset.category
    syncUrlFilters()
    loadJournal()
  })
})

clearFiltersBtn.addEventListener('click', () => {
  state.filters = { q: '', personId: '', category: '', year: '' }
  syncUrlFilters()
  loadJournal()
})

personTagSearchEl.addEventListener('input', renderPersonPicker)
entryDateInput.addEventListener('change', updateLunarHint)

entryPhotosInput.addEventListener('change', () => {
  const existingCount = state.existingPhotos.length - state.removedPhotoIds.size
  const remaining = Math.max(0, 10 - existingCount - state.pendingFiles.length)
  const files = Array.from(entryPhotosInput.files || []).slice(0, remaining)
  for (const file of files) {
    state.pendingFiles.push({ file, previewUrl: URL.createObjectURL(file) })
  }
  entryPhotosInput.value = ''
  renderPhotoPreviews()
})

entryForm.addEventListener('submit', async (e) => {
  e.preventDefault()
  entryFormError.classList.add('d-none')
  entrySubmitBtn.disabled = true
  const originalBtnText = entrySubmitBtn.textContent
  entrySubmitBtn.textContent = 'Đang lưu…'

  try {
    const payload = {
      title: entryTitleInput.value.trim(),
      content: entryContentInput.value.trim(),
      category: entryCategoryInput.value,
      entryDate: entryDateInput.value || todayIso(),
      lunarDateText: entryLunarInput.value.trim() || null,
      location: entryLocationInput.value.trim() || null,
      visibility: entryVisibilityInput.value,
      pinned: entryPinnedInput.checked,
      personIds: [...state.selectedPersonIds],
    }

    let entryId = state.editingEntryId
    if (entryId) {
      await apiFetch(`/api/families/${familyId}/journal/${entryId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      })
    } else {
      const res = await apiFetch(`/api/families/${familyId}/journal`, {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      entryId = res.entry.id
    }

    // Delete any removed existing photos
    for (const photoId of state.removedPhotoIds) {
      await apiFetch(`/api/families/${familyId}/journal/${entryId}/photos/${photoId}`, {
        method: 'DELETE',
      }).catch(() => {})
    }

    // Upload newly selected photos
    for (const item of state.pendingFiles) {
      const uploadFile = await compressImageIfNeeded(item.file)
      const res = await fetch(`/api/families/${familyId}/journal/${entryId}/photos`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': uploadFile.type || 'image/jpeg' },
        body: uploadFile,
      })
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new ApiError(body?.error || 'Không tải được ảnh lên.', res.status)
      }
    }

    clearPendingFiles()
    Modal.getOrCreateInstance(entryModalEl).hide()
    showFeedback(state.editingEntryId ? 'Đã cập nhật bài nhật ký.' : 'Đã lưu trang nhật ký mới!')
    await loadJournal()
  } catch (err) {
    entryFormError.textContent = err instanceof ApiError ? err.message : 'Không lưu được bài nhật ký.'
    entryFormError.classList.remove('d-none')
  } finally {
    entrySubmitBtn.disabled = false
    entrySubmitBtn.textContent = originalBtnText
  }
})

async function init() {
  let me = null
  try {
    ;({ user: me } = await apiFetch('/api/auth/me'))
  } catch {
    // Public/shared view without login is allowed
  }

  mountAppShell({ activeHref: '/trees.html', userEmail: me?.email || '', isAdmin: Boolean(me?.isAdmin) })
  if (me && personalJournalLink) personalJournalLink.hidden = false

  if (!familyId) {
    loadingEl.hidden = true
    showError('Thiếu mã gia phả. Hãy mở Nhật ký từ trang Cây gia phả của bạn.')
    return
  }

  const navQs = new URLSearchParams({ family: familyId, ...Object.fromEntries(accessParams) }).toString()
  backTreeLink.href = `/tree.html?${navQs}`
  tombMapLink.href = `/tomb-map.html?${navQs}`

  await loadJournal()
}

init()

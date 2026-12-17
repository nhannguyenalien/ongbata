import '@tabler/core/dist/css/tabler.min.css'
import './style.css'
import './journal.css'
import { Modal } from '@tabler/core/dist/js/tabler.esm.js'
import { mountAppShell } from './lib/shell.js'
import { apiFetch, ApiError } from './lib/api.js'

const CATEGORY_META = {
  daily: { label: 'Thường ngày', icon: '📝' },
  gratitude: { label: 'Biết ơn', icon: '🙏' },
  reflection: { label: 'Suy ngẫm', icon: '💭' },
  family: { label: 'Gia đình', icon: '🏡' },
  work: { label: 'Công việc', icon: '💼' },
  travel: { label: 'Chuyến đi', icon: '✈️' },
}

const MOOD_META = {
  happy: { label: 'Vui vẻ', icon: '😊' },
  grateful: { label: 'Biết ơn', icon: '🙏' },
  calm: { label: 'Bình yên', icon: '😌' },
  nostalgic: { label: 'Hoài niệm', icon: '🥹' },
  thoughtful: { label: 'Suy tư', icon: '🤔' },
  sad: { label: 'Trầm lắng', icon: '😔' },
}

const PERSONAL_PROMPTS = [
  { title: '3 điều nhỏ bé khiến mình biết ơn hôm nay', category: 'gratitude', mood: 'grateful' },
  { title: 'Một khoảnh khắc trong ngày làm mình mỉm cười', category: 'daily', mood: 'happy' },
  { title: 'Điều mình muốn nhắn gửi cho bản thân 1 năm nữa', category: 'reflection', mood: 'thoughtful' },
  { title: 'Một bài học đáng nhớ gần đây', category: 'reflection', mood: 'calm' },
  { title: 'Một cuộc trò chuyện ý nghĩa với người thân hôm nay', category: 'family', mood: 'grateful' },
  { title: 'Điều đang khiến mình trăn trở và cách buông nhẹ nó', category: 'reflection', mood: 'thoughtful' },
  { title: 'Kế hoạch hoặc mục tiêu mình muốn hoàn thành tháng này', category: 'work', mood: 'calm' },
  { title: 'Một nơi mình đã đi qua và muốn quay lại', category: 'travel', mood: 'nostalgic' },
]

const params = new URLSearchParams(window.location.search)

const state = {
  stats: null,
  years: [],
  onThisDay: [],
  families: [],
  entries: [],
  totalCount: 0,
  filters: {
    q: params.get('q') || '',
    category: params.get('category') || '',
    mood: params.get('mood') || '',
    year: params.get('year') || '',
  },
  editingEntryId: null,
  selectedMood: null,
  existingPhotos: [],
  removedPhotoIds: new Set(),
  pendingFiles: [],
  promptOffset: 0,
}

// DOM refs
const newEntryBtn = document.getElementById('new-entry-btn')
const emptyNewEntryBtn = document.getElementById('empty-new-entry-btn')
const switcherEl = document.getElementById('family-journal-switcher')
const switcherLinksEl = document.getElementById('family-journal-links')
const errorEl = document.getElementById('journal-error')
const feedbackEl = document.getElementById('journal-feedback')
const statsEl = document.getElementById('journal-stats')
const statTotalEl = document.getElementById('stat-total')
const statMonthEl = document.getElementById('stat-month')
const statStreakEl = document.getElementById('stat-streak')
const statTopMoodEl = document.getElementById('stat-top-mood')
const otdCard = document.getElementById('on-this-day-card')
const otdDateEl = document.getElementById('on-this-day-date')
const otdListEl = document.getElementById('on-this-day-list')
const promptsListEl = document.getElementById('prompts-list')
const shufflePromptsBtn = document.getElementById('shuffle-prompts-btn')
const controlsEl = document.getElementById('journal-controls')
const filterSearchEl = document.getElementById('filter-search')
const filterMoodEl = document.getElementById('filter-mood')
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
const moodPickerEl = document.getElementById('mood-picker')
const entryTitleInput = document.getElementById('entry-title')
const entryCategoryInput = document.getElementById('entry-category')
const entryDateInput = document.getElementById('entry-date')
const entryLocationInput = document.getElementById('entry-location')
const entryContentInput = document.getElementById('entry-content')
const entryPinnedInput = document.getElementById('entry-pinned')
const entrySubmitBtn = document.getElementById('entry-submit-btn')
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
  return y && m && d ? `${d}/${m}/${y}` : isoDate
}

function todayIso() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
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

function buildApiUrl() {
  const qs = new URLSearchParams()
  if (state.filters.category) qs.set('category', state.filters.category)
  if (state.filters.mood) qs.set('mood', state.filters.mood)
  if (state.filters.year) qs.set('year', state.filters.year)
  if (state.filters.q.trim()) qs.set('q', state.filters.q.trim())
  const suffix = qs.toString()
  return `/api/journal${suffix ? `?${suffix}` : ''}`
}

function syncUrlFilters() {
  const next = new URLSearchParams()
  if (state.filters.category) next.set('category', state.filters.category)
  if (state.filters.mood) next.set('mood', state.filters.mood)
  if (state.filters.year) next.set('year', state.filters.year)
  if (state.filters.q.trim()) next.set('q', state.filters.q.trim())
  const suffix = next.toString()
  window.history.replaceState(null, '', suffix ? `${window.location.pathname}?${suffix}` : window.location.pathname)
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
    canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.84))
    if (blob && blob.size < file.size) {
      return new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' })
    }
  } catch {
    // Fallback
  }
  return file
}

function renderFamilySwitcher() {
  if (state.families.length === 0) {
    switcherEl.hidden = true
    return
  }
  switcherEl.hidden = false
  switcherLinksEl.innerHTML = state.families
    .map((f) => `<a href="/journal.html?family=${f.id}" class="btn btn-sm btn-outline-secondary">📖 ${escapeHtml(f.name)}</a>`)
    .join('')
}

function renderStats() {
  if (!state.stats) return
  statsEl.hidden = false
  statTotalEl.textContent = String(state.stats.totalEntries)
  statMonthEl.textContent = String(state.stats.entriesThisMonth)
  statStreakEl.textContent = `${state.stats.currentStreak} ngày`

  const moodEntries = Object.entries(state.stats.moodCounts || {}).sort((a, b) => b[1] - a[1])
  if (moodEntries.length > 0 && MOOD_META[moodEntries[0][0]]) {
    const top = MOOD_META[moodEntries[0][0]]
    statTopMoodEl.textContent = `${top.icon} ${top.label}`
  } else {
    statTopMoodEl.textContent = '—'
  }
}

function renderPrompts() {
  const slice = []
  for (let i = 0; i < 4; i++) {
    slice.push(PERSONAL_PROMPTS[(state.promptOffset + i) % PERSONAL_PROMPTS.length])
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
      openEntryModal(null, prompt)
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
  const prevYear = state.filters.year
  filterYearEl.innerHTML =
    '<option value="">Tất cả các năm</option>' +
    state.years.map((y) => `<option value="${y}">Năm ${y}</option>`).join('')
  filterYearEl.value = prevYear

  filterMoodEl.value = state.filters.mood
  filterSearchEl.value = state.filters.q
  filterCategoriesEl.querySelectorAll('.journal-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.category === state.filters.category)
  })

  const hasFilter = Boolean(
    state.filters.q.trim() || state.filters.mood || state.filters.category || state.filters.year
  )
  activeFilterBar.hidden = !hasFilter
  if (hasFilter) {
    const parts = [`Hiển thị ${state.entries.length} / ${state.totalCount} bài`]
    if (state.filters.mood && MOOD_META[state.filters.mood]) {
      parts.push(`Tâm trạng: ${MOOD_META[state.filters.mood].label}`)
    }
    if (state.filters.category && CATEGORY_META[state.filters.category]) {
      parts.push(`Chủ đề: ${CATEGORY_META[state.filters.category].label}`)
    }
    if (state.filters.year) parts.push(`Năm ${state.filters.year}`)
    filterSummaryEl.textContent = parts.join(' • ')
  }
}

function renderEntryCard(entry) {
  const cat = CATEGORY_META[entry.category] || CATEGORY_META.daily
  const mood = entry.mood && MOOD_META[entry.mood] ? MOOD_META[entry.mood] : null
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

  return `
    <article class="journal-entry-card ${entry.pinned ? 'is-pinned' : ''}" id="entry-${entry.id}">
      <div class="journal-entry-header">
        <div class="journal-entry-meta">
          ${entry.pinned ? '<span class="badge bg-orange-lt">📌 Đã ghim</span>' : ''}
          <span class="journal-cat-badge">${cat.icon} ${cat.label}</span>
          ${mood ? `<span class="journal-mood-badge">${mood.icon} ${mood.label}</span>` : ''}
          <span>📅 ${formatDateVi(entry.entryDate)}</span>
          ${entry.location ? `<span>• 📍 ${escapeHtml(entry.location)}</span>` : ''}
        </div>
        <span class="journal-vis-badge">🔒 Riêng tư</span>
      </div>

      <div class="journal-entry-body">
        <h3 class="journal-entry-title">${escapeHtml(entry.title)}</h3>
        <div class="journal-entry-content ${isLong ? 'is-clamped' : ''}" data-content-id="${entry.id}">${escapeHtml(entry.content)}</div>
        ${isLong ? `<button type="button" class="btn btn-link btn-sm px-0 mb-2" data-toggle-expand="${entry.id}">Đọc tiếp…</button>` : ''}
        ${photosHtml}
      </div>

      <div class="journal-entry-footer">
        <span class="text-secondary small">Chỉ mình bạn xem được</span>
        <div class="d-flex gap-1">
          <button type="button" class="btn btn-sm btn-outline-secondary" data-edit-entry="${entry.id}">Sửa</button>
          <button type="button" class="btn btn-sm btn-outline-danger" data-delete-entry="${entry.id}">Xóa</button>
        </div>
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
      state.filters.q.trim() || state.filters.mood || state.filters.category || state.filters.year
    )
    if (hasFilter) {
      emptyTitleEl.textContent = 'Không tìm thấy bài nhật ký phù hợp'
      emptyDescEl.textContent = 'Thử đổi từ khóa hoặc xóa bộ lọc để xem lại toàn bộ nhật ký cá nhân.'
      emptyNewEntryBtn.hidden = true
    } else {
      emptyTitleEl.textContent = 'Cuốn nhật ký của bạn đang chờ trang đầu tiên'
      emptyDescEl.textContent =
        'Mọi ghi chép ở đây đều ở chế độ riêng tư tuyệt đối — chỉ riêng tài khoản của bạn mới xem được.'
      emptyNewEntryBtn.hidden = false
    }
    return
  }

  emptyEl.hidden = true
  feedEl.hidden = false

  const pinned = state.entries.filter((e) => e.pinned)
  const regular = state.entries.filter((e) => !e.pinned)

  let html = ''
  if (pinned.length > 0) {
    html += `
      <div class="journal-year-heading">
        <span class="journal-year-badge">📌 Đã ghim</span>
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
      if (!window.confirm(`Xóa bài nhật ký "${entry.title}"?`)) return
      try {
        await apiFetch(`/api/journal/${entry.id}`, { method: 'DELETE' })
        showFeedback('Đã xóa bài nhật ký.')
        await loadJournal()
      } catch (err) {
        showError(err instanceof ApiError ? err.message : 'Không xóa được bài nhật ký.')
      }
    })
  })
}

function renderMoodPicker() {
  moodPickerEl.querySelectorAll('.journal-mood-btn').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.mood === state.selectedMood)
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

function openEntryModal(entry = null, preset = null) {
  entryFormError.classList.add('d-none')
  clearPendingFiles()
  state.removedPhotoIds.clear()

  if (entry) {
    state.editingEntryId = entry.id
    entryModalTitle.textContent = 'Chỉnh sửa nhật ký'
    entrySubmitBtn.textContent = 'Lưu thay đổi'
    entryTitleInput.value = entry.title
    entryCategoryInput.value = entry.category
    entryDateInput.value = entry.entryDate || todayIso()
    entryLocationInput.value = entry.location || ''
    entryContentInput.value = entry.content
    entryPinnedInput.checked = Boolean(entry.pinned)
    state.selectedMood = entry.mood || null
    state.existingPhotos = [...entry.photos]
  } else {
    state.editingEntryId = null
    entryModalTitle.textContent = 'Viết nhật ký cá nhân'
    entrySubmitBtn.textContent = 'Lưu nhật ký'
    entryForm.reset()
    entryTitleInput.value = preset?.title || ''
    entryCategoryInput.value = preset?.category || 'daily'
    entryDateInput.value = todayIso()
    entryPinnedInput.checked = false
    state.selectedMood = preset?.mood || null
    state.existingPhotos = []
  }

  renderMoodPicker()
  renderPhotoPreviews()
  Modal.getOrCreateInstance(entryModalEl).show()
}

async function loadJournal() {
  errorEl.hidden = true
  try {
    const data = await apiFetch(buildApiUrl())
    state.stats = data.stats
    state.years = data.years || []
    state.onThisDay = data.onThisDay || []
    state.families = data.families || []
    state.entries = data.entries || []
    state.totalCount = data.totalCount ?? state.entries.length

    renderFamilySwitcher()
    renderStats()
    renderOnThisDay()
    renderPrompts()
    renderFilterOptions()
    renderFeed()
  } catch (err) {
    loadingEl.hidden = true
    showError(err instanceof ApiError ? err.message : 'Không tải được nhật ký cá nhân.')
  }
}

// Event listeners
newEntryBtn.addEventListener('click', () => openEntryModal(null))
emptyNewEntryBtn.addEventListener('click', () => openEntryModal(null))

shufflePromptsBtn.addEventListener('click', () => {
  state.promptOffset = (state.promptOffset + 4) % PERSONAL_PROMPTS.length
  renderPrompts()
})

moodPickerEl.querySelectorAll('.journal-mood-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.selectedMood = state.selectedMood === btn.dataset.mood ? null : btn.dataset.mood
    renderMoodPicker()
  })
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

filterMoodEl.addEventListener('change', () => {
  state.filters.mood = filterMoodEl.value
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
  state.filters = { q: '', category: '', mood: '', year: '' }
  syncUrlFilters()
  loadJournal()
})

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
  const originalText = entrySubmitBtn.textContent
  entrySubmitBtn.textContent = 'Đang lưu…'

  try {
    const payload = {
      title: entryTitleInput.value.trim(),
      content: entryContentInput.value.trim(),
      category: entryCategoryInput.value,
      mood: state.selectedMood || null,
      entryDate: entryDateInput.value || todayIso(),
      location: entryLocationInput.value.trim() || null,
      pinned: entryPinnedInput.checked,
    }

    let entryId = state.editingEntryId
    if (entryId) {
      await apiFetch(`/api/journal/${entryId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      })
    } else {
      const res = await apiFetch('/api/journal', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      entryId = res.entry.id
    }

    for (const photoId of state.removedPhotoIds) {
      await apiFetch(`/api/journal/${entryId}/photos/${photoId}`, { method: 'DELETE' }).catch(() => {})
    }

    for (const item of state.pendingFiles) {
      const uploadFile = await compressImageIfNeeded(item.file)
      const res = await fetch(`/api/journal/${entryId}/photos`, {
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
    showFeedback(state.editingEntryId ? 'Đã cập nhật nhật ký.' : 'Đã lưu trang nhật ký mới!')
    await loadJournal()
  } catch (err) {
    entryFormError.textContent = err instanceof ApiError ? err.message : 'Không lưu được bài nhật ký.'
    entryFormError.classList.remove('d-none')
  } finally {
    entrySubmitBtn.disabled = false
    entrySubmitBtn.textContent = originalText
  }
})

async function init() {
  let me
  try {
    ;({ user: me } = await apiFetch('/api/auth/me'))
  } catch {
    window.location.href = `/?next=${encodeURIComponent('/personal-journal.html')}`
    return
  }

  mountAppShell({ activeHref: '/personal-journal.html', userEmail: me.email, isAdmin: Boolean(me.isAdmin) })
  await loadJournal()
}

init()

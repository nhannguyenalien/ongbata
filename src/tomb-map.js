import '@tabler/core/dist/css/tabler.min.css'
import 'leaflet/dist/leaflet.css'
import './style.css'
import './tomb-map.css'
import L from 'leaflet'
import { Modal } from '@tabler/core/dist/js/tabler.esm.js'
import { mountAppShell } from './lib/shell.js'
import { apiFetch, ApiError } from './lib/api.js'

const params = new URL(location.href).searchParams
const isDemo = params.get('demo') === '1'
const isEmbed = params.get('embed') === '1'
if (isEmbed) document.body.classList.add('tomb-embed')
const familyId = isDemo ? 'demo' : params.get('family')
const initialGraveId = params.get('grave')

const DEMO_TOMB_DATA = {
  family: { id: 'demo', name: 'Khu lăng mộ mẫu Họ Nguyễn Văn (6 phần mộ đã định vị GPS)' },
  graves: [
    { id: 'demo-p01', name: 'Nguyễn Văn Đức (Cụ Tổ)', generation: 1, deathDateText: '22/09/1986', latitude: 16.4328, longitude: 107.5612 },
    { id: 'demo-p02', name: 'Trần Thị Bình (Cụ Bà)', generation: 1, deathDateText: '10/11/1991', latitude: 16.43295, longitude: 107.56142 },
    { id: 'demo-p03', name: 'Nguyễn Văn Minh (Ông Nội)', generation: 2, deathDateText: '18/04/2016', latitude: 16.43245, longitude: 107.56105 },
    { id: 'demo-p04', name: 'Lê Thị Hoa (Bà Nội)', generation: 2, deathDateText: '15/01/2022', latitude: 16.43252, longitude: 107.56125 },
    { id: 'demo-p05', name: 'Nguyễn Văn Thành (Ông Chú)', generation: 2, deathDateText: '03/07/2019', latitude: 16.43218, longitude: 107.56155 },
    { id: 'demo-p08', name: 'Đặng Quốc Tuấn (Ông Dượng)', generation: 2, deathDateText: '12/12/2020', latitude: 16.43235, longitude: 107.56185 },
  ],
}
const familyPath = new URLSearchParams({ family: familyId || '' })
const accessParams = new URLSearchParams()
if (params.has('vp')) {
  familyPath.set('vp', params.get('vp'))
  accessParams.set('vp', params.get('vp'))
}
if (params.has('t')) {
  accessParams.set('t', params.get('t'))
}

const byId = (id) => document.getElementById(id)
const errorEl = byId('map-error')
const shareFeedback = byId('share-feedback')
const pinSuccessBanner = byId('pin-success-banner')

function searchable(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
}

function formatDistance(meters) {
  const number = Intl.NumberFormat('vi', { maximumFractionDigits: 1 })
  return meters < 1000 ? `${Math.round(meters)} m` : `${number.format(meters / 1000)} km`
}

async function shareOrCopyUrl(url, title, text) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url })
      return 'shared'
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled'
    }
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(url)
    return 'copied'
  }
  window.prompt('Sao chép đường dẫn này để gửi qua Zalo:', url)
  return 'copied'
}

function renderMap({ family, initialGraves, initialDeceased, canPinLocation, canApprove, canCreateShare, initialPendingProposals = [] }) {
  byId('grave-workspace').hidden = false
  byId('grave-guide').hidden = false

  const search = byId('grave-search')
  const list = byId('grave-list')
  const locate = byId('locate-me')
  const status = byId('location-status')
  // Strictly keep the map zoomed into Vietnam mainland (minZoom 13, no sea/ocean or disputed island views).
  const VIETNAM_MAINLAND_BOUNDS = L.latLngBounds([8.45, 102.15], [23.35, 109.45])
  const map = L.map('map', {
    minZoom: 13,
    maxZoom: 20,
    maxBounds: VIETNAM_MAINLAND_BOUNDS,
    maxBoundsViscosity: 1.0,
  }).setView([16.4326, 107.5614], 17)

  const satelliteLayer = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
      maxNativeZoom: 19,
      maxZoom: 20,
      attribution: 'Ảnh vệ tinh &copy; Esri',
    }
  )
  const streetLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxNativeZoom: 19,
    maxZoom: 20,
    attribution: '&copy; OpenStreetMap',
  })

  satelliteLayer.addTo(map)
  L.control.layers({ 'Vệ tinh (Khuyên dùng)': satelliteLayer, 'Đường phố': streetLayer }, null, { position: 'topright' }).addTo(map)
  L.control.scale({ imperial: false }).addTo(map)

  const graveLayer = L.layerGroup().addTo(map)
  const icon = L.divIcon({ className: 'grave-pin', iconSize: [24, 24], iconAnchor: [12, 12] })

  let deceasedList = [...initialDeceased]
  let pendingProposals = [...initialPendingProposals]
  let entries = []
  let shown = []
  let selected
  let userLocation
  let accuracyCircle
  let userMarker
  let previewProposalMarker

  function makeEntry(grave) {
    const name = grave.name || 'Chưa có tên'
    const point = L.latLng(grave.latitude, grave.longitude)
    const marker = L.marker(point, { icon, title: name, alt: name })
    const label = document.createElement('span')
    label.textContent = name
    const entry = { grave, name, point, marker, label, searchKey: searchable(name) }
    marker.on('click', () => select(entry))
    return entry
  }

  entries = initialGraves.map(makeEntry)
  shown = entries

  function buildShareUrl(extraGraveId, tokenOverride) {
    const url = new URL('/tomb-map.html', location.origin)
    url.searchParams.set('family', familyId)
    const token = tokenOverride || params.get('t')
    if (token) url.searchParams.set('t', token)
    else if (params.has('vp')) url.searchParams.set('vp', params.get('vp'))
    if (extraGraveId) url.searchParams.set('grave', extraGraveId)
    return url.href
  }

  function renderSelection() {
    byId('grave-selection').hidden = !selected
    if (!selected) return
    const detail = [
      selected.grave.generation ? `Đời thứ ${selected.grave.generation}` : '',
      selected.grave.deathDateText || selected.grave.deathDate ? `Mất ${selected.grave.deathDateText || selected.grave.deathDate}` : '',
    ].filter(Boolean)
    const directions = new URL('https://www.google.com/maps/dir/')
    directions.search = new URLSearchParams({
      api: '1',
      destination: `${selected.point.lat},${selected.point.lng}`,
      travelmode: 'walking',
      dir_action: 'navigate',
    })
    if (userLocation) {
      detail.push(`Cách ${formatDistance(userLocation.distanceTo(selected.point))}`)
      directions.searchParams.set('origin', `${userLocation.lat},${userLocation.lng}`)
    }
    byId('selected-name').textContent = selected.name
    byId('selected-details').textContent = detail.length ? detail.join(' · ') : 'Nhấn nút bên phải để mở chỉ đường'
    byId('grave-directions').href = directions.href

    const photoLink = byId('selected-photo-link')
    const photoImg = byId('selected-photo')
    if (selected.grave.photoUrl) {
      const photoUrl = new URL(selected.grave.photoUrl, location.origin)
      if (params.has('t')) photoUrl.searchParams.set('t', params.get('t'))
      else if (params.has('vp')) photoUrl.searchParams.set('vp', params.get('vp'))
      photoImg.src = photoUrl.href
      photoLink.href = photoUrl.href
      photoLink.hidden = false
    } else {
      photoLink.hidden = true
      photoImg.removeAttribute('src')
    }
  }

  function updateLabels() {
    for (const entry of shown) {
      const permanent = entry === selected || shown.length <= 8 || map.getZoom() >= 17
      if (entry.marker.getTooltip()?.options.permanent === permanent) continue
      entry.marker.unbindTooltip()
      entry.marker.bindTooltip(entry.label, { permanent, direction: 'top', offset: [0, -14] })
    }
  }

  function select(entry) {
    selected?.marker.setZIndexOffset(0)
    selected = entry
    selected.marker.setZIndexOffset(500)
    for (const item of shown) item.button?.setAttribute('aria-pressed', String(item === selected))
    map.setView(entry.point, Math.max(map.getZoom(), 18))
    renderSelection()
    updateLabels()
  }

  function fitGraves() {
    if (shown.length) {
      const bounds = L.latLngBounds(shown.map((entry) => entry.point))
      const targetZoom = map.getBoundsZoom(bounds, false, L.point(42, 46))
      if (targetZoom < 13) {
        map.setView(shown[0].point, 17)
      } else {
        map.fitBounds(bounds, {
          padding: [42, 46],
          maxZoom: 18,
        })
      }
    }
  }

  function renderResults() {
    const query = search.value.trim()
    const terms = query ? searchable(query).split(/\s+/) : []
    shown = terms.length ? entries.filter((entry) => terms.every((term) => entry.searchKey.includes(term))) : entries
    if (!shown.includes(selected)) {
      selected?.marker.setZIndexOffset(0)
      selected = undefined
    }
    graveLayer.clearLayers()
    list.replaceChildren()
    for (const entry of shown) {
      graveLayer.addLayer(entry.marker)
      const row = document.createElement('li')
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'grave-result'
      button.setAttribute('aria-pressed', String(entry === selected))

      const meta = document.createElement('span')
      meta.className = 'grave-result-meta'
      meta.textContent = entry.name
      const death = entry.grave.deathDateText || entry.grave.deathDate
      const subParts = [
        entry.grave.generation ? `Đời thứ ${entry.grave.generation}` : '',
        death ? `Mất ${death}` : '',
      ].filter(Boolean)
      if (subParts.length) {
        const date = document.createElement('small')
        date.textContent = subParts.join(' · ')
        meta.append(date)
      }

      const arrow = document.createElement('span')
      arrow.className = 'grave-result-arrow'
      arrow.textContent = 'Xem đường'

      button.append(meta, arrow)
      button.addEventListener('click', () => select(entry))
      entry.button = button
      row.append(button)
      list.append(row)
    }

    byId('grave-count').textContent =
      entries.length === 0
        ? 'Chưa có mộ nào được định vị. Hãy bấm “Lưu vị trí mộ đang đứng” khi ở tại mộ.'
        : shown.length
          ? `${shown.length} vị trí mộ đã định vị`
          : 'Không tìm thấy tên phù hợp.'
    updateLabels()
    renderSelection()
  }

  // Share single grave link
  byId('share-single-grave').addEventListener('click', async () => {
    if (!selected) return
    let shareUrl = buildShareUrl(selected.grave.id)
    if (canCreateShare && !params.get('t')) {
      try {
        const { token } = await apiFetch(`/api/families/${encodeURIComponent(familyId)}/tomb-map`, {
          method: 'POST',
          body: JSON.stringify({ action: 'create-share' }),
        })
        shareUrl = buildShareUrl(selected.grave.id, token)
      } catch {
        // fall back to Google Maps direct coordinate link if token creation fails
        shareUrl = byId('grave-directions').href
      }
    }
    const result = await shareOrCopyUrl(
      shareUrl,
      `Vị trí mộ ${selected.name} — ${family.name}`,
      `Nhấn vào đây để mở bản đồ chỉ đường tới phần mộ ${selected.name} (không cần đăng nhập):`
    )
    if (result !== 'cancelled') {
      shareFeedback.hidden = false
      shareFeedback.textContent =
        result === 'shared'
          ? `Đã mở chia sẻ vị trí mộ ${selected.name}.`
          : `Đã sao chép đường dẫn mộ ${selected.name}! Bạn có thể dán ngay vào Zalo cho người thân.`
    }
  })

  // Unified 1-link share (covers tomb map + member info + GPS + photos/videos/audio)
  const shareMapBtn = byId('share-map-btn')
  if (canCreateShare) {
    shareMapBtn.hidden = false
    shareMapBtn.addEventListener('click', async () => {
      shareMapBtn.disabled = true
      try {
        const { token } = await apiFetch(`/api/families/${encodeURIComponent(familyId)}/tomb-map`, {
          method: 'POST',
          body: JSON.stringify({ action: 'create-share' }),
        })
        const hubUrl = new URL('/suggest.html', location.origin)
        hubUrl.searchParams.set('family', familyId)
        hubUrl.searchParams.set('t', token)
        const result = await shareOrCopyUrl(
          hubUrl.href,
          `Cổng thông tin gia đình — ${family.name}`,
          `1 đường dẫn duy nhất cho ${family.name}: xem bản đồ mộ, lấy định vị mộ, cập nhật gia phả và gửi ảnh/video kỷ niệm (không cần đăng nhập):`
        )
        if (result !== 'cancelled') {
          shareFeedback.hidden = false
          shareFeedback.textContent =
            result === 'shared'
              ? 'Đã gửi 1 link duy nhất cho người thân! Cô chú mở lên là xem bản đồ mộ, gửi định vị, thông tin gia phả và ảnh/video được ngay.'
              : 'Đã sao chép 1 link duy nhất! Dán vào nhóm Zalo dòng họ — cô chú mở lên dùng chung cho bản đồ mộ, cập nhật gia phả và gửi ảnh/video (quản trị viên sẽ duyệt).'
        }
      } catch (err) {
        errorEl.textContent = err instanceof ApiError ? err.message : 'Không tạo được liên kết chia sẻ.'
        errorEl.hidden = false
      } finally {
        shareMapBtn.disabled = false
      }
    })
  }

  // Admin / Owner Confirmation Panel for pending grave-location proposals
  function renderPendingProposals() {
    const card = byId('pending-proposals-card')
    const listEl = byId('pending-proposals-list')
    const titleEl = byId('pending-proposals-title')
    if (!canApprove || !pendingProposals.length) {
      card.hidden = true
      return
    }
    card.hidden = false
    titleEl.textContent = `🔔 Có ${pendingProposals.length} đề xuất vị trí mộ chờ xác nhận`
    listEl.replaceChildren()

    for (const item of pendingProposals) {
      const row = document.createElement('div')
      row.className = 'list-group-item d-flex flex-wrap align-items-center justify-content-between gap-3 py-3'

      const info = document.createElement('div')
      const heading = document.createElement('div')
      heading.className = 'fw-bold fs-4'
      heading.textContent = item.personName || 'Chưa rõ tên'
      const meta = document.createElement('div')
      meta.className = 'text-secondary small'
      const parts = []
      if (item.senderName) parts.push(`Người gửi: ${item.senderName}`)
      if (item.changes?.accuracy) parts.push(`Sai số ~${formatDistance(item.changes.accuracy)}`)
      parts.push(`Tọa độ: ${Number(item.changes?.latitude).toFixed(5)}, ${Number(item.changes?.longitude).toFixed(5)}`)
      meta.textContent = parts.join(' · ')
      info.append(heading, meta)

      if (item.note) {
        const noteEl = document.createElement('div')
        noteEl.className = 'mt-1'
        noteEl.textContent = `Ghi chú: “${item.note}”`
        info.append(noteEl)
      }

      const actions = document.createElement('div')
      actions.className = 'd-flex flex-wrap gap-2'

      const previewBtn = document.createElement('button')
      previewBtn.type = 'button'
      previewBtn.className = 'btn btn-outline-secondary btn-sm'
      previewBtn.textContent = '👁️ Xem trên bản đồ'
      previewBtn.addEventListener('click', () => {
        const pt = L.latLng(item.changes.latitude, item.changes.longitude)
        previewProposalMarker?.remove()
        previewProposalMarker = L.marker(pt, {
          icon: L.divIcon({ className: 'grave-user-pin', iconSize: [24, 24], iconAnchor: [12, 12] }),
        })
          .bindTooltip(`Đề xuất mới: ${item.personName}`, { permanent: true, direction: 'top', offset: [0, -12] })
          .addTo(map)
        map.setView(pt, 18)
      })

      const approveBtn = document.createElement('button')
      approveBtn.type = 'button'
      approveBtn.className = 'btn btn-primary btn-sm'
      approveBtn.textContent = '✓ Xác nhận & Cập nhật'
      approveBtn.addEventListener('click', async () => {
        approveBtn.disabled = true
        rejectBtn.disabled = true
        try {
          const { grave } = await apiFetch(`/api/families/${encodeURIComponent(familyId)}/proposals`, {
            method: 'POST',
            body: JSON.stringify({ action: 'approve', id: item.id }),
          })
          previewProposalMarker?.remove()
          pendingProposals = pendingProposals.filter((p) => p.id !== item.id)
          if (grave && grave.hasLocation) {
            deceasedList = deceasedList.map((p) => (p.id === grave.id ? grave : p))
            const existingIndex = entries.findIndex((e) => e.grave.id === grave.id)
            const newEntry = makeEntry(grave)
            if (existingIndex >= 0) entries[existingIndex] = newEntry
            else entries.push(newEntry)
            renderResults()
            select(newEntry)
          }
          renderPendingProposals()
          pinSuccessBanner.hidden = false
          pinSuccessBanner.textContent = `✓ Đã xác nhận và cập nhật vị trí mộ của ${item.personName} lên bản đồ!`
        } catch (err) {
          errorEl.textContent = err instanceof ApiError ? err.message : 'Không thể xác nhận đề xuất.'
          errorEl.hidden = false
          approveBtn.disabled = false
          rejectBtn.disabled = false
        }
      })

      const rejectBtn = document.createElement('button')
      rejectBtn.type = 'button'
      rejectBtn.className = 'btn btn-outline-danger btn-sm'
      rejectBtn.textContent = '✕ Từ chối'
      rejectBtn.addEventListener('click', async () => {
        approveBtn.disabled = true
        rejectBtn.disabled = true
        try {
          await apiFetch(`/api/families/${encodeURIComponent(familyId)}/proposals`, {
            method: 'POST',
            body: JSON.stringify({ action: 'reject', id: item.id }),
          })
          previewProposalMarker?.remove()
          pendingProposals = pendingProposals.filter((p) => p.id !== item.id)
          renderPendingProposals()
        } catch (err) {
          errorEl.textContent = err instanceof ApiError ? err.message : 'Không thể từ chối đề xuất.'
          errorEl.hidden = false
          approveBtn.disabled = false
          rejectBtn.disabled = false
        }
      })

      actions.append(previewBtn, approveBtn, rejectBtn)
      row.append(info, actions)
      listEl.append(row)
    }
  }
  renderPendingProposals()

  // 1-Button GPS Pinning Modal (for both managers AND no-login relatives with share link!)
  const openPinBtn = byId('open-pin-modal')
  if (canPinLocation) {
    openPinBtn.hidden = false
    if (!canApprove) {
      openPinBtn.textContent = '📍 Gửi vị trí mộ đang đứng (chờ duyệt)'
    }
    const pinModalEl = byId('pin-grave-modal')
    const pinModal = Modal.getOrCreateInstance(pinModalEl)
    const pinForm = byId('pin-grave-form')
    const pinError = byId('pin-error')
    const pinFilter = byId('pin-person-filter')
    const pinSelect = byId('pin-person-select')
    const pinHint = byId('pin-person-hint')
    const captureBtn = byId('capture-gps-btn')
    const captureStatus = byId('capture-gps-status')
    const savePinBtn = byId('save-pin-btn')
    const guestFields = byId('pin-guest-fields')
    const senderNameInput = byId('pin-sender-name')
    const noteInput = byId('pin-note')

    let capturedCoords = null

    function populatePinSelect() {
      const q = searchable(pinFilter.value.trim())
      const terms = q ? q.split(/\s+/) : []
      const sorted = [...deceasedList].sort((a, b) => {
        if (a.hasLocation !== b.hasLocation) return a.hasLocation ? 1 : -1
        return a.name.localeCompare(b.name, 'vi')
      })
      const filtered = terms.length
        ? sorted.filter((p) => terms.every((t) => searchable(p.name).includes(t)))
        : sorted

      const prevValue = pinSelect.value
      pinSelect.replaceChildren()
      if (!filtered.length) {
        pinSelect.append(new Option('Không có người thân phù hợp', ''))
      } else {
        for (const person of filtered) {
          const gen = person.generation ? ` · Đời thứ ${person.generation}` : ''
          const badge = person.hasLocation ? ' (Đã có vị trí)' : ' (Chưa có vị trí)'
          pinSelect.append(new Option(`${person.name}${gen}${badge}`, person.id))
        }
        if (filtered.some((p) => p.id === prevValue)) {
          pinSelect.value = prevValue
        } else if (selected && filtered.some((p) => p.id === selected.grave.id)) {
          pinSelect.value = selected.grave.id
        }
      }
      const unpinnedCount = deceasedList.filter((p) => !p.hasLocation).length
      pinHint.textContent =
        deceasedList.length === 0
          ? 'Chưa có hồ sơ người đã mất nào trong gia phả.'
          : `Hiện có ${unpinnedCount} phần mộ chưa có tọa độ (được xếp lên đầu danh sách).`
      savePinBtn.disabled = !capturedCoords || !pinSelect.value
    }

    openPinBtn.addEventListener('click', () => {
      pinError.classList.add('d-none')
      pinFilter.value = ''
      capturedCoords = null
      captureStatus.hidden = true
      captureStatus.className = 'grave-gps-status mt-3'
      savePinBtn.disabled = true
      guestFields.hidden = canApprove
      savePinBtn.textContent = canApprove ? '✓ Lưu vị trí mộ này' : '✓ Gửi để quản trị viên duyệt'
      byId('pin-grave-title').textContent = canApprove ? 'Lưu vị trí mộ đang đứng' : 'Gửi đề xuất vị trí mộ đang đứng'
      populatePinSelect()
      pinModal.show()
    })

    pinFilter.addEventListener('input', populatePinSelect)
    pinSelect.addEventListener('change', () => {
      savePinBtn.disabled = !capturedCoords || !pinSelect.value
    })

    captureBtn.addEventListener('click', () => {
      pinError.classList.add('d-none')
      captureStatus.hidden = false
      captureStatus.className = 'grave-gps-status mt-3'

      if (!navigator.geolocation) {
        captureStatus.classList.add('is-error')
        captureStatus.textContent = 'Điện thoại hoặc trình duyệt này chưa hỗ trợ định vị GPS.'
        return
      }

      captureBtn.disabled = true
      captureBtn.textContent = '⏳ Đang đo tọa độ GPS…'
      captureStatus.textContent = 'Vui lòng chờ vài giây và bấm “Cho phép” nếu điện thoại hỏi quyền vị trí…'

      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          capturedCoords = {
            latitude: Number(coords.latitude.toFixed(7)),
            longitude: Number(coords.longitude.toFixed(7)),
            accuracy: coords.accuracy,
          }
          captureStatus.classList.add('is-ready')
          captureStatus.textContent = `✓ Đã lấy được vị trí GPS (sai số khoảng ${formatDistance(coords.accuracy)}). Bạn hãy bấm nút “Lưu vị trí mộ này” bên dưới.`
          captureBtn.disabled = false
          captureBtn.textContent = '📍 Lấy lại vị trí GPS'
          savePinBtn.disabled = !pinSelect.value
        },
        (error) => {
          capturedCoords = null
          captureStatus.classList.add('is-error')
          captureStatus.textContent =
            error.code === 1
              ? 'Bạn chưa cho phép truy cập vị trí. Hãy bật Định vị (GPS) trên điện thoại và bấm Cho phép.'
              : 'Chưa lấy được tín hiệu GPS. Vui lòng đứng ở chỗ thoáng và bấm thử lại.'
          captureBtn.disabled = false
          captureBtn.textContent = '📍 Thử lấy vị trí lại'
          savePinBtn.disabled = true
        },
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
      )
    })

    pinForm.addEventListener('submit', async (event) => {
      event.preventDefault()
      if (!capturedCoords || !pinSelect.value) return
      pinError.classList.add('d-none')
      savePinBtn.disabled = true
      savePinBtn.textContent = canApprove ? 'Đang lưu…' : 'Đang gửi đề xuất…'

      try {
        if (isDemo) {
          const person = deceasedList.find((p) => p.id === personId)
          const updatedGrave = {
            ...(person || { id: personId, name: 'Thành viên mẫu', generation: 2 }),
            latitude: lat,
            longitude: lng,
          }
          const existing = entries.find((e) => e.grave.id === updatedGrave.id)
          if (existing) {
            existing.grave = updatedGrave
            existing.point = L.latLng(lat, lng)
            existing.marker.setLatLng(existing.point)
          } else {
            entries.push(makeEntry(updatedGrave))
          }
          renderEntries()
          select(entries.find((e) => e.grave.id === updatedGrave.id))
          pinModalInstance.hide()
          pinSuccessBanner.textContent = `✓ Đã cập nhật thử tọa độ mộ ${updatedGrave.name} trên bản đồ mẫu!`
          pinSuccessBanner.hidden = false
          return
        }
        const res = await apiFetch(`/api/families/${encodeURIComponent(familyId)}/tomb-map?${accessParams}`, {
          method: 'POST',
          body: JSON.stringify({
            action: 'pin-location',
            personId: pinSelect.value,
            latitude: capturedCoords.latitude,
            longitude: capturedCoords.longitude,
            accuracy: capturedCoords.accuracy,
            senderName: senderNameInput?.value.trim() || '',
            note: noteInput?.value.trim() || '',
          }),
        })

        if (res.pendingApproval) {
          pinModal.hide()
          pinSuccessBanner.hidden = false
          pinSuccessBanner.textContent = `✓ Đã gửi đề xuất vị trí mộ của ${res.proposal?.personName || 'người thân'}! Quản trị viên gia phả sẽ xem và xác nhận cập nhật lên bản đồ.`
          return
        }

        const { grave } = res
        // Update local deceased list & map markers immediately for logged-in managers
        deceasedList = deceasedList.map((p) => (p.id === grave.id ? grave : p))
        const existingIndex = entries.findIndex((e) => e.grave.id === grave.id)
        const newEntry = makeEntry(grave)
        if (existingIndex >= 0) {
          entries[existingIndex] = newEntry
        } else {
          entries.push(newEntry)
        }

        renderResults()
        select(newEntry)
        pinModal.hide()

        pinSuccessBanner.hidden = false
        pinSuccessBanner.textContent = `✓ Đã lưu vị trí mộ của ${grave.name}! Cả dòng họ giờ đã có thể xem chỉ đường tới phần mộ này.`
      } catch (err) {
        pinError.textContent = err instanceof ApiError ? err.message : 'Chưa lưu được vị trí mộ. Vui lòng thử lại.'
        pinError.classList.remove('d-none')
      } finally {
        savePinBtn.disabled = false
        savePinBtn.textContent = canApprove ? '✓ Lưu vị trí mộ này' : '✓ Gửi để quản trị viên duyệt'
      }
    })
  }

  map.on('zoomend', updateLabels)
  search.addEventListener('input', () => {
    renderResults()
    if (!selected) fitGraves()
  })
  byId('show-graves').addEventListener('click', () => {
    search.value = ''
    selected?.marker.setZIndexOffset(0)
    selected = undefined
    renderResults()
    fitGraves()
  })
  locate.addEventListener('click', () => {
    status.hidden = false
    if (!navigator.geolocation) {
      status.textContent = 'Trình duyệt này không hỗ trợ định vị.'
      return
    }
    locate.disabled = true
    status.textContent = 'Đang xác định vị trí của bạn…'
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        userLocation = L.latLng(coords.latitude, coords.longitude)
        accuracyCircle?.remove()
        userMarker?.remove()
        accuracyCircle = L.circle(userLocation, {
          radius: coords.accuracy,
          color: '#2e7bb5',
          weight: 1.5,
          fillOpacity: 0.12,
          interactive: false,
        }).addTo(map)
        userMarker = L.marker(userLocation, {
          icon: L.divIcon({ className: 'grave-user-pin', iconSize: [22, 22], iconAnchor: [11, 11] }),
          title: 'Vị trí của bạn',
          zIndexOffset: 1000,
        })
          .bindTooltip('Bạn đang ở đây', { direction: 'bottom', offset: [0, 12] })
          .addTo(map)
        const bounds = accuracyCircle.getBounds()
        if (selected) bounds.extend(selected.point)
        map.fitBounds(bounds, { padding: [36, 40], maxZoom: 19 })
        status.textContent = `Vị trí của bạn · sai số khoảng ${formatDistance(coords.accuracy)}`
        locate.disabled = false
        renderSelection()
      },
      (error) => {
        status.textContent =
          error.code === 1
            ? 'Hãy bấm “Cho phép” truy cập vị trí để xem bạn đang đứng ở đâu.'
            : 'Chưa xác định được vị trí. Hãy thử lại ở chỗ thoáng hơn.'
        locate.disabled = false
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    )
  })

  renderResults()
  if (initialGraveId) {
    const target = entries.find((entry) => entry.grave.id === initialGraveId)
    if (target) {
      select(target)
      return
    }
  }
  fitGraves()
}

async function init() {
  if (isDemo) {
    if (!isEmbed) {
      byId('back-link').href = '/tree.html?demo=1'
      mountAppShell({ activeHref: '/trees.html', userEmail: 'Trải nghiệm mẫu', isAdmin: false })
    }
    byId('grave-family').textContent = DEMO_TOMB_DATA.family.name
    renderMap({
      family: DEMO_TOMB_DATA.family,
      initialGraves: DEMO_TOMB_DATA.graves,
      initialDeceased: DEMO_TOMB_DATA.graves,
      canPinLocation: true,
      canApprove: false,
      canCreateShare: false,
      initialPendingProposals: [],
    })
    return
  }

  if (!familyId) {
    errorEl.textContent = 'Thiếu thông tin gia phả trên đường dẫn.'
    errorEl.hidden = false
    return
  }

  byId('back-link').href = `/tree.html?${familyPath}`
  const session = await apiFetch('/api/auth/me').catch(() => null)
  mountAppShell({ activeHref: '/trees.html', userEmail: session?.user?.email || '', isAdmin: session?.user?.isAdmin })

  try {
    const data = await apiFetch(`/api/families/${encodeURIComponent(familyId)}/tomb-map?${accessParams}`)
    byId('grave-family').textContent = data.family.name
    if (data.canPinLocation) {
      const capture3dLink = byId('open-3d-capture')
      const hubQuery = new URLSearchParams({ family: familyId })
      if (params.has('t')) hubQuery.set('t', params.get('t'))
      capture3dLink.href = `/suggest.html?${hubQuery}#tu-lieu-3d`
      capture3dLink.hidden = false
    }
    if (data.isGuestLink) {
      byId('back-link').hidden = true
      const hubLink = byId('open-suggest-hub')
      const hubQuery = new URLSearchParams({ family: familyId })
      if (params.has('t')) hubQuery.set('t', params.get('t'))
      hubLink.href = `/suggest.html?${hubQuery}`
      hubLink.hidden = false
    }
    renderMap({
      family: data.family,
      initialGraves: data.graves || [],
      initialDeceased: data.deceased || data.graves || [],
      canPinLocation: Boolean(data.canPinLocation),
      canApprove: Boolean(data.canApprove),
      canCreateShare: Boolean(data.canCreateShare),
      initialPendingProposals: data.pendingProposals || [],
    })
    byId('heritage-link').hidden = !session?.user?.canViewHeritage
  } catch (error) {
    errorEl.textContent = error instanceof ApiError ? error.message : 'Không tải được bản đồ mộ.'
    errorEl.hidden = false
  }
}

init()

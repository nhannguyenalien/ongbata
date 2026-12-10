import '@tabler/core/dist/css/tabler.min.css'
import 'leaflet/dist/leaflet.css'
import './style.css'
import './tomb-map.css'
import L from 'leaflet'
import { mountAppShell } from './lib/shell.js'
import { apiFetch, ApiError } from './lib/api.js'

const params = new URL(location.href).searchParams
const familyId = params.get('family')
const familyPath = new URLSearchParams({ family: familyId || '' })
const accessParams = new URLSearchParams()
if (params.has('vp')) {
  familyPath.set('vp', params.get('vp'))
  accessParams.set('vp', params.get('vp'))
}

const byId = (id) => document.getElementById(id)
const errorEl = byId('map-error')

function searchable(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
}

function formatDistance(meters) {
  const number = Intl.NumberFormat('vi', { maximumFractionDigits: 1 })
  return meters < 1000 ? `${Math.round(meters)} m` : `${number.format(meters / 1000)} km`
}

function renderMap(graves) {
  byId('grave-workspace').hidden = false
  const search = byId('grave-search')
  const list = byId('grave-list')
  const locate = byId('locate-me')
  const status = byId('location-status')
  const map = L.map('map', { maxZoom: 20 }).setView([16, 106], 5)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxNativeZoom: 19,
    maxZoom: 20,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map)
  L.control.scale({ imperial: false }).addTo(map)
  const graveLayer = L.layerGroup().addTo(map)
  const icon = L.divIcon({ className: 'grave-pin', iconSize: [22, 22], iconAnchor: [11, 11] })
  const entries = graves.map((grave) => {
    const name = grave.name || 'Chưa có tên'
    const point = L.latLng(grave.latitude, grave.longitude)
    const marker = L.marker(point, { icon, title: name, alt: name })
    const label = document.createElement('span')
    label.textContent = name
    marker.on('click', () => select(entry))
    const entry = { grave, name, point, marker, label, searchKey: searchable(name) }
    return entry
  })
  let shown = entries
  let selected
  let userLocation
  let accuracyCircle
  let userMarker

  function renderSelection() {
    byId('grave-selection').hidden = !selected
    if (!selected) return
    const detail = [selected.grave.deathDateText || selected.grave.deathDate].filter(Boolean)
    const directions = new URL('https://www.google.com/maps/dir/')
    directions.search = new URLSearchParams({
      api: '1',
      destination: `${selected.point.lat},${selected.point.lng}`,
      travelmode: 'walking',
      dir_action: 'navigate',
    })
    if (userLocation) {
      detail.push(`${formatDistance(userLocation.distanceTo(selected.point))} theo đường chim bay`)
      directions.searchParams.set('origin', `${userLocation.lat},${userLocation.lng}`)
    }
    byId('selected-name').textContent = selected.name
    byId('selected-details').textContent = detail.join(' · ')
    byId('grave-directions').href = directions.href
  }

  function updateLabels() {
    for (const entry of shown) {
      const permanent = entry === selected || shown.length <= 8 || map.getZoom() >= 17
      if (entry.marker.getTooltip()?.options.permanent === permanent) continue
      entry.marker.unbindTooltip()
      entry.marker.bindTooltip(entry.label, { permanent, direction: 'top', offset: [0, -12] })
    }
  }

  function select(entry) {
    selected?.marker.setZIndexOffset(0)
    selected = entry
    selected.marker.setZIndexOffset(500)
    for (const item of shown) item.button.setAttribute('aria-pressed', String(item === selected))
    map.setView(entry.point, Math.max(map.getZoom(), 18))
    renderSelection()
    updateLabels()
  }

  function fitGraves() {
    if (shown.length) map.fitBounds(L.latLngBounds(shown.map((entry) => entry.point)), {
      padding: [38, 42], maxZoom: 17,
    })
  }

  function renderResults() {
    const terms = searchable(search.value.trim()).split(/\s+/)
    shown = entries.filter((entry) => terms.every((term) => entry.searchKey.includes(term)))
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
      button.textContent = entry.name
      const death = entry.grave.deathDateText || entry.grave.deathDate
      if (death) {
        const date = document.createElement('small')
        date.textContent = `Mất ${death}`
        button.append(date)
      }
      button.addEventListener('click', () => select(entry))
      entry.button = button
      row.append(button)
      list.append(row)
    }
    byId('grave-count').textContent = entries.length === 0
      ? 'Chưa có mộ nào có tọa độ.'
      : shown.length ? `${shown.length} vị trí mộ` : 'Không tìm thấy tên phù hợp.'
    updateLabels()
    renderSelection()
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
    status.textContent = 'Đang xác định vị trí…'
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      userLocation = L.latLng(coords.latitude, coords.longitude)
      accuracyCircle?.remove()
      userMarker?.remove()
      accuracyCircle = L.circle(userLocation, {
        radius: coords.accuracy, color: '#1459b8', weight: 1, fillOpacity: .11, interactive: false,
      }).addTo(map)
      userMarker = L.marker(userLocation, {
        icon: L.divIcon({ className: 'grave-user-pin', iconSize: [20, 20], iconAnchor: [10, 10] }),
        title: 'Vị trí của bạn',
        zIndexOffset: 1000,
      }).bindTooltip('Bạn đang ở đây', { direction: 'bottom', offset: [0, 10] }).addTo(map)
      const bounds = accuracyCircle.getBounds()
      if (selected) bounds.extend(selected.point)
      map.fitBounds(bounds, { padding: [34, 38], maxZoom: 19 })
      status.textContent = `Vị trí của bạn · sai số khoảng ${formatDistance(coords.accuracy)}`
      locate.disabled = false
      renderSelection()
    }, (error) => {
      status.textContent = error.code === 1 ? 'Hãy cho phép trang web truy cập vị trí để định vị.'
        : 'Chưa xác định được vị trí. Thử lại ở nơi thoáng hơn.'
      locate.disabled = false
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })
  })
  renderResults()
  fitGraves()
}

async function init() {
  if (!familyId) {
    errorEl.textContent = 'Thiếu thông tin gia phả.'
    errorEl.hidden = false
    return
  }

  byId('back-link').href = `/tree.html?${familyPath}`
  const session = await apiFetch('/api/auth/me').catch(() => null)
  mountAppShell({ activeHref: '/trees.html', userEmail: session?.user?.email || '', isAdmin: session?.user?.isAdmin })
  try {
    const { family, graves } = await apiFetch(`/api/families/${encodeURIComponent(familyId)}/tomb-map?${accessParams}`)
    byId('grave-family').textContent = family.name
    renderMap(graves)
  } catch (error) {
    errorEl.textContent = error instanceof ApiError ? error.message : 'Không tải được bản đồ mộ.'
    errorEl.hidden = false
  }
}

init()

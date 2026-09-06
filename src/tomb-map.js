import '@tabler/core/dist/css/tabler.min.css'
import 'leaflet/dist/leaflet.css'
import './style.css'
import L from 'leaflet'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import { mountAppShell } from './lib/shell.js'
import { apiFetch, ApiError } from './lib/api.js'

// Rebuild Leaflet's default marker icon URLs (Vite doesn't resolve the CSS-relative image paths it expects by default).
L.Icon.Default.mergeOptions({ iconRetinaUrl: markerIcon2x, iconUrl: markerIcon, shadowUrl: markerShadow })

const familyId = new URL(window.location.href).searchParams.get('family')
const familyNameEl = document.getElementById('family-name')
const backLink = document.getElementById('back-link')
const errorEl = document.getElementById('map-error')
const emptyEl = document.getElementById('map-empty')

if (!familyId) {
  document.body.innerHTML = '<div class="container py-5"><div class="alert alert-danger">Thiếu tham số family trên đường dẫn.</div></div>'
  throw new Error('Missing family id')
}

backLink.href = `/tree.html?family=${familyId}`

function formatDeath(g) {
  return g.deathDateText || g.deathDate || ''
}

async function init() {
  try {
    await apiFetch('/api/auth/me')
  } catch {
    // Public/unlisted trees can still be viewed logged out; visibility is enforced server-side per-request.
  }

  mountAppShell({ activeHref: '/trees.html', userEmail: '' })

  try {
    const { family, graves } = await apiFetch(`/api/families/${familyId}/tomb-map`)
    familyNameEl.textContent = `Bản đồ mộ — ${family.name}`

    if (graves.length === 0) {
      emptyEl.classList.remove('d-none')
    }

    const center = graves.length > 0 ? [graves[0].latitude, graves[0].longitude] : [16.0, 106.0]
    const map = L.map('map').setView(center, graves.length > 0 ? 12 : 5)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map)

    for (const g of graves) {
      L.marker([g.latitude, g.longitude])
        .addTo(map)
        .bindPopup(`<strong>${g.name}</strong><br>${formatDeath(g)}`)
    }
  } catch (err) {
    errorEl.textContent = err instanceof ApiError ? err.message : 'Không tải được bản đồ mộ.'
    errorEl.classList.remove('d-none')
  }
}

init()

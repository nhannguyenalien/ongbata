import '@tabler/core/dist/css/tabler.min.css'
import './style.css'
import './heritage.css'
import { apiFetch, ApiError } from './lib/api.js'
import { mountAppShell } from './lib/shell.js'
import { setupClanPlotExtras } from './lib/clan-plot-extras.js'
import { plotContributionLink } from '../lib/contributions.js'
import { setupGraveMembers } from './lib/grave-members.js'

function buildHeritageUrl({ site, familyId, share = false, grave = null }) {
  const url = new URL('/heritage.html', window.location.origin)
  if (site) url.searchParams.set('site', site)
  if (familyId) url.searchParams.set('family', familyId)
  if (share) url.searchParams.set('share', '1')
  if (grave) url.searchParams.set('grave', String(grave))
  return url
}

function setupShare(model, site, familyId) {
  const button = document.querySelector('[data-share]')
  const status = document.getElementById('heritage-share-status')
  const input = document.getElementById('heritage-share-url')
  button.hidden = false
  document.querySelector('.heritage-viewer').addEventListener('click', async (event) => {
    const trigger = event.target.closest('[data-share], [data-share-grave]')
    if (!trigger) return
    const link = buildHeritageUrl({
      site,
      familyId,
      share: true,
      grave: trigger.dataset.shareGrave || null,
    }).href
    status.hidden = true
    input.hidden = true
    if (navigator.share) {
      try {
        await navigator.share({ title: model.name, url: link })
        return
      } catch (error) {
        if (error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(link)
      status.textContent = 'Đã sao chép liên kết công khai 3D.'
    } catch {
      status.textContent = 'Hãy sao chép liên kết công khai bên dưới.'
      input.value = link
      input.hidden = false
      input.focus()
      input.select()
    }
    status.hidden = false
  })
}

function setupFullscreen() {
  const viewer = document.querySelector('.heritage-viewer')
  const button = viewer.querySelector('[data-fullscreen]')
  const isExpanded = () => viewer.classList.contains('heritage-expanded')

  function syncButton() {
    const active = document.fullscreenElement === viewer || isExpanded()
    button.setAttribute('aria-pressed', String(active))
    button.textContent = active ? 'Thoát toàn màn hình' : 'Toàn màn hình'
  }

  function expand(value) {
    viewer.classList.toggle('heritage-expanded', value)
    document.body.classList.toggle('heritage-scroll-lock', value)
    syncButton()
    button.focus({ preventScroll: true })
  }

  button.addEventListener('click', async () => {
    if (isExpanded()) {
      expand(false)
    } else if (document.fullscreenElement === viewer) {
      await document.exitFullscreen()
    } else {
      if (document.fullscreenEnabled && viewer.requestFullscreen) {
        try {
          await viewer.requestFullscreen()
          return
        } catch {
          // Embedded browsers can reject the native request.
        }
      }
      expand(true)
    }
  })
  document.addEventListener('fullscreenchange', syncButton)
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isExpanded() && !viewer.querySelector('dialog[open]')) expand(false)
  })
}

function renderMemberRoster({ links, familyMembers, slotLabel, onSelectSlot }) {
  const section = document.getElementById('heritage-member-roster')
  const list = document.getElementById('heritage-roster-list')
  const summary = document.getElementById('heritage-roster-summary')
  if (!section || !list) return

  const assignedEntries = Object.entries(links)
    .map(([slot, person]) => ({ slot: Number(slot), person }))
    .sort((a, b) => a.slot - b.slot)

  if (assignedEntries.length === 0 && (!familyMembers || familyMembers.length === 0)) {
    section.hidden = true
    return
  }

  section.hidden = false
  const totalMembers = familyMembers?.length || assignedEntries.length
  summary.textContent = `Đang hiển thị ${assignedEntries.length}/${totalMembers} thành viên gia phả trên mô hình 3D. Bấm vào tên để bay camera tới đúng ${slotLabel.toLowerCase()}.`

  list.replaceChildren()
  for (const { slot, person } of assignedEntries) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'btn btn-sm btn-outline-primary heritage-roster-chip'
    const num = String(slot).padStart(2, '0')
    btn.textContent = `${slotLabel} ${num}: ${person.name}`
    btn.addEventListener('click', () => onSelectSlot(slot))
    list.append(btn)
  }
}

async function init() {
  const status = document.getElementById('heritage-status')
  const content = document.getElementById('heritage-content')
  const query = new URLSearchParams(window.location.search)
  const isEmbed = query.get('embed') === '1'
  if (isEmbed) document.body.classList.add('heritage-embed')
  const publicView = query.get('share') === '1' || query.get('share') === 'clan-plot'
  const requestedSite = query.get('site') || (query.get('share') === 'clan-plot' ? 'clan-plot' : 'temple')
  const requestedFamilyId = query.get('family') || null
  const demoClan = publicView ? (query.get('demoClan') || '').trim() : ''

  try {
    let user = null
    if (!publicView) {
      ;({ user } = await apiFetch('/api/auth/me'))
      mountAppShell({ activeHref: '/heritage.html', userEmail: user.email, isAdmin: user.isAdmin })
      document.querySelector('.heritage-back').hidden = false
    } else {
      content.querySelector('.heritage-sites').hidden = true
    }

    const apiParams = new URLSearchParams({ site: requestedSite })
    if (requestedFamilyId) apiParams.set('family', requestedFamilyId)
    if (publicView) apiParams.set('share', '1')
    if (demoClan) apiParams.set('demoClan', demoClan)

    const model = await apiFetch('/api/heritage/graveyard?' + apiParams)
    const activeSite = model.site || requestedSite
    const activeFamilyId = model.familyId || requestedFamilyId

    // Populate family selector & template links so each family tree maps to its own 3D spaces
    const familyBar = document.getElementById('heritage-family-bar')
    const familySelect = document.getElementById('heritage-family-select')
    if (!publicView && familyBar && familySelect && model.families?.length > 0) {
      familyBar.hidden = false
      familySelect.innerHTML = model.families
        .map((f) => `<option value="${f.id}" ${f.id === activeFamilyId ? 'selected' : ''}>${f.name}</option>`)
        .join('')
      familySelect.addEventListener('change', () => {
        window.location.href = buildHeritageUrl({ site: activeSite, familyId: familySelect.value }).pathname +
          buildHeritageUrl({ site: activeSite, familyId: familySelect.value }).search
      })
    }

    // Update template switcher links with active familyId (only show private client designs for nhantin41@gmail.com)
    content.querySelectorAll('.heritage-sites a[data-site]').forEach((link) => {
      if (link.hasAttribute('data-private-site')) {
        link.hidden = !model.hasPrivateDesigns
      }
      const targetUrl = buildHeritageUrl({ site: link.dataset.site, familyId: activeFamilyId })
      link.href = targetUrl.pathname + targetUrl.search
      if (link.dataset.site === activeSite) {
        link.setAttribute('aria-current', 'page')
      } else {
        link.removeAttribute('aria-current')
      }
    })

    // Update back link to open the active family tree directly if present
    const backLink = document.querySelector('.heritage-back')
    if (backLink && activeFamilyId) {
      backLink.href = `/tree.html?family=${activeFamilyId}`
      backLink.textContent = `← Về cây gia phả ${model.familyName || ''}`
    }

    document.getElementById('heritage-title').textContent = model.name
    if (model.description) document.getElementById('heritage-description').textContent = model.description
    document.title = `${model.name} — Gia Phả`

    // Update finder dropdown placeholder label based on template
    const finder = document.getElementById('heritage-grave')
    if (finder && finder.options[0]) {
      finder.options[0].textContent =
        activeSite === 'temple' ? 'Tìm bài vị theo số / tên' : 'Tìm mộ theo số / tên'
    }

    content.hidden = false
    setupShare(model, activeSite, activeFamilyId)

    if (activeSite === 'clan-plot') {
      content.querySelector('.heritage-jumps').hidden = false
      document.getElementById('plot-contribute').href = plotContributionLink()
      document.getElementById('plot-inbox').hidden = publicView
      setupClanPlotExtras(content, publicView)
    }

    status.hidden = true
    try {
      const { mountGraveyard } = await import('./lib/graveyard-3d.js')
      const members = setupGraveMembers(content, {
        site: activeSite,
        familyId: activeFamilyId,
        isShare: publicView,
        demoClan,
        slotLabel: model.slotLabel || (activeSite === 'temple' ? 'Bài vị' : 'Mộ số'),
      })
      // Wait for members/generations to load so the 3D temple sizes itself in ONE pass for all generations
      if (activeSite === 'temple') {
        await members.loaded
      }
      const viewerApi = mountGraveyard(
        document.getElementById('heritage-canvas'),
        content,
        model,
        query.get('grave') || null,
        members
      )
      const renderRosterNow = ({ links, familyMembers }) => {
        renderMemberRoster({
          links,
          familyMembers,
          slotLabel: model.slotLabel || (activeSite === 'temple' ? 'Bài vị' : 'Mộ số'),
          onSelectSlot: (slot) => viewerApi?.focusGrave(slot),
        })
      }
      if (activeSite === 'temple' && members.getRoster) {
        renderRosterNow(members.getRoster())
      }
      members.onRoster(renderRosterNow)
      setupFullscreen()
    } catch (err) {
      console.error('3D mount failed:', err)
      const error = document.getElementById('heritage-render-error')
      error.textContent = 'Không mở được mô hình 3D trên thiết bị này.'
      error.hidden = false
      content.classList.add('heritage-render-unavailable')
    }
  } catch (error) {
    content.hidden = true
    status.textContent =
      error instanceof ApiError
        ? error.message
        : 'Không mở được mô hình. Hãy kiểm tra trình duyệt có hỗ trợ WebGL 2 và thử tải lại trang.'
    if (error instanceof ApiError && error.status === 401) {
      const link = document.createElement('a')
      link.href = '/'
      link.textContent = 'Đăng nhập'
      status.append(' ', link)
    }
  }
}

init()

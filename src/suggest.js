import '@tabler/core/dist/css/tabler.min.css'
import 'family-chart/styles/family-chart.css'
import './style.css'
import './tree.css'
import * as d3 from 'd3'
import * as f3 from 'family-chart'
import { Modal } from '@tabler/core/dist/js/tabler.esm.js'
import { mountAppShell } from './lib/shell.js'
import { apiFetch, ApiError } from './lib/api.js'
import { layoutTree } from './lib/tree-layout.js'
import { getTreeLineage } from './lib/tree-lineage.js'

const MAX_MEDIA_BYTES = 20 * 1024 * 1024
const MAX_3D_MEDIA_BYTES = 80 * 1024 * 1024
const SENDER_KEY = 'mh-relative-sender-name'

const params = new URL(location.href).searchParams
const familyId = params.get('family')
const token = params.get('t') || ''
const initialPersonId = params.get('person') || ''

const byId = (id) => document.getElementById(id)
const errorEl = byId('suggest-error')
const successEl = byId('suggest-success')
const pendingBarEl = byId('session-pending-bar')
const pamError = byId('pam-error')

const personModalEl = byId('person-action-modal')
const personModal = Modal.getOrCreateInstance(personModalEl)
const space3dModalEl = byId('space3d-modal')
const space3dModal = Modal.getOrCreateInstance(space3dModalEl)

let personsById = new Map()
let treeData = []
let pendingDrafts = []
let kinshipSettings = { style: 'confucian', labels: {} }
let activePerson = null
let f3Chart = null
let cachedLayout = null

function searchable(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd')
}

function displayDate(value) {
  return String(value || '').replace(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/, '$3/$2/$1')
}

function personDisplayName(datum) {
  return [datum.data['last name'], datum.data['first name']].filter(Boolean).join(' ') || 'Chưa có tên'
}

function showPageError(msg) {
  errorEl.textContent = msg
  errorEl.classList.remove('d-none')
  errorEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

function showPageSuccess(msg) {
  successEl.textContent = msg
  successEl.classList.remove('d-none')
  successEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

function showModalError(msg) {
  pamError.textContent = msg
  pamError.classList.remove('d-none')
}

function syncSenderInputs(value) {
  const clean = value.trim()
  if (clean) localStorage.setItem(SENDER_KEY, clean)
  for (const id of ['gps-sender', 'rel-sender', 'f-senderName', 'c3d-sender']) {
    const el = byId(id)
    if (el && el.value !== value) el.value = value
  }
}

/* =========================================================
   Person Action Modal View Switcher
   ========================================================= */
const pamViews = {
  menu: byId('pam-menu'),
  edit: byId('pam-form-edit'),
  add: byId('pam-form-add'),
  gps: byId('pam-form-gps'),
}

function setPamView(viewName) {
  pamError.classList.add('d-none')
  for (const [key, el] of Object.entries(pamViews)) {
    el.classList.toggle('d-none', key !== viewName)
  }
}

function renderPendingBar() {
  if (!pendingDrafts.length) {
    pendingBarEl.classList.add('d-none')
    return
  }
  const names = pendingDrafts.map((d) => [d.lastName, d.firstName].filter(Boolean).join(' ')).join(', ')
  pendingBarEl.textContent = `⏳ Hiện có ${pendingDrafts.length} thành viên mới đang chờ quản trị viên duyệt (ô nét đứt màu cam trên cây): ${names}.`
  pendingBarEl.classList.remove('d-none')
}

function buildDisplayTreeData() {
  const cloned = treeData.map((p) => ({
    id: p.id,
    data: { ...p.data },
    rels: {
      parents: [...(p.rels?.parents || [])],
      spouses: [...(p.rels?.spouses || [])],
      children: [...(p.rels?.children || [])],
    },
  }))
  const byIdMap = new Map(cloned.map((p) => [p.id, p]))

  for (const draft of pendingDrafts) {
    const anchor = byIdMap.get(draft.anchorId)
    if (!anchor) continue
    const tempId = draft.tempId
    const tempNode = {
      id: tempId,
      _pending_draft: true,
      _pending_rel: draft.relation,
      data: {
        gender: draft.gender,
        'first name': draft.firstName,
        'last name': draft.lastName || '',
        birthday: draft.birthDateText || '',
        death: draft.deathDateText || '',
        avatar: '',
      },
      rels: { parents: [], spouses: [], children: [] },
    }

    if (draft.relation === 'father' || draft.relation === 'mother') {
      const hasSameGenderParent = anchor.rels.parents.some((pid) => byIdMap.get(pid)?.data.gender === draft.gender)
      if (hasSameGenderParent || anchor.rels.parents.length >= 2) continue
      const existingParentId = anchor.rels.parents[0]
      anchor.rels.parents.push(tempId)
      tempNode.rels.children.push(anchor.id)
      if (existingParentId && byIdMap.has(existingParentId)) {
        const otherParent = byIdMap.get(existingParentId)
        if (!otherParent.rels.spouses.includes(tempId)) otherParent.rels.spouses.push(tempId)
        if (!tempNode.rels.spouses.includes(existingParentId)) tempNode.rels.spouses.push(existingParentId)
      }
    } else if (draft.relation === 'child') {
      anchor.rels.children.push(tempId)
      tempNode.rels.parents.push(anchor.id)
      const oppSpouses = anchor.rels.spouses.filter((sid) => {
        const sp = byIdMap.get(sid)
        return sp && sp.data.gender !== anchor.data.gender
      })
      if (oppSpouses.length === 1) {
        const sp = byIdMap.get(oppSpouses[0])
        sp.rels.children.push(tempId)
        tempNode.rels.parents.push(sp.id)
      }
    } else if (draft.relation === 'spouse') {
      anchor.rels.spouses.push(tempId)
      tempNode.rels.spouses.push(anchor.id)
    }

    cloned.push(tempNode)
    byIdMap.set(tempId, tempNode)
  }

  return cloned
}

function genText(generation) {
  return generation ? `Đời thứ ${generation}` : ''
}

function openPersonModal(personId, initialView = 'menu') {
  const person = personsById.get(personId)
  if (!person) return
  activePerson = person
  const gen = genText(person.generation)
  byId('pam-title').textContent = gen ? `${person.name} (${gen})` : person.name
  const life = [
    gen,
    person.birthDateText ? `Sinh ${displayDate(person.birthDateText)}` : '',
    person.deathDateText ? `Mất ${displayDate(person.deathDateText)}` : '',
  ]
    .filter(Boolean)
    .join(' · ')
  byId('pam-subtitle').textContent = life || 'Chọn thao tác bạn muốn gửi đề xuất'
  byId('pam-add-anchor-name').textContent = gen ? `${person.name} (${gen})` : person.name

  // Prefill edit fields
  byId('f-lastName').value = person.lastName || ''
  byId('f-firstName').value = person.firstName || ''
  byId('f-birthDateText').value = person.birthDateText || ''
  byId('f-deathDateText').value = person.deathDateText || ''
  byId('f-birthplace').value = person.birthplace || ''
  byId('f-profession').value = person.profession || ''
  byId('f-bio').value = person.bio || ''
  byId('f-note').value = ''

  // Reset add-relative fields & disable Father/Mother if already present in tree or pending session
  const addForm = byId('pam-form-add')
  addForm.reset()
  const displayNodes = buildDisplayTreeData()
  const anchorNode = displayNodes.find((n) => n.id === personId)
  const parentNodes = (anchorNode?.rels.parents || []).map((pid) => displayNodes.find((n) => n.id === pid)).filter(Boolean)
  const hasFather = parentNodes.some((p) => p.data.gender === 'M') || parentNodes.length >= 2
  const hasMother = parentNodes.some((p) => p.data.gender === 'F') || parentNodes.length >= 2

  for (const [role, disabled, labelText] of [
    ['father', hasFather, hasFather ? 'Cha (đã có)' : 'Cha'],
    ['mother', hasMother, hasMother ? 'Mẹ (đã có)' : 'Mẹ'],
  ]) {
    const input = addForm.querySelector(`input[name="relType"][value="${role}"]`)
    if (input) {
      input.disabled = disabled
      const span = input.nextElementSibling
      if (span) span.textContent = labelText
    }
  }

  const savedSender = localStorage.getItem(SENDER_KEY) || ''
  if (savedSender) syncSenderInputs(savedSender)
  byId('rel-gender-wrap').classList.remove('d-none')
  byId('rel-gender').required = true

  setPamView(initialView)
  personModal.show()
}

document.querySelectorAll('[data-pam-view]').forEach((btn) => {
  btn.addEventListener('click', () => setPamView(btn.dataset.pamView))
})
document.querySelectorAll('[data-pam-back]').forEach((btn) => {
  btn.addEventListener('click', () => setPamView('menu'))
})

/* =========================================================
   Interactive Visual Family Tree (MyHeritage Style)
   ========================================================= */
function refreshVisualTree(treePosition = 'inherit') {
  if (!f3Chart) return
  cachedLayout = null
  const displayData = buildDisplayTreeData()
  f3Chart.updateData(displayData)
  f3Chart.updateTree({ initial: false, tree_position: treePosition, transition_time: 0 })
  renderPendingBar()
}

function mountVisualTree() {
  const panel = byId('suggest-tree-panel')
  const chartEl = byId('FamilyChart')
  panel.classList.remove('d-none')

  const cardSize = { w: 320, h: 138 }
  const initialDisplay = buildDisplayTreeData()
  f3Chart = f3.createChart('#FamilyChart', initialDisplay)
    .setTransitionTime(0)
    .setCardXSpacing(cardSize.w + 38)
    .setCardYSpacing(cardSize.h + 56)

  const f3Card = f3Chart.setCardHtml()
    .setCardDim({ w: cardSize.w, h: cardSize.h })
    .setCardDisplay([['first name', 'last name'], ['birthday']])
    .setStyle('imageRect')

  const relationshipLayer = d3.select(f3Chart.svg).select('.links_view')
  const drawLine = d3.line().x(({ x }) => x).y(({ y }) => y)
  let lineage

  f3Chart.setBeforeUpdate((props) => {
    const people = f3Chart.store.getData()
    lineage = getTreeLineage(people, null, kinshipSettings)
    if (!cachedLayout) {
      cachedLayout = layoutTree(people, { cardWidth: cardSize.w, cardHeight: cardSize.h, spouseGap: 38 })
    }
    const tree = f3Chart.store.getTree()
    tree.data = people.map((person) => {
      const { x, y } = cachedLayout.cards.get(person.id)
      return {
        data: person,
        tid: person.id,
        depth: 0,
        all_rels_displayed: true,
        x: x + cardSize.w / 2,
        y: y + cardSize.h / 2,
      }
    })
    if (props.tree_position === 'main_to_middle') {
      const reference = f3Chart.getMainDatum()
      const index = tree.data.findIndex(({ tid }) => tid === reference.id)
      if (index > 0) tree.data.unshift(...tree.data.splice(index, 1))
    }
    const padding = 40
    tree.dim = {
      x_off: padding,
      y_off: padding,
      width: cachedLayout.width + 2 * padding,
      height: cachedLayout.height + 2 * padding,
    }
    relationshipLayer
      .selectAll('.tree-relationship')
      .data(cachedLayout.links)
      .join('path')
      .attr('class', ({ spouse }) => (spouse ? 'tree-relationship tree-spouse-line' : 'tree-relationship'))
      .attr('fill', 'none')
      .attr('stroke-width', 2)
      .attr('stroke-linecap', 'round')
      .attr('stroke-linejoin', 'round')
      .attr('d', ({ points }) => drawLine(points))
  })

  f3Card.setOnCardUpdate(function (d) {
    const card = this.querySelector('.card-inner')
    const label = card.querySelector('.card-label')
    const person = d.data.data
    const name = personDisplayName(d.data)
    const isPending = Boolean(d.data._pending_draft)
    card.classList.toggle('tree-person-pending', isPending)
    label.replaceChildren()

    const heading = document.createElement('div')
    heading.className = 'tree-person-heading'
    const generation = document.createElement('span')
    generation.className = 'tree-person-generation'
    generation.textContent = lineage.generations.has(d.data.id)
      ? `Đời thứ ${lineage.generations.get(d.data.id)}`
      : 'Chưa rõ đời'
    heading.append(generation)
    if (isPending) {
      const pendingBadge = document.createElement('span')
      pendingBadge.className = 'tree-pending-badge'
      pendingBadge.textContent = '⏳ Chờ duyệt'
      heading.append(pendingBadge)
    }
    label.append(heading)

    const nameEl = document.createElement('div')
    nameEl.className = 'tree-person-name'
    nameEl.textContent = name
    label.append(nameEl)

    const dates = document.createElement('div')
    dates.className = 'tree-person-dates'
    dates.textContent = person.birthday ? `Sinh ${displayDate(person.birthday)}` : 'Chưa rõ ngày sinh'
    if (person.death) dates.textContent += ` · Mất ${displayDate(person.death)}`
    label.append(dates)

    if (!isPending) {
      const addButton = document.createElement('button')
      addButton.type = 'button'
      addButton.className = 'tree-person-add'
      addButton.textContent = '+'
      addButton.title = `Thêm người thân cho ${name}`
      addButton.setAttribute('aria-label', `Thêm người thân cho ${name}`)
      addButton.addEventListener('click', (event) => {
        event.stopPropagation()
        openPersonModal(d.data.id, 'add')
      })
      card.append(addButton)
    }
  })

  f3Card.setOnCardClick((_e, d) => {
    if (d.data._pending_draft) {
      showPageSuccess(`⏳ “${personDisplayName(d.data)}” đã được bạn gửi và đang chờ quản trị viên duyệt. Bạn không cần gửi lại lần nữa.`)
      return
    }
    openPersonModal(d.data.id, 'menu')
  })

  f3Chart.updateTree({ initial: true, tree_position: 'fit', transition_time: 0 })
  renderPendingBar()

  // Zoom & Fit buttons
  for (const [id, amount] of [['suggest-zoom-in', 1.25], ['suggest-zoom-out', 0.8]]) {
    byId(id).addEventListener('click', () => {
      const svg = chartEl.querySelector('svg.main_svg')
      if (svg) f3.handlers.manualZoom({ svg, amount, transition_time: 0 })
    })
  }
  byId('suggest-fit').addEventListener('click', () => {
    f3Chart?.updateTree({ tree_position: 'fit', transition_time: 0 })
  })

  // Search bar on the visual tree
  const searchInput = byId('suggest-tree-search')
  const searchResults = byId('suggest-tree-search-results')
  const searchWrap = searchInput.parentElement

  function renderSearchResults() {
    const q = searchable(searchInput.value.trim())
    searchResults.replaceChildren()
    searchResults.hidden = !q
    if (!q) return
    const words = q.split(/\s+/)
    const matches = treeData.filter((p) => {
      const name = searchable(personDisplayName(p))
      return words.every((w) => name.includes(w))
    })
    for (const p of matches.slice(0, 8)) {
      const btn = document.createElement('button')
      btn.type = 'button'
      const info = personsById.get(p.id)
      const gen = genText(info?.generation)
      btn.textContent = personDisplayName(p)
      const subParts = [gen, [p.data.birthday, p.data.death].filter(Boolean).map(displayDate).join(' – ')].filter(Boolean)
      if (subParts.length) {
        const small = document.createElement('small')
        small.textContent = subParts.join(' · ')
        btn.append(small)
      }
      btn.addEventListener('click', () => {
        searchInput.value = ''
        searchResults.hidden = true
        f3Chart.updateMainId(p.id)
        f3Chart.updateTree({ initial: false, tree_position: 'main_to_middle', transition_time: 0 })
        openPersonModal(p.id, 'menu')
      })
      searchResults.append(btn)
    }
    if (!matches.length) {
      const empty = document.createElement('span')
      empty.textContent = 'Không tìm thấy thành viên'
      searchResults.append(empty)
    }
  }

  searchInput.addEventListener('input', renderSearchResults)
  searchInput.addEventListener('focus', renderSearchResults)
  searchWrap.addEventListener('focusout', (e) => {
    if (!searchWrap.contains(e.relatedTarget)) searchResults.hidden = true
  })
}

/* =========================================================
   Form Handlers (Edit Info/Media, Add Relative, GPS, 3D)
   ========================================================= */
function setupEditForm() {
  const form = byId('pam-form-edit')
  const mediaInput = byId('f-media')
  const recordBtn = byId('suggest-record-btn')
  const discardAudioBtn = byId('suggest-discard-audio')
  const recordStatus = byId('suggest-record-status')
  const playback = byId('suggest-playback')
  const submitBtn = byId('suggest-submit-btn')

  let recorder = null
  let recordedBlob = null
  let recordTimer = null

  function clearRecordedAudio() {
    recordedBlob = null
    if (playback.src) URL.revokeObjectURL(playback.src)
    playback.removeAttribute('src')
    playback.classList.add('d-none')
    discardAudioBtn.classList.add('d-none')
    recordStatus.classList.add('d-none')
  }

  mediaInput.addEventListener('change', () => {
    if (mediaInput.files?.length) clearRecordedAudio()
  })
  discardAudioBtn.addEventListener('click', clearRecordedAudio)

  if (navigator.mediaDevices?.getUserMedia && window.MediaRecorder) {
    recordBtn.classList.remove('d-none')
    recordBtn.addEventListener('click', async () => {
      if (recorder?.state === 'recording') {
        recorder.stop()
        return
      }
      let stream
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        recorder = new MediaRecorder(stream)
        const chunks = []
        recorder.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data)
        }
        recorder.onstop = () => {
          clearTimeout(recordTimer)
          stream.getTracks().forEach((t) => t.stop())
          recordBtn.textContent = '🎙️ Bấm ghi âm lời kể'
          mediaInput.disabled = false
          submitBtn.disabled = false
          const mime = (recorder.mimeType || 'audio/webm').split(';')[0]
          const blob = new Blob(chunks, { type: mime })
          if (!blob.size || blob.size > MAX_MEDIA_BYTES) {
            showModalError('Đoạn ghi âm không hợp lệ hoặc quá dài.')
            return
          }
          clearRecordedAudio()
          mediaInput.value = ''
          recordedBlob = blob
          playback.src = URL.createObjectURL(blob)
          playback.classList.remove('d-none')
          discardAudioBtn.classList.remove('d-none')
          recordStatus.classList.remove('d-none')
          recordStatus.textContent = '✓ Đã ghi âm xong. Cô chú có thể nghe lại rồi bấm gửi.'
        }
        recorder.start()
        recordTimer = setTimeout(() => {
          if (recorder?.state === 'recording') recorder.stop()
        }, 120_000)
        recordBtn.textContent = '⏹️ Dừng ghi âm'
        mediaInput.disabled = true
        submitBtn.disabled = true
        recordStatus.classList.remove('d-none')
        recordStatus.textContent = 'Đang ghi âm (tối đa 2 phút)…'
      } catch {
        stream?.getTracks().forEach((t) => t.stop())
        showModalError('Không mở được micro. Cô chú có thể chọn tệp có sẵn trên máy.')
      }
    })
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (!activePerson) return
    pamError.classList.add('d-none')
    syncSenderInputs(byId('f-senderName').value)

    const mediaFile = recordedBlob
      ? new File([recordedBlob], 'ghi-am.webm', { type: recordedBlob.type || 'audio/webm' })
      : mediaInput.files?.[0] || null

    if (mediaFile && mediaFile.size > MAX_MEDIA_BYTES) {
      showModalError('Tệp đính kèm vượt quá 20 MB.')
      return
    }

    const payload = {
      action: 'submit',
      kind: 'member-info',
      personId: activePerson.id,
      senderName: byId('f-senderName').value.trim(),
      note: byId('f-note').value.trim(),
      changes: {
        lastName: byId('f-lastName').value.trim(),
        firstName: byId('f-firstName').value.trim(),
        birthDateText: byId('f-birthDateText').value.trim(),
        deathDateText: byId('f-deathDateText').value.trim(),
        birthplace: byId('f-birthplace').value.trim(),
        profession: byId('f-profession').value.trim(),
        bio: byId('f-bio').value.trim(),
      },
    }

    submitBtn.disabled = true
    submitBtn.textContent = 'Đang gửi…'
    try {
      const query = token ? `?t=${encodeURIComponent(token)}` : ''
      const url = `/api/families/${encodeURIComponent(familyId)}/proposals${query}`
      if (mediaFile) {
        const formData = new FormData()
        formData.append('payload', JSON.stringify(payload))
        formData.append('media', mediaFile)
        const res = await fetch(url, { method: 'POST', credentials: 'same-origin', body: formData })
        const data = await res.json().catch(() => null)
        if (!res.ok) throw new ApiError(data?.error || 'Không gửi được đề xuất.', res.status)
      } else {
        await apiFetch(url, { method: 'POST', body: JSON.stringify(payload) })
      }
      mediaInput.value = ''
      clearRecordedAudio()
      personModal.hide()
      showPageSuccess(`✓ Đã gửi đề xuất cập nhật cho ${activePerson.name}! Quản trị viên sẽ xem và xác nhận.`)
    } catch (err) {
      showModalError(err instanceof ApiError ? err.message : 'Chưa gửi được đề xuất.')
    } finally {
      submitBtn.disabled = false
      submitBtn.textContent = '✓ Gửi để quản trị viên duyệt'
    }
  })
}

function setupAddRelativeForm() {
  const form = byId('pam-form-add')
  const genderWrap = byId('rel-gender-wrap')
  const genderSelect = byId('rel-gender')
  const submitBtn = byId('rel-submit-btn')

  form.addEventListener('change', (e) => {
    if (e.target.name !== 'relType') return
    const rel = e.target.value
    const autoGender = rel === 'father' || rel === 'mother'
    genderWrap.classList.toggle('d-none', autoGender)
    genderSelect.required = !autoGender
    if (rel === 'father') genderSelect.value = 'M'
    else if (rel === 'mother') genderSelect.value = 'F'
  })

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (!activePerson) return
    pamError.classList.add('d-none')
    const relInput = form.querySelector('input[name="relType"]:checked')
    const firstName = byId('rel-firstName').value.trim()
    if (!relInput) {
      showModalError('Vui lòng chọn mối quan hệ (Cha, Mẹ, Con hoặc Vợ / Chồng).')
      return
    }
    if (!firstName) {
      showModalError('Vui lòng nhập Tên của người thân mới.')
      return
    }

    syncSenderInputs(byId('rel-sender').value)
    submitBtn.disabled = true
    submitBtn.textContent = 'Đang gửi…'
    const rel = relInput.value
    const gender = rel === 'father' ? 'M' : rel === 'mother' ? 'F' : genderSelect.value

    const lastNameVal = byId('rel-lastName').value.trim()
    const birthVal = byId('rel-birth').value.trim()
    const deathVal = byId('rel-death').value.trim()
    const duplicateInSession = pendingDrafts.some(
      (d) =>
        d.anchorId === activePerson.id &&
        d.relation === rel &&
        searchable([d.lastName, d.firstName].filter(Boolean).join(' ')) === searchable([lastNameVal, firstName].filter(Boolean).join(' '))
    )
    if (duplicateInSession) {
      showModalError('Bạn vừa gửi thêm thành viên này trong phiên làm việc hiện tại rồi (đang hiện ô nét đứt chờ duyệt).')
      submitBtn.disabled = false
      submitBtn.textContent = '✓ Gửi duyệt & thêm vào cây'
      return
    }

    try {
      const query = token ? `?t=${encodeURIComponent(token)}` : ''
      const { proposal } = await apiFetch(`/api/families/${encodeURIComponent(familyId)}/proposals${query}`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'submit',
          kind: 'add-relative',
          personId: activePerson.id,
          relation: rel,
          senderName: byId('rel-sender').value.trim(),
          newPerson: {
            lastName: lastNameVal,
            firstName,
            gender,
            birthDateText: birthVal,
            deathDateText: deathVal,
          },
        }),
      })
      const fullName = [lastNameVal, firstName].filter(Boolean).join(' ')
      pendingDrafts.push({
        tempId: `pending-${proposal?.id || crypto.randomUUID()}`,
        anchorId: activePerson.id,
        relation: rel,
        lastName: lastNameVal,
        firstName,
        gender,
        birthDateText: birthVal,
        deathDateText: deathVal,
      })
      refreshVisualTree('inherit')
      personModal.hide()
      showPageSuccess(`✓ Đã gửi đề xuất thêm ${fullName} cho ${activePerson.name}! Thẻ tạm nét đứt đã hiện trên cây cho cả dòng họ thấy — quản trị viên sẽ duyệt gộp chính thức.`)
    } catch (err) {
      showModalError(err instanceof ApiError ? err.message : 'Chưa gửi được đề xuất thêm người thân.')
    } finally {
      submitBtn.disabled = false
      submitBtn.textContent = '✓ Gửi duyệt & thêm vào cây'
    }
  })
}

function setupGpsForm() {
  const form = byId('pam-form-gps')
  const gpsBtn = byId('gps-only-btn')
  const gpsStatus = byId('gps-only-status')
  const submitBtn = byId('gps-submit-btn')
  let coords = null

  personModalEl.addEventListener('hidden.bs.modal', () => {
    coords = null
    gpsStatus.classList.add('d-none')
    gpsBtn.textContent = '📍 Bấm để lấy vị trí tôi đang đứng'
    submitBtn.disabled = true
  })

  gpsBtn.addEventListener('click', () => {
    pamError.classList.add('d-none')
    gpsStatus.classList.remove('d-none', 'text-danger', 'text-success')
    if (!navigator.geolocation) {
      gpsStatus.classList.add('text-danger')
      gpsStatus.textContent = 'Điện thoại này chưa hỗ trợ định vị GPS.'
      return
    }
    gpsBtn.disabled = true
    gpsBtn.textContent = '⏳ Đang đo tọa độ GPS…'
    gpsStatus.textContent = 'Vui lòng chờ vài giây và bấm “Cho phép” nếu điện thoại hỏi quyền vị trí…'

    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        coords = {
          latitude: Number(c.latitude.toFixed(7)),
          longitude: Number(c.longitude.toFixed(7)),
          accuracy: Math.round(c.accuracy),
        }
        gpsStatus.classList.add('text-success')
        gpsStatus.textContent = `✓ Đã lấy được tọa độ GPS (sai số ~${coords.accuracy} m).`
        gpsBtn.disabled = false
        gpsBtn.textContent = '📍 Lấy lại vị trí GPS'
        submitBtn.disabled = false
      },
      () => {
        coords = null
        gpsStatus.classList.add('text-danger')
        gpsStatus.textContent = 'Chưa lấy được GPS. Hãy bật Định vị trên điện thoại và thử lại.'
        gpsBtn.disabled = false
        gpsBtn.textContent = '📍 Thử lấy vị trí lại'
        submitBtn.disabled = true
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    )
  })

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (!activePerson || !coords) return
    pamError.classList.add('d-none')
    syncSenderInputs(byId('gps-sender').value)
    submitBtn.disabled = true
    submitBtn.textContent = 'Đang gửi…'

    try {
      const query = token ? `?t=${encodeURIComponent(token)}` : ''
      await apiFetch(`/api/families/${encodeURIComponent(familyId)}/proposals${query}`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'submit',
          kind: 'grave-location',
          personId: activePerson.id,
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
          senderName: byId('gps-sender').value.trim(),
        }),
      })
      personModal.hide()
      showPageSuccess(`✓ Đã gửi vị trí mộ của ${activePerson.name}! Quản trị viên sẽ xem và xác nhận cập nhật lên bản đồ.`)
    } catch (err) {
      showModalError(err instanceof ApiError ? err.message : 'Chưa gửi được vị trí mộ.')
    } finally {
      submitBtn.disabled = false
      submitBtn.textContent = '✓ Gửi vị trí mộ để duyệt'
    }
  })
}

function setup3DModal() {
  const openBtn = byId('open-3d-modal-btn')
  const c3dForm = byId('panel-space3d')
  const c3dError = byId('c3d-error')
  const c3dFilePreview = byId('c3d-file-preview')
  const c3dFileName = byId('c3d-file-name')
  const c3dVideoPreview = byId('c3d-video-preview')
  const c3dImgPreview = byId('c3d-img-preview')
  const c3dSubmitBtn = byId('c3d-submit-btn')
  const c3dProgressWrap = byId('c3d-progress-wrap')
  const c3dProgressBar = byId('c3d-progress-bar')
  const c3dProgressPct = byId('c3d-progress-pct')

  let selectedFile = null
  let previewObjectUrl = null

  openBtn.addEventListener('click', () => {
    c3dError.classList.add('d-none')
    space3dModal.show()
  })

  function setSelectedFile(file) {
    c3dError.classList.add('d-none')
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl)
      previewObjectUrl = null
    }
    if (!file) {
      selectedFile = null
      c3dFilePreview.classList.add('d-none')
      c3dSubmitBtn.disabled = true
      return
    }
    if (file.size > MAX_3D_MEDIA_BYTES) {
      c3dError.textContent = 'Tệp vượt quá 80 MB. Cô chú vui lòng quay ngắn lại (20–50 giây) rồi thử lại.'
      c3dError.classList.remove('d-none')
      selectedFile = null
      c3dFilePreview.classList.add('d-none')
      c3dSubmitBtn.disabled = true
      return
    }
    selectedFile = file
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1)
    c3dFileName.textContent = `Đã chọn: ${file.name || 'tu-lieu-3d'} (${sizeMb} MB)`
    c3dFilePreview.classList.remove('d-none')
    previewObjectUrl = URL.createObjectURL(file)
    if (file.type.startsWith('video/')) {
      c3dVideoPreview.src = previewObjectUrl
      c3dVideoPreview.classList.remove('d-none')
      c3dImgPreview.classList.add('d-none')
    } else if (file.type.startsWith('image/')) {
      c3dImgPreview.src = previewObjectUrl
      c3dImgPreview.classList.remove('d-none')
      c3dVideoPreview.classList.add('d-none')
    }
    c3dSubmitBtn.disabled = false
  }

  for (const inputId of ['c3d-video-camera', 'c3d-photo-camera', 'c3d-gallery']) {
    byId(inputId)?.addEventListener('change', (e) => {
      if (e.target.files?.[0]) setSelectedFile(e.target.files[0])
    })
  }

  c3dForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (!selectedFile) return
    c3dError.classList.add('d-none')
    syncSenderInputs(byId('c3d-sender').value)
    c3dSubmitBtn.disabled = true
    c3dSubmitBtn.textContent = 'Đang tải lên…'
    c3dProgressWrap.classList.remove('d-none')
    c3dProgressBar.style.width = '0%'
    c3dProgressPct.textContent = '0%'

    const payload = {
      action: 'submit',
      kind: '3d-reference',
      spaceType: byId('c3d-space-type').value,
      spaceName: byId('c3d-space-name').value.trim(),
      angleLabel: byId('c3d-note').value.trim() || 'Tư liệu dựng 3D',
      senderName: byId('c3d-sender').value.trim(),
      note: byId('c3d-note').value.trim(),
    }

    const formData = new FormData()
    formData.append('payload', JSON.stringify(payload))
    formData.append('media', selectedFile)

    const query = token ? `?t=${encodeURIComponent(token)}` : ''
    const url = `/api/families/${encodeURIComponent(familyId)}/proposals${query}`

    try {
      await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open('POST', url)
        xhr.withCredentials = true
        xhr.upload.addEventListener('progress', (e) => {
          if (e.lengthComputable) {
            const pct = Math.min(99, Math.round((e.loaded / e.total) * 100))
            c3dProgressBar.style.width = `${pct}%`
            c3dProgressPct.textContent = `${pct}%`
          }
        })
        xhr.addEventListener('load', () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            c3dProgressBar.style.width = '100%'
            c3dProgressPct.textContent = '100%'
            resolve()
          } else {
            let msg = 'Không gửi được tư liệu 3D.'
            try {
              const parsed = JSON.parse(xhr.responseText)
              if (parsed?.error) msg = parsed.error
            } catch {}
            reject(new Error(msg))
          }
        })
        xhr.addEventListener('error', () => reject(new Error('Mất kết nối mạng khi tải tệp.')))
        xhr.send(formData)
      })

      const label = [payload.spaceType, payload.spaceName].filter(Boolean).join(' – ')
      byId('c3d-note').value = ''
      setSelectedFile(null)
      space3dModal.hide()
      showPageSuccess(`✓ Đã gửi tư liệu dựng 3D cho ${label}! Quản trị viên sẽ xem và hoàn thiện mô hình 3D.`)
    } catch (err) {
      c3dError.textContent = err.message || 'Không gửi được tư liệu 3D.'
      c3dError.classList.remove('d-none')
    } finally {
      c3dProgressWrap.classList.add('d-none')
      c3dSubmitBtn.textContent = '✓ Gửi tư liệu dựng 3D'
      c3dSubmitBtn.disabled = !selectedFile
    }
  })
}

async function init() {
  const session = await apiFetch('/api/auth/me').catch(() => null)
  mountAppShell({ activeHref: '/trees.html', userEmail: session?.user?.email || '', isAdmin: session?.user?.isAdmin })

  const savedSender = localStorage.getItem(SENDER_KEY) || ''
  if (savedSender) syncSenderInputs(savedSender)

  if (!familyId) {
    byId('suggest-family-name').textContent = ''
    showPageError('Thiếu thông tin gia phả trên đường dẫn.')
    return
  }

  try {
    const q = new URLSearchParams({ mode: 'form' })
    if (token) q.set('t', token)
    const data = await apiFetch(`/api/families/${encodeURIComponent(familyId)}/proposals?${q}`)
    byId('suggest-family-name').textContent = data.family.name
    kinshipSettings = data.kinshipSettings || kinshipSettings
    treeData = data.treeData || []
    personsById = new Map((data.persons || []).map((p) => [p.id, p]))
    pendingDrafts = Array.isArray(data.pendingAdditions) ? data.pendingAdditions : []

    const tombQuery = new URLSearchParams({ family: familyId })
    if (token) tombQuery.set('t', token)
    const tombLink = byId('suggest-tomb-link')
    tombLink.href = `/tomb-map.html?${tombQuery}`
    tombLink.hidden = false
    byId('open-3d-modal-btn').hidden = false

    setupEditForm()
    setupAddRelativeForm()
    setupGpsForm()
    setup3DModal()

    if (treeData.length > 0) {
      mountVisualTree()
    } else {
      showPageError('Cây gia phả này chưa có thành viên nào để hiển thị.')
    }

    if (location.hash === '#tu-lieu-3d') {
      space3dModal.show()
    } else if (initialPersonId && personsById.has(initialPersonId)) {
      openPersonModal(initialPersonId, 'menu')
    }
  } catch (err) {
    byId('suggest-family-name').textContent = ''
    showPageError(err instanceof ApiError ? err.message : 'Liên kết không hợp lệ hoặc đã hết hạn.')
  }
}

init()

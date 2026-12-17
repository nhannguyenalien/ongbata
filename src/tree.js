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
import { kinshipLabel, kinshipLabels, kinshipStyles } from '../lib/kinship-settings.js'
import { getTreeLineage } from './lib/tree-lineage.js'
import { computeOperations, parseGraveCoordinates } from './lib/tree-diff.js'
import {
  getUpcomingAnniversaries,
  formatDaysUntil,
  formatShortDate,
  formatSolarFull,
  isLunarText,
  toggleLunarSuffix,
  downloadAnniversaryIcs,
  downloadAllAnniversariesIcs,
} from './lib/anniversaries.js'
import { requestAnniversaryNotifications, showBrowserNotification } from './lib/pwa.js'
import { buildDemoTreePayload } from './lib/demo-tree-data.js'

const params = new URL(window.location.href).searchParams
const isDemo = params.get('demo') === '1'
const isEmbed = params.get('embed') === '1'
if (isEmbed) document.body.classList.add('tree-embed')
if (isDemo) document.body.classList.add('tree-demo')
const familyId = isDemo ? 'demo' : params.get('family')
const accessParams = new URLSearchParams()
if (params.has('vp')) accessParams.set('vp', params.get('vp'))
const familyNameEl = document.getElementById('family-name')
const saveStatus = document.getElementById('save-status')
const retrySave = document.getElementById('retry-tree-save')
const addMemberBtn = document.getElementById('add-member-btn')
const themeToggleBtn = document.getElementById('theme-toggle-btn')
const treeControls = document.getElementById('tree-controls')
const emptyState = document.getElementById('empty-state')
const familyChartEl = document.getElementById('FamilyChart')
const chartCard = familyChartEl.closest('.card')
const tombMapLink = document.getElementById('tomb-map-link')
const familySubpageQs = new URLSearchParams({ family: familyId, ...Object.fromEntries(accessParams) }).toString()
tombMapLink.href = `/tomb-map.html?${familySubpageQs}`
const journalLink = document.getElementById('journal-link')
if (journalLink) journalLink.href = `/journal.html?${familySubpageQs}`

const THEME_KEY = 'tree-theme'
function applyTheme(theme) {
  familyChartEl.classList.toggle('theme-dark', theme === 'dark')
  themeToggleBtn.textContent = theme === 'dark' ? '☀️ Nền sáng' : '🌙 Nền tối'
}
applyTheme(localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light')
themeToggleBtn.addEventListener('click', () => {
  const next = familyChartEl.classList.contains('theme-dark') ? 'light' : 'dark'
  localStorage.setItem(THEME_KEY, next)
  applyTheme(next)
})

if (!familyId) {
  document.body.innerHTML = '<div class="container py-5"><div class="alert alert-danger">Thiếu tham số family trên đường dẫn.</div></div>'
  throw new Error('Missing family id')
}

let serverSnapshot = []
let pendingTreeSave = Promise.resolve(true)
let f3Chart
let f3EditTree
let viewerKey
let viewerId
const viewerSearch = document.getElementById('tree-viewer')
const viewerLabel = document.getElementById('tree-reference')
const centerButton = document.getElementById('tree-center')

const kinshipModal = document.getElementById('kinship-modal')
const kinshipForm = document.getElementById('kinship-form')
const kinshipStyle = kinshipForm.elements.style
const kinshipChoices = [...kinshipStyle]
const kinshipSave = document.getElementById('kinship-save')
const kinshipStatus = document.getElementById('kinship-status')
const kinshipFields = document.getElementById('kinship-fields')
const kinshipInputs = new Map()
const kinshipPreferenceKey = `tree-kinship-style:${familyId}`
let familyKinship = { style: 'confucian', labels: {} }
let canEditKinship = false
let canManageContributions = false

function contributionInboxUrl(personId) {
  const query = new URLSearchParams({ manage: 'family', family: familyId })
  if (personId) query.set('person', personId)
  return '/contribute.html?' + query
}
let preferredKinshipStyle = localStorage.getItem(kinshipPreferenceKey)

function currentKinshipStyle() {
  return !canEditKinship && kinshipStyles.includes(preferredKinshipStyle)
    ? preferredKinshipStyle
    : familyKinship.style
}

function describeKinshipStyle() {
  const style = kinshipStyles.includes(kinshipStyle.value) ? kinshipStyle.value : familyKinship.style
  document.getElementById('kinship-description').textContent = style === 'taoist'
    ? 'Ví dụ Ông sơ, Bà sơ, Tổ tiên.'
    : 'Ví dụ Cao tổ phụ, Cao tổ mẫu, Tiên tổ.'
  for (const [key, input] of kinshipInputs) input.placeholder = kinshipLabel(key, style, {})
}

kinshipModal.addEventListener('show.bs.modal', () => {
  if (kinshipSave.disabled) return
  kinshipStatus.hidden = true
  document.getElementById('kinship-custom').open = false
  document.getElementById('kinship-family-default').hidden = canEditKinship
  const selectedStyle = canEditKinship ? familyKinship.style
    : kinshipStyles.includes(preferredKinshipStyle) ? preferredKinshipStyle : 'family'
  kinshipStyle.value = selectedStyle
  if (canEditKinship && !kinshipInputs.size) {
    for (const [key, [defaultLabel]] of Object.entries(kinshipLabels)) {
      const label = document.createElement('label')
      label.className = 'col-6 form-label'
      label.textContent = defaultLabel
      const input = document.createElement('input')
      input.className = 'form-control'
      input.maxLength = 32
      label.append(input)
      kinshipFields.append(label)
      kinshipInputs.set(key, input)
    }
  }
  for (const [key, input] of kinshipInputs) input.value = familyKinship.labels[key] ?? ''
  describeKinshipStyle()
})

kinshipForm.addEventListener('change', async (event) => {
  if (event.target.name !== 'style') return
  const style = kinshipStyle.value
  if (canEditKinship) {
    await saveKinship({ style, labels: familyKinship.labels })
    kinshipStyle.value = familyKinship.style
  } else {
    preferredKinshipStyle = kinshipStyles.includes(style) ? style : null
    if (preferredKinshipStyle) localStorage.setItem(kinshipPreferenceKey, style)
    else localStorage.removeItem(kinshipPreferenceKey)
    kinshipStatus.hidden = true
    f3Chart?.updateTree({ tree_position: 'inherit', transition_time: 0 })
  }
  describeKinshipStyle()
})

kinshipForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (!canEditKinship || kinshipSave.disabled) return
  const labels = Object.fromEntries([...kinshipInputs]
    .map(([key, input]) => [key, input.value.trim()])
    .filter(([, value]) => value))
  await saveKinship({ style: familyKinship.style, labels })
})

async function saveKinship(kinshipSettings) {
  const fields = [kinshipSave, ...kinshipChoices, ...kinshipInputs.values()]
  for (const field of fields) field.disabled = true
  kinshipStatus.hidden = false
  kinshipStatus.className = 'mt-3 mb-0'
  kinshipStatus.textContent = 'Đang lưu cách xưng hô…'
  try {
    await apiFetch(`/api/families/${familyId}`, {
      method: 'PATCH',
      body: JSON.stringify({ kinshipSettings }),
    })
    familyKinship = kinshipSettings
    f3Chart?.updateTree({ tree_position: 'inherit', transition_time: 0 })
    kinshipStatus.textContent = 'Đã lưu cách xưng hô.'
    kinshipStatus.classList.add('text-success')
  } catch (error) {
    kinshipStatus.textContent = error instanceof ApiError ? error.message : 'Chưa lưu được cách xưng hô. Vui lòng thử lại.'
    kinshipStatus.classList.add('text-danger')
  } finally {
    for (const field of fields) field.disabled = false
  }
}

function setViewer(id) {
  viewerId = id
  localStorage.setItem(viewerKey, id)
  centerButton.disabled = false
  centerReference(id)
}

for (const [id, amount] of [['tree-zoom-in', 1.25], ['tree-zoom-out', 0.8]]) {
  document.getElementById(id).addEventListener('click', () => {
    const svg = familyChartEl.querySelector('svg.main_svg')
    if (svg) f3.handlers.manualZoom({ svg, amount, transition_time: 0 })
  })
}
document.getElementById('tree-fit').addEventListener('click', () => {
  f3Chart?.updateTree({ tree_position: 'fit', transition_time: 0 })
})

function centerReference(personId) {
  if (personId) f3Chart.updateMainId(personId)
  f3Chart?.updateTree({ initial: false, tree_position: 'main_to_middle', transition_time: 0 })
}
centerButton.addEventListener('click', () => centerReference(viewerId))

function searchKey(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
}

function setupPersonSearch(input, onChoose, { chooseViewer = false } = {}) {
  const results = document.getElementById(input.getAttribute('aria-controls'))
  const wrapper = input.parentElement
  const selectedName = () => {
    const selected = serverSnapshot.find(({ id }) => id === viewerId)
    return selected ? personName(selected) : ''
  }

  function closeResults() {
    results.hidden = true
    if (chooseViewer) input.value = selectedName()
  }

  function renderResults() {
    const query = searchKey(input.value.trim())
    results.replaceChildren()
    results.hidden = !query && !chooseViewer
    if (results.hidden) return

    const words = query.split(/\s+/)
    const people = chooseViewer ? serverSnapshot : f3Chart?.store.getData() || []
    const lineageInfo = getTreeLineage(people, viewerId, { ...familyKinship, style: currentKinshipStyle() })
    const matches = people.filter((person) => {
      const name = searchKey(personName(person))
      return words.every((word) => name.includes(word))
    })
    if (chooseViewer) matches.sort((a, b) => personName(a).localeCompare(personName(b), 'vi'))
    for (const person of chooseViewer ? matches : matches.slice(0, 8)) {
      const result = document.createElement('button')
      result.type = 'button'
      result.textContent = personName(person)
      const gen = lineageInfo.generations.has(person.id) ? `Đời thứ ${lineageInfo.generations.get(person.id)}` : ''
      const life = [person.data.birthday, person.data.death].filter(Boolean).map(displayDate).join(' – ')
      const meta = [gen, life].filter(Boolean).join(' · ')
      if (meta) {
        const dates = document.createElement('small')
        dates.textContent = meta
        result.append(dates)
      }
      result.addEventListener('click', () => {
        onChoose(person.id)
        if (!chooseViewer) input.value = ''
        input.focus()
        closeResults()
      })
      results.append(result)
    }
    if (!matches.length) {
      const message = document.createElement('span')
      message.textContent = 'Không tìm thấy thành viên'
      results.append(message)
    }
  }

  input.addEventListener('focus', (event) => {
    if (results.contains(event.relatedTarget)) return
    if (chooseViewer) input.select()
    renderResults()
  })
  input.addEventListener('input', renderResults)
  wrapper.addEventListener('keydown', (event) => {
    if (event.isComposing) return
    if (event.key === 'Escape' && !results.hidden) {
      event.preventDefault()
      input.focus()
      closeResults()
    }
    if (event.key === 'Enter' && !results.hidden) {
      const choice = event.target === input ? results.querySelector('button') : event.target.closest('button')
      if (!choice) return
      event.preventDefault()
      choice.click()
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (results.hidden && chooseViewer) renderResults()
      if (results.hidden) return
      event.preventDefault()
      if (event.target === input) {
        results.querySelector(event.key === 'ArrowDown' ? 'button:first-child' : 'button:last-child')?.focus()
      } else if (event.key === 'ArrowDown') {
        event.target.nextElementSibling?.focus()
      } else {
        (event.target.previousElementSibling || input).focus()
      }
    }
  })
  wrapper.addEventListener('focusout', (event) => {
    if (!wrapper.contains(event.relatedTarget)) closeResults()
  })
}

setupPersonSearch(document.getElementById('tree-search'), (id) => {
  f3EditTree.closeForm()
  centerReference(id)
})
setupPersonSearch(viewerSearch, (id) => {
  f3EditTree.closeForm()
  setViewer(id)
}, { chooseViewer: true })

const pdfForm = document.getElementById('tree-pdf-form')
const pdfModal = document.getElementById('tree-pdf-modal')
const pdfStatus = document.getElementById('tree-pdf-status')
const pdfRootSelect = document.getElementById('tree-pdf-root')
pdfModal.addEventListener('show.bs.modal', () => {
  pdfStatus.hidden = true
  if (pdfRootSelect) {
    const sorted = [...serverSnapshot].sort((a, b) => (a.data?.generation ?? 0) - (b.data?.generation ?? 0))
    pdfRootSelect.innerHTML =
      `<option value="">Toàn bộ cây gia phả (${serverSnapshot.length} người)</option>` +
      sorted
        .map((p) => {
          const gen = p.data?.generation != null ? `Đời ${Number(p.data.generation) + 1} · ` : ''
          return `<option value="${p.id}">Chỉ nhánh: ${gen}${personName(p)}</option>`
        })
        .join('')
  }
})
pdfForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (!serverSnapshot.length) return

  const button = pdfForm.querySelector('button[type="submit"]')
  const paper = pdfForm.elements.paper
  const rootPersonId = pdfRootSelect ? pdfRootSelect.value : ''
  const snapshot = serverSnapshot
  const familyName = familyNameEl.textContent
  button.disabled = true
  paper.disabled = true
  if (pdfRootSelect) pdfRootSelect.disabled = true
  pdfStatus.hidden = false
  pdfStatus.textContent = 'Đang chuẩn bị sơ đồ PDF…'
  pdfStatus.classList.remove('text-danger')
  try {
    const { downloadTreePdf } = await import('./lib/tree-pdf.js')
    await downloadTreePdf(snapshot, familyName, paper.value, {
      rootPersonId,
      onProgress: ({ page, total }) => {
        pdfStatus.textContent = total > 1 ? `Đang xuất trang ${page}/${total}…` : 'Đang tạo bản in Cuốn Thư…'
      },
    })
    pdfStatus.textContent = '✓ Đã tạo và tải xuống PDF thành công!'
  } catch (error) {
    console.error('Family tree PDF export failed', error)
    pdfStatus.textContent = 'Không tạo được PDF. Vui lòng thử lại.'
    pdfStatus.classList.add('text-danger')
  } finally {
    button.disabled = false
    paper.disabled = false
    if (pdfRootSelect) pdfRootSelect.disabled = false
  }
})

function setStatus(text, tone) {
  saveStatus.textContent = text
  saveStatus.classList.remove('text-warning', 'text-success', 'text-danger')
  if (tone) saveStatus.classList.add(tone)
}

function personNameWithGen(person, dataList) {
  const name = personName(person)
  const list = dataList || f3Chart?.store.getData() || serverSnapshot
  const gen = list.length ? getTreeLineage(list, viewerId, { ...familyKinship, style: currentKinshipStyle() }).generations.get(person.id) : null
  return gen ? `${name} · Đời thứ ${gen}` : name
}

function populatePersonSelect(data) {
  const generations = getTreeLineage(data, viewerId, { ...familyKinship, style: currentKinshipStyle() }).generations
  for (const selector of ['#photo-form select[name="personId"]', '#invite-form select[name="personId"]']) {
    const select = document.querySelector(selector)
    const selectedId = select.value
    select.replaceChildren(
      ...data.map((person) => {
        const gen = generations.get(person.id)
        const label = gen ? `${personName(person)} · Đời thứ ${gen}` : personName(person)
        return new Option(label, person.id)
      })
    )
    if (data.some(({ id }) => id === selectedId)) select.value = selectedId
  }
}

const cardSize = { w: 320, h: 138 }

function setupCardActions(f3Card, f3EditTree) {
  const relationshipLayer = d3.select(f3Chart.svg).select('.links_view')
  const drawLine = d3.line().x(({ x }) => x).y(({ y }) => y)
  let lineage
  let layout
  let previousRelationships
  f3Chart.setBeforeUpdate((props) => {
    const reference = f3Chart.getMainDatum()
    const people = f3Chart.store.getData()
    lineage = getTreeLineage(people, viewerId, { ...familyKinship, style: currentKinshipStyle() })

    // The editor uses the library's local relationship view in its special modes.
    if (f3EditTree.isRemovingRelative() || f3EditTree.isAddingRelative()) {
      relationshipLayer.selectAll('.tree-relationship').remove()
      return
    }
    props.tree_position ??= 'inherit'
    const relationships = JSON.stringify(people.map(({ id, rels }) => [id, rels.parents, rels.spouses]))
    if (relationships !== previousRelationships) {
      layout = layoutTree(people, { cardWidth: cardSize.w, cardHeight: cardSize.h, spouseGap: 38 })
      previousRelationships = relationships
    }

    // Supply the full layout to family-chart while keeping its cards, editor and zoom.
    const tree = f3Chart.store.getTree()
    tree.data = people.map((person) => {
      const { x, y } = layout.cards.get(person.id)
      return {
        data: person, tid: person.id, depth: 0, all_rels_displayed: true,
        x: x + cardSize.w / 2, y: y + cardSize.h / 2,
      }
    })
    if (props.tree_position === 'main_to_middle') {
      const index = tree.data.findIndex(({ tid }) => tid === reference.id)
      if (index > 0) tree.data.unshift(...tree.data.splice(index, 1))
    }
    const padding = 40
    tree.dim = {
      x_off: padding, y_off: padding,
      width: layout.width + 2 * padding, height: layout.height + 2 * padding,
    }
    relationshipLayer.selectAll('.tree-relationship')
      .data(layout.links)
      .join('path')
      .attr('class', ({ spouse }) => spouse ? 'tree-relationship tree-spouse-line' : 'tree-relationship')
      .attr('fill', 'none')
      .attr('stroke-width', 1.5)
      .attr('stroke-linecap', 'round')
      .attr('stroke-linejoin', 'round')
      .attr('d', ({ points }) => drawLine(points))
  })

  f3Card.setOnCardUpdate(function (d) {
    if (d.data._new_rel_data || d.data.to_add || d.data.unknown) return

    const card = this.querySelector('.card-inner')
    const label = card.querySelector('.card-label')
    const person = d.data.data
    const name = personName(d.data)
    card.classList.toggle('tree-person-viewer', d.data.id === viewerId)
    label.replaceChildren()
    const heading = document.createElement('div')
    heading.className = 'tree-person-heading'
    const generation = document.createElement('span')
    generation.className = 'tree-person-generation'
    generation.textContent = lineage.generations.has(d.data.id)
      ? `Đời thứ ${lineage.generations.get(d.data.id)}`
      : 'Chưa rõ đời'
    heading.append(generation)
    const title = lineage.titles.get(d.data.id)
    if (title) {
      const titleEl = document.createElement('span')
      titleEl.className = 'tree-person-kin'
      titleEl.textContent = title
      titleEl.title = title
      heading.append(titleEl)
    }
    label.append(heading)
    const nameEl = document.createElement('div')
    nameEl.className = 'tree-person-name'
    nameEl.textContent = name
    nameEl.title = nameEl.textContent
    label.append(nameEl)
    const dates = document.createElement('div')
    dates.className = 'tree-person-dates'
    dates.textContent = person.birthday ? `Sinh ${displayDate(person.birthday)}` : 'Chưa rõ ngày sinh'
    if (person.death) dates.textContent += ` · Mất ${displayDate(person.death)}`
    label.append(dates)

    if (f3EditTree.isRemovingRelative()) return

    const addButton = document.createElement('button')
    addButton.type = 'button'
    addButton.className = 'tree-person-add'
    addButton.textContent = '+'
    addButton.title = 'Thêm người thân'
    addButton.setAttribute('aria-label', `Thêm người thân cho ${name}`)
    addButton.addEventListener('click', (event) => {
      event.stopPropagation()
      openRelativeDialog(d.data.id, addButton)
    })
    card.append(addButton)
  })

  f3Card.setOnCardClick((e, d) => {
    if (f3EditTree.isAddingRelative()) {
      if (d.data._new_rel_data) {
        f3EditTree.open(d.data)
      } else {
        f3EditTree.addRelativeInstance.onCancel()
        f3EditTree.closeForm()
      }
    } else {
      if (!f3EditTree.isRemovingRelative() && !d.data.unknown && !d.data.to_add) {
        f3Chart.updateMainId(d.data.id).updateTree({ transition_time: 0 })
      }
      f3EditTree.open(d.data)
    }
  })
}

const relativeForm = document.getElementById('relative-form')
const relativeModal = Modal.getOrCreateInstance(document.getElementById('relative-modal'))
const relativeDetails = document.getElementById('relative-details')
const relativeSubmit = relativeForm.querySelector('button[type="submit"]')
const relativeError = document.getElementById('relative-save-error')
let savingRelative = false
relativeForm.closest('.modal').addEventListener('hide.bs.modal', (event) => {
  if (savingRelative) event.preventDefault()
})
const relativeGender = document.getElementById('relative-gender')
const otherParentField = document.getElementById('relative-other-parent')
const parentGenders = { father: 'M', mother: 'F' }
let relativeAnchorId
let relativeTrigger

function displayDate(value) {
  return value.replace(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/, '$3/$2/$1')
}

function personName(person) {
  return [person.data['last name'], person.data['first name']].filter(Boolean).join(' ') || 'Chưa có tên'
}

function openRelativeDialog(id, trigger) {
  const editor = f3EditTree
  editor.addRelativeInstance.onCancel?.()
  editor.removeRelativeInstance.onCancel?.()
  const data = editor.exportData()
  const person = data.find((member) => member.id === id)
  if (!person) return

  relativeAnchorId = id
  relativeTrigger = trigger
  relativeForm.reset()
  relativeError.hidden = true
  relativeForm.elements.firstName.setCustomValidity('')
  relativeDetails.hidden = true
  relativeSubmit.disabled = true
  document.getElementById('relative-person').textContent = personNameWithGen(person, data)
  const parentIds = person.rels.parents || []
  for (const [role, gender] of Object.entries(parentGenders)) {
    const input = relativeForm.querySelector(`[value="${role}"]`)
    input.disabled = parentIds.length >= 2 || data.some((member) => (
      parentIds.includes(member.id) && member.data.gender === gender
    ))
    input.title = input.disabled ? 'Đã có thông tin trong cây' : ''
  }

  const partners = data.filter((member) => (
    person.rels.spouses?.includes(member.id) && member.data.gender !== person.data.gender
  ))
  relativeForm.elements.otherParent.replaceChildren(
    new Option('Để trống', ''),
    ...partners.map((partner) => new Option(personName(partner), partner.id)),
  )
  relativeModal.show()
}

relativeForm.elements.firstName.addEventListener('input', () => {
  relativeForm.elements.firstName.setCustomValidity('')
})
relativeForm.addEventListener('change', (event) => {
  if (event.target.name !== 'relation') return
  const role = event.target.value
  relativeDetails.hidden = false
  relativeSubmit.disabled = false
  relativeGender.hidden = Boolean(parentGenders[role])
  relativeForm.elements.gender.disabled = relativeGender.hidden
  otherParentField.hidden = role !== 'child'
})
relativeForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (savingRelative) return
  const fields = relativeForm.elements
  const role = fields.relation.value
  const firstName = fields.firstName.value.trim()
  if (!firstName) {
    fields.firstName.setCustomValidity('Vui lòng nhập tên.')
    fields.firstName.reportValidity()
    return
  }

  const data = f3EditTree.exportData()
  const anchor = data.find((member) => member.id === relativeAnchorId)
  const person = {
    id: crypto.randomUUID(),
    data: {
      'first name': firstName,
      'last name': fields.lastName.value.trim(),
      birthday: fields.birthday.value.trim(),
      gender: parentGenders[role] || fields.gender.value,
    },
    rels: { parents: [], children: [], spouses: [] },
  }
  if (role === 'child') {
    person.rels.parents.push(anchor.id)
    anchor.rels.children = [...(anchor.rels.children || []), person.id]
    const otherParent = data.find((member) => member.id === fields.otherParent.value)
    if (otherParent) {
      person.rels.parents.push(otherParent.id)
      otherParent.rels.children = [...(otherParent.rels.children || []), person.id]
    }
  } else if (role === 'spouse') {
    person.rels.spouses.push(anchor.id)
    anchor.rels.spouses = [...(anchor.rels.spouses || []), person.id]
  } else {
    person.rels.children.push(anchor.id)
    anchor.rels.parents = [...(anchor.rels.parents || []), person.id]
  }

  savingRelative = true
  relativeError.hidden = true
  const enabledFields = [...fields].filter((field) => !field.disabled)
  for (const field of enabledFields) field.disabled = true
  relativeSubmit.textContent = 'Đang lưu…'
  try {
    const nextData = [...data, person]
    await enqueueTreeSave(nextData)
    retrySave.hidden = true
    f3EditTree.closeForm()
    f3Chart.updateData(nextData).updateMainId(anchor.id)
      .updateTree({ tree_position: 'inherit' })
    setStatus('Đã lưu thành viên.', 'text-success')
  } catch (error) {
    relativeError.textContent = error instanceof ApiError ? error.message : 'Chưa lưu được thành viên. Vui lòng thử lại.'
    relativeError.hidden = false
    return
  } finally {
    savingRelative = false
    for (const field of enabledFields) field.disabled = false
    relativeSubmit.textContent = 'Lưu thành viên'
  }
  relativeModal.hide()
})
relativeForm.closest('.modal').addEventListener('shown.bs.modal', () => {
  relativeForm.querySelector('[name="relation"]:enabled').focus()
})
relativeForm.closest('.modal').addEventListener('hidden.bs.modal', () => {
  ;(relativeTrigger?.isConnected ? relativeTrigger : addMemberBtn).focus()
})

function setupMemberEditor(editor) {
  const modalEl = document.getElementById('edit-member-modal')
  const modal = Modal.getOrCreateInstance(modalEl)
  const fields = document.getElementById('edit-member-fields')
  const name = document.getElementById('edit-member-name')
  const removeControls = document.getElementById('remove-relation-controls')
  const cancelRemove = document.getElementById('cancel-remove-relation')
  const search = document.getElementById('tree-search')
  let returnFocus

  editor.absolute().setFormCont({
    el: fields,
    populate(form) {
      fields.replaceChildren(form)
      fields.scrollTop = 0
    },
    open() {
      removeControls.hidden = true
      if (modalEl.classList.contains('show')) return
      returnFocus = document.activeElement
      modal.show()
    },
    close() {
      modal.hide()
    },
  })

  modalEl.addEventListener('shown.bs.modal', () => fields.querySelector('input')?.focus())
  modalEl.addEventListener('hidden.bs.modal', () => {
    fields.replaceChildren()
    const focusTarget = !removeControls.hidden ? cancelRemove
      : returnFocus?.isConnected && returnFocus !== document.body ? returnFocus : search
    focusTarget.focus()
  })
  cancelRemove.addEventListener('click', () => editor.removeRelativeInstance.onCancel())

  function switchModal(open) {
    modalEl.addEventListener('hidden.bs.modal', open, { once: true })
    modal.hide()
  }

  editor.setOnFormCreation(({ cont, form_creator }) => {
    if (form_creator.removeRelativeActive) {
      removeControls.hidden = false
      modal.hide()
      return
    }
    const person = editor.store.getDatum(form_creator.datum_id)
    name.textContent = person ? personNameWithGen(person, editor.store.getData()) : ''
    const form = cont.querySelector('form')
    const grid = document.createElement('div')
    grid.className = 'member-edit-grid'
    const secondary = document.createElement('details')
    const summary = document.createElement('summary')
    summary.textContent = 'Thông tin bổ sung'
    const secondaryGrid = grid.cloneNode()
    secondary.append(summary, secondaryGrid)

    const fieldOrder = ['last name', 'first name', 'birthday', 'death', 'birthplace', 'deathplace', 'graveCoordinates', 'profession', 'bio']
    for (const [index, fieldName] of fieldOrder.entries()) {
      const input = form.elements.namedItem(fieldName)
      if (!input) continue
      const field = input.closest('.f3-form-field')
      input.id = `member-edit-field-${index}`
      input.removeAttribute('placeholder')
      field.querySelector('label').htmlFor = input.id
      if (fieldName === 'birthday') input.placeholder = 'VD 15/08/1992'
      if (fieldName === 'death') {
        input.placeholder = 'VD 15/07/1992 ÂL hoặc 15/08/1992'
        const calBar = document.createElement('div')
        calBar.className = 'd-flex align-items-center gap-2 mt-1'
        const solarBtn = document.createElement('button')
        solarBtn.type = 'button'
        solarBtn.className = 'btn btn-sm'
        solarBtn.textContent = '☀️ Dương lịch'
        const lunarBtn = document.createElement('button')
        lunarBtn.type = 'button'
        lunarBtn.className = 'btn btn-sm'
        lunarBtn.textContent = '🌙 Âm lịch'

        const syncCalButtons = (forceLunar = null) => {
          const lunar = forceLunar !== null ? forceLunar : isLunarText(input.value)
          solarBtn.className = `btn btn-sm ${lunar ? 'btn-outline-secondary' : 'btn-primary'}`
          lunarBtn.className = `btn btn-sm ${lunar ? 'btn-primary' : 'btn-outline-secondary'}`
          solarBtn.setAttribute('aria-pressed', String(!lunar))
          lunarBtn.setAttribute('aria-pressed', String(lunar))
          input.placeholder = lunar ? 'VD 15/07/1992 ÂL (hoặc 15/07 ÂL)' : 'VD 15/08/1992'
        }

        solarBtn.addEventListener('click', () => {
          if (input.value.trim()) {
            input.value = toggleLunarSuffix(input.value, false)
            input.dispatchEvent(new Event('input', { bubbles: true }))
          }
          syncCalButtons(false)
        })
        lunarBtn.addEventListener('click', () => {
          if (input.value.trim()) {
            input.value = toggleLunarSuffix(input.value, true)
            input.dispatchEvent(new Event('input', { bubbles: true }))
          }
          syncCalButtons(true)
        })
        input.addEventListener('input', () => syncCalButtons())
        syncCalButtons()
        calBar.append(solarBtn, lunarBtn)
        input.after(calBar)
      }
      if (index < 4) grid.append(field)
      else secondaryGrid.append(field)
    }

    const gender = form.querySelector('.f3-radio-group')
    if (gender) {
      const fieldset = document.createElement('fieldset')
      const legend = document.createElement('legend')
      legend.textContent = 'Giới tính'
      gender.querySelectorAll('label').forEach((label) => {
        const input = label.querySelector('input')
        label.replaceChildren(input, input.value === 'M' ? ' Nam' : ' Nữ')
      })
      fieldset.append(legend, gender)
      grid.insertBefore(fieldset, grid.children[2] || null)
    }

    const coordinates = form.elements.namedItem('graveCoordinates')
    if (coordinates) {
      coordinates.placeholder = 'VD 10.7769, 106.7009'
      const hint = document.createElement('small')
      hint.className = 'form-hint'
      hint.id = 'grave-coordinates-hint'
      hint.textContent = 'Nhập vĩ độ, kinh độ. Bản đồ hiển thị mộ của người đã mất.'
      coordinates.setAttribute('aria-describedby', hint.id)
      coordinates.after(hint)
      coordinates.addEventListener('input', () => coordinates.setCustomValidity(
        parseGraveCoordinates(coordinates.value) ? '' : 'Nhập vĩ độ, kinh độ bằng số, cách nhau bằng dấu phẩy.',
      ))
    }

    const actions = document.createElement('details')
    const actionsLabel = document.createElement('summary')
    actionsLabel.textContent = 'Ảnh và quan hệ'
    const buttons = document.createElement('div')
    buttons.className = 'member-edit-actions'
    actions.append(actionsLabel, buttons)
    if (!form_creator.new_rel) {
      if (person && canManageContributions && serverSnapshot.some(({ id }) => id === form_creator.datum_id)) {
        const invite = document.createElement('a')
        invite.className = 'btn btn-outline-secondary'
        invite.href = contributionInboxUrl(form_creator.datum_id)
        invite.target = '_blank'
        invite.rel = 'noopener'
        invite.textContent = 'Tạo link xin tư liệu'
        buttons.append(invite)
      }
      addAction('Thêm người thân', () => switchModal(() => openRelativeDialog(form_creator.datum_id, search)))
      addAction('Đổi ảnh đại diện', () => switchModal(() => {
        document.querySelector('#photo-form select[name="personId"]').value = form_creator.datum_id
        Modal.getOrCreateInstance(document.getElementById('photo-modal')).show()
      }))
      moveAction('.f3-remove-relative-btn', 'Xóa mối quan hệ')
      moveAction('.f3-delete-btn', 'Xóa người này', 'btn-outline-danger')
    }

    form.prepend(grid)
    if (secondaryGrid.childElementCount) form.append(secondary)
    if (buttons.childElementCount) form.append(actions)
    form.querySelectorAll('.f3-close-btn, .f3-form-buttons, hr').forEach((element) => element.hidden = true)
    const oldActions = form.querySelector('.f3-edit-btn, .f3-add-relative-btn')?.parentElement
    if (oldActions) oldActions.hidden = true

    function addAction(label, click) {
      const button = document.createElement('button')
      button.type = 'button'
      button.addEventListener('click', click)
      styleAction(button, label, 'btn-outline-secondary')
    }

    function moveAction(selector, label, style = 'btn-outline-secondary') {
      const button = form.querySelector(selector)
      if (button) styleAction(button, label, style)
    }

    function styleAction(button, label, style) {
      button.textContent = label
      button.classList.add('btn', style)
      buttons.append(button)
    }
  })
}

async function loadTree() {
  const {
    family,
    data,
    viewerPersonId,
    defaultViewerId,
    kinshipSettings,
    canEditKinship: isOwner,
    canManageContributions: canManage,
  } = isDemo
    ? buildDemoTreePayload()
    : await apiFetch(`/api/families/${familyId}/tree?${accessParams}`)
  familyKinship = { style: 'confucian', labels: {}, ...kinshipSettings }
  canEditKinship = Boolean(isOwner)
  canManageContributions = Boolean(canManage)
  const contributionInbox = document.getElementById('contribution-inbox-link')
  contributionInbox.href = contributionInboxUrl()
  contributionInbox.hidden = !canManageContributions
  if (canManageContributions) {
    setupProposalsManager()
  }
  document.getElementById('kinship-button').hidden = false
  document.getElementById('kinship-custom').hidden = !canEditKinship
  kinshipSave.hidden = !canEditKinship
  familyNameEl.textContent = family.name
  serverSnapshot = data
  populatePersonSelect(data)
  renderAnniversaries(data)
  const linkedViewer = data.find(({ id }) => id === viewerPersonId)
  const savedViewer = localStorage.getItem(viewerKey)
  viewerId =
    linkedViewer?.id ||
    data.find(({ id }) => id === savedViewer)?.id ||
    data.find(({ id }) => id === defaultViewerId)?.id ||
    null
  viewerLabel.hidden = !linkedViewer
  viewerLabel.textContent = linkedViewer ? `Bạn đang xem với tên ${personName(linkedViewer)}` : ''
  document.getElementById('tree-viewer-field').hidden = Boolean(linkedViewer)
  const viewer = data.find(({ id }) => id === viewerId)
  viewerSearch.value = viewer ? personName(viewer) : ''
  centerButton.disabled = !viewerId

  emptyState.classList.toggle('d-none', data.length > 0)
  chartCard.classList.toggle('d-none', data.length === 0)
  treeControls.classList.toggle('d-none', data.length === 0)

  if (data.length === 0) return

  if (!f3Chart) {
    f3Chart = f3.createChart('#FamilyChart', structuredClone(data))
    f3Chart.setCardXSpacing(420).setCardYSpacing(235).setTransitionTime(260).setSingleParentEmptyCard(false)
    const f3Card = f3Chart.setCardHtml().setCardDim(cardSize).setCardDisplay([])
    f3EditTree = f3Chart
      .editTree()
      // 'gender' deliberately left out: the library always renders its own gender
      // radio buttons regardless of setFields() (see getGenderField() in the library
      // source) — including it here a second time as a plain text field made a second
      // <input name="gender"> that fought the radio buttons for the same form value.
      .setFields([
        { id: 'first name', type: 'text', label: 'Tên' },
        { id: 'last name', type: 'text', label: 'Họ và tên đệm' },
        { id: 'birthday', type: 'text', label: 'Ngày sinh' },
        { id: 'death', type: 'text', label: 'Ngày mất (để trống nếu còn sống)' },
        { id: 'birthplace', type: 'text', label: 'Nơi sinh' },
        { id: 'deathplace', type: 'text', label: 'Nơi mất' },
        { id: 'graveCoordinates', type: 'text', label: 'Tọa độ mộ' },
        { id: 'profession', type: 'textarea', label: 'Nghề nghiệp' },
        { id: 'bio', type: 'textarea', label: 'Tiểu sử' },
      ])
      .setEditFirst(true)
      .setOnDelete((person, remove, finish) => {
        if (!window.confirm(`Bạn có chắc muốn xóa ${personName(person)} khỏi gia phả?`)) return
        if (person.id === viewerId) {
          viewerId = null
          localStorage.removeItem(viewerKey)
          viewerSearch.value = ''
          viewerLabel.hidden = true
          document.getElementById('tree-viewer-field').hidden = false
          centerButton.disabled = true
        }
        remove()
        finish()
      })
      .setOnChange(saveEditorChanges)
    f3EditTree.setEdit()
    // The "Add spouse / son / daughter / father / mother" placeholder cards shown while
    // adding a relative are hardcoded English too, but unlike Cancel/Submit/Male/Female
    // this one has an actual public setter.
    f3EditTree.addRelativeInstance.setAddRelLabels({
      father: 'Thêm cha',
      mother: 'Thêm mẹ',
      spouse: 'Thêm vợ/chồng',
      son: 'Thêm con trai',
      daughter: 'Thêm con gái',
    })
    setupMemberEditor(f3EditTree)
    setupCardActions(f3Card, f3EditTree)
    centerReference(viewerId)
  } else {
    f3Chart.updateData(structuredClone(data))
    f3Chart.updateTree()
  }
}

async function init() {
  if (isDemo) {
    viewerKey = 'tree-viewer:demo'
    if (!isEmbed) {
      mountAppShell({ activeHref: '/trees.html', userEmail: 'Trải nghiệm mẫu', isAdmin: false })
    }
    try {
      await loadTree()
    } catch (err) {
      setStatus('')
      document.getElementById('FamilyChart').innerHTML =
        `<div class="alert alert-danger m-3">${err instanceof ApiError ? err.message : 'Không tải được cây gia phả mẫu.'}</div>`
    }
    return
  }

  let me
  try {
    ;({ user: me } = await apiFetch('/api/auth/me'))
  } catch {
    window.location.href = '/'
    return
  }

  viewerKey = `tree-viewer:${me.id || me.email}:${familyId}`
  mountAppShell({ activeHref: '/trees.html', userEmail: me.email, isAdmin: me.isAdmin })

  try {
    await loadTree()
  } catch (err) {
    setStatus('')
    document.getElementById('FamilyChart').innerHTML =
      `<div class="alert alert-danger m-3">${err instanceof ApiError ? err.message : 'Không tải được cây gia phả.'}</div>`
  }
}

addMemberBtn.addEventListener('click', () => {
  if (serverSnapshot.length === 0) {
    Modal.getOrCreateInstance(document.getElementById('add-first-person-modal')).show()
    return
  }
  openRelativeDialog(f3Chart.getMainDatum().id, addMemberBtn)
})

const addFirstPersonForm = document.getElementById('add-first-person-form')
const addFirstPersonError = document.getElementById('add-first-person-error')
addFirstPersonForm.closest('.modal').addEventListener('shown.bs.modal', () => {
  addFirstPersonForm.elements.lastName.focus()
})

addFirstPersonForm.addEventListener('submit', async (e) => {
  e.preventDefault()
  const submit = addFirstPersonForm.querySelector('button[type="submit"]')
  if (submit.disabled) return
  addFirstPersonError.classList.add('d-none')
  submit.disabled = true

  const formData = new FormData(addFirstPersonForm)
  try {
    await apiFetch(`/api/families/${familyId}/persons`, {
      method: 'POST',
      body: JSON.stringify({
        firstName: formData.get('firstName'),
        lastName: formData.get('lastName') || '',
        gender: formData.get('gender'),
      }),
    })
    addFirstPersonForm.reset()
    Modal.getOrCreateInstance(document.getElementById('add-first-person-modal')).hide()
    await loadTree()
  } catch (err) {
    addFirstPersonError.textContent = err instanceof ApiError ? err.message : 'Không thêm được người này.'
    addFirstPersonError.classList.remove('d-none')
  } finally {
    submit.disabled = false
  }
})

function enqueueTreeSave(nextData) {
  if (isDemo) {
    serverSnapshot = structuredClone(nextData)
    populatePersonSelect(serverSnapshot)
    return Promise.resolve()
  }
  const save = pendingTreeSave.then(async () => {
    const operations = computeOperations(serverSnapshot, nextData)
    if (!operations.length) return
    await apiFetch(`/api/families/${familyId}/tree`, {
      method: 'PATCH',
      body: JSON.stringify({ operations }),
    })
    serverSnapshot = structuredClone(nextData)
    populatePersonSelect(serverSnapshot)
  })
  pendingTreeSave = save.then(() => true, () => false)
  return save
}

async function saveEditorChanges() {
  const nextData = f3EditTree.exportData()
  retrySave.hidden = true
  setStatus(isDemo ? 'Đã cập nhật trên bản mẫu.' : 'Đang lưu…', isDemo ? 'text-secondary' : undefined)
  const save = enqueueTreeSave(nextData)
  const latestSave = pendingTreeSave
  try {
    await save
    if (!isDemo && pendingTreeSave === latestSave) setStatus('Đã lưu thành viên.', 'text-success')
  } catch (error) {
    if (pendingTreeSave !== latestSave) return
    setStatus(error instanceof ApiError ? error.message : 'Chưa lưu được thay đổi.', 'text-danger')
    retrySave.hidden = false
  }
}

retrySave.addEventListener('click', saveEditorChanges)

const photoForm = document.getElementById('photo-form')
const photoError = document.getElementById('photo-error')

photoForm.addEventListener('submit', async (e) => {
  e.preventDefault()
  photoError.classList.add('d-none')

  const formData = new FormData(photoForm)
  const personId = formData.get('personId')
  const file = formData.get('photo')

  if (!file || file.size === 0) {
    photoError.textContent = 'Vui lòng chọn một tệp ảnh.'
    photoError.classList.remove('d-none')
    return
  }

  try {
    if (!await pendingTreeSave && !retrySave.hidden) {
      throw new Error('Vui lòng lưu lại thay đổi của thành viên trước khi đổi ảnh.')
    }
    const res = await fetch(`/api/persons/${personId}/photo`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': file.type },
      body: file,
    })
    if (!res.ok) {
      const body = await res.json().catch(() => null)
      throw new Error(body?.error || `Tải ảnh thất bại (${res.status})`)
    }
    photoForm.reset()
    Modal.getOrCreateInstance(document.getElementById('photo-modal')).hide()
    await loadTree()
  } catch (err) {
    photoError.textContent = err.message || 'Tải ảnh thất bại.'
    photoError.classList.remove('d-none')
  }
})

const inviteForm = document.getElementById('invite-form')
const inviteError = document.getElementById('invite-error')
const inviteSuccess = document.getElementById('invite-success')

inviteForm.addEventListener('submit', async (e) => {
  e.preventDefault()
  inviteError.classList.add('d-none')
  inviteSuccess.classList.add('d-none')

  const formData = new FormData(inviteForm)
  const personId = formData.get('personId')

  try {
    await apiFetch(`/api/families/${familyId}/persons/${personId}/invite`, {
      method: 'POST',
      body: JSON.stringify({
        email: formData.get('email'),
        grantRole: formData.get('grantModerator') ? 'moderator' : null,
      }),
    })
    inviteForm.reset()
    inviteSuccess.textContent = 'Đã gửi lời mời.'
    inviteSuccess.classList.remove('d-none')
  } catch (err) {
    inviteError.textContent = err instanceof ApiError ? err.message : 'Gửi lời mời thất bại.'
    inviteError.classList.remove('d-none')
  }
})

let proposalsInitialized = false
const FIELD_LABELS = {
  lastName: 'Họ và tên đệm',
  firstName: 'Tên',
  gender: 'Giới tính',
  birthDateText: 'Ngày / năm sinh',
  deathDateText: 'Ngày / năm mất',
  birthplace: 'Quê quán / nơi sinh',
  deathplace: 'Nơi mất',
  profession: 'Nghề nghiệp',
  bio: 'Tiểu sử / ghi chú',
  latitude: 'Vĩ độ mộ (GPS)',
  longitude: 'Kinh độ mộ (GPS)',
}

function setupProposalsManager() {
  const shareBtn = document.getElementById('share-suggest-btn')
  const proposalsBtn = document.getElementById('proposals-btn')
  const proposalsBadge = document.getElementById('proposals-badge')
  const proposalsModal = document.getElementById('proposals-modal')
  const proposalsList = document.getElementById('proposals-list')
  const proposalsEmpty = document.getElementById('proposals-empty')
  const proposalsError = document.getElementById('proposals-error')

  if (!shareBtn || !proposalsBtn) return
  shareBtn.hidden = false
  proposalsBtn.hidden = false

  async function refreshProposals() {
    proposalsError.classList.add('d-none')
    try {
      const { proposals = [] } = await apiFetch(`/api/families/${encodeURIComponent(familyId)}/proposals?status=pending`)
      if (proposals.length > 0) {
        proposalsBadge.textContent = String(proposals.length)
        proposalsBadge.classList.remove('d-none')
      } else {
        proposalsBadge.classList.add('d-none')
      }
      proposalsEmpty.classList.toggle('d-none', proposals.length > 0)
      proposalsList.replaceChildren()

      for (const item of proposals) {
        const card = document.createElement('div')
        card.className = 'card'
        const body = document.createElement('div')
        body.className = 'card-body'

        const header = document.createElement('div')
        header.className = 'd-flex flex-wrap align-items-center justify-content-between gap-2 mb-2'
        const genMap = serverSnapshot.length
          ? getTreeLineage(serverSnapshot, viewerId, { ...familyKinship, style: currentKinshipStyle() }).generations
          : new Map()
        const personGen = item.personId && genMap.has(item.personId) ? ` (Đời thứ ${genMap.get(item.personId)})` : ''
        const title = document.createElement('h3')
        title.className = 'card-title mb-0'
        title.textContent =
          item.kind === 'add-relative'
            ? `👨‍👩‍👧‍👦 Thêm ${item.relationLabel || 'người thân'}: ${item.newPersonName || 'Thành viên mới'} (cho ${item.personName || 'thành viên'}${personGen})`
            : item.kind === '3d-reference'
              ? `🎥 Tư liệu 3D: ${[item.spaceType, item.spaceName, item.angleLabel].filter(Boolean).join(' · ') || 'Không gian di sản'}`
              : `${item.kind === 'grave-location' ? '📍 Vị trí mộ' : '✏️ Thông tin'}: ${item.personName || 'Thành viên'}${personGen}`
        const meta = document.createElement('span')
        meta.className = 'small text-secondary'
        meta.textContent = [item.senderName ? `Người gửi: ${item.senderName}` : null, new Date(item.createdAt).toLocaleString('vi-VN')]
          .filter(Boolean)
          .join(' · ')
        header.append(title, meta)
        body.append(header)

        const changes = item.changes || {}
        const current = item.current || {}
        const changeKeys = Object.keys(changes).filter((k) => k !== 'accuracy')
        if (changeKeys.length) {
          const ul = document.createElement('ul')
          ul.className = 'mb-2 ps-3'
          for (const key of changeKeys) {
            const li = document.createElement('li')
            const labelEl = document.createElement('strong')
            labelEl.textContent = `${FIELD_LABELS[key] || key}: `
            const rawNew = String(changes[key] ?? '')
            const displayNew = key === 'gender' ? (rawNew === 'M' ? 'Nam' : rawNew === 'F' ? 'Nữ' : rawNew) : rawNew
            if (item.kind === 'add-relative') {
              const newEl = document.createElement('strong')
              newEl.textContent = displayNew
              li.append(labelEl, newEl)
            } else {
              const oldVal = current[key] !== undefined && current[key] !== null && current[key] !== '' ? String(current[key]) : 'Chưa có'
              const oldEl = document.createElement('span')
              oldEl.className = 'text-secondary'
              oldEl.textContent = oldVal
              const arrowEl = document.createTextNode(' → ')
              const newEl = document.createElement('strong')
              newEl.textContent = displayNew
              li.append(labelEl, oldEl, arrowEl, newEl)
            }
            ul.append(li)
          }
          body.append(ul)
        }

        if (item.note) {
          const noteEl = document.createElement('p')
          noteEl.className = 'mb-3 text-secondary'
          noteEl.textContent = `Ghi chú: “${item.note}”`
          body.append(noteEl)
        }

        let avatarCheckbox = null
        if (item.media?.type) {
          const mediaUrl = `/api/families/${encodeURIComponent(familyId)}/proposals?attachment=${encodeURIComponent(item.id)}`
          const mediaBox = document.createElement('div')
          mediaBox.className = 'mb-3 p-3 rounded border'
          mediaBox.style.background = 'var(--mh-surface-warm)'

          if (item.media.type.startsWith('image/')) {
            const img = document.createElement('img')
            img.src = mediaUrl
            img.alt = 'Ảnh người thân gửi'
            img.className = 'img-fluid rounded mb-2'
            img.style.maxHeight = '260px'
            mediaBox.append(img)

            if (item.personId) {
              const checkWrap = document.createElement('label')
              checkWrap.className = 'form-check mt-2 mb-2'
              avatarCheckbox = document.createElement('input')
              avatarCheckbox.type = 'checkbox'
              avatarCheckbox.className = 'form-check-input'
              const checkText = document.createElement('span')
              checkText.className = 'form-check-label fw-semibold'
              checkText.textContent = 'Đặt ảnh này làm ảnh đại diện trên cây gia phả khi xác nhận'
              checkWrap.append(avatarCheckbox, checkText)
              mediaBox.append(checkWrap)
            }
          } else if (item.media.type.startsWith('video/')) {
            const video = document.createElement('video')
            video.src = mediaUrl
            video.controls = true
            video.className = 'w-100 rounded mb-2'
            video.style.maxHeight = '280px'
            mediaBox.append(video)
          } else if (item.media.type.startsWith('audio/')) {
            const audio = document.createElement('audio')
            audio.src = mediaUrl
            audio.controls = true
            audio.className = 'w-100 mb-2'
            mediaBox.append(audio)
          }

          const dlLink = document.createElement('a')
          dlLink.href = `${mediaUrl}&download=1`
          dlLink.className = 'btn btn-outline-secondary btn-sm'
          dlLink.textContent = '⬇️ Tải tệp về máy'
          mediaBox.append(dlLink)
          body.append(mediaBox)
        }

        const actions = document.createElement('div')
        actions.className = 'd-flex flex-wrap gap-2'
        const approveBtn = document.createElement('button')
        approveBtn.type = 'button'
        approveBtn.className = 'btn btn-primary btn-sm'
        approveBtn.textContent = item.kind === 'add-relative' ? '✓ Xác nhận & Thêm vào cây' : '✓ Xác nhận cập nhật'
        const rejectBtn = document.createElement('button')
        rejectBtn.type = 'button'
        rejectBtn.className = 'btn btn-outline-danger btn-sm'
        rejectBtn.textContent = '✕ Từ chối'

        approveBtn.addEventListener('click', async () => {
          approveBtn.disabled = true
          rejectBtn.disabled = true
          try {
            await apiFetch(`/api/families/${encodeURIComponent(familyId)}/proposals`, {
              method: 'POST',
              body: JSON.stringify({
                action: 'approve',
                id: item.id,
                useAsAvatar: Boolean(avatarCheckbox?.checked),
              }),
            })
            await refreshProposals()
            await loadTree()
          } catch (err) {
            proposalsError.textContent = err instanceof ApiError ? err.message : 'Không thể xác nhận đề xuất.'
            proposalsError.classList.remove('d-none')
            approveBtn.disabled = false
            rejectBtn.disabled = false
          }
        })

        rejectBtn.addEventListener('click', async () => {
          approveBtn.disabled = true
          rejectBtn.disabled = true
          try {
            await apiFetch(`/api/families/${encodeURIComponent(familyId)}/proposals`, {
              method: 'POST',
              body: JSON.stringify({ action: 'reject', id: item.id }),
            })
            await refreshProposals()
          } catch (err) {
            proposalsError.textContent = err instanceof ApiError ? err.message : 'Không thể từ chối đề xuất.'
            proposalsError.classList.remove('d-none')
            approveBtn.disabled = false
            rejectBtn.disabled = false
          }
        })

        actions.append(approveBtn, rejectBtn)
        body.append(actions)
        card.append(body)
        proposalsList.append(card)
      }
    } catch {
      // ignore initial count error if R2 unavailable
    }
  }

  if (!proposalsInitialized) {
    proposalsInitialized = true
    proposalsModal?.addEventListener('show.bs.modal', refreshProposals)
    shareBtn.addEventListener('click', async () => {
      shareBtn.disabled = true
      try {
        const { token } = await apiFetch(`/api/families/${encodeURIComponent(familyId)}/proposals`, {
          method: 'POST',
          body: JSON.stringify({ action: 'create-share' }),
        })
        const url = new URL('/suggest.html', location.origin)
        url.searchParams.set('family', familyId)
        url.searchParams.set('t', token)
        if (navigator.share) {
          try {
            await navigator.share({
              title: `Đề xuất cập nhật gia phả — ${familyNameEl.textContent}`,
              text: 'Mở đường dẫn này để gửi bổ sung thông tin thành viên hoặc vị trí mộ (không cần đăng nhập):',
              url: url.href,
            })
            setStatus('Đã mở chia sẻ đường dẫn cập nhật.', 'text-success')
            return
          } catch (err) {
            if (err?.name === 'AbortError') return
          }
        }
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(url.href)
          setStatus('Đã sao chép link gửi người thân! Dán vào Zalo để cô chú gửi cập nhật (quản trị viên sẽ duyệt).', 'text-success')
        } else {
          window.prompt('Sao chép đường dẫn này để gửi qua Zalo:', url.href)
        }
      } catch (err) {
        setStatus(err instanceof ApiError ? err.message : 'Không tạo được link chia sẻ.', 'text-danger')
      } finally {
        shareBtn.disabled = false
      }
    })
  }

  refreshProposals()
}

function renderAnniversaries(people) {
  const btn = document.getElementById('anniversary-btn')
  const banner = document.getElementById('anniversary-banner')
  const bannerText = document.getElementById('anniversary-banner-text')
  const listEl = document.getElementById('anniversary-list')
  const emptyEl = document.getElementById('anniversary-empty')
  if (!btn || !listEl) return

  const items = getUpcomingAnniversaries(people)
  btn.hidden = false
  emptyEl.classList.toggle('d-none', items.length > 0)

  const exportAllBtn = document.getElementById('anniversary-export-all')
  if (exportAllBtn) {
    exportAllBtn.classList.toggle('d-none', items.length === 0)
    exportAllBtn.onclick = () => downloadAllAnniversariesIcs(items, familyNameEl.textContent)
  }

  setupBulkAnniversaryEditor(people)

  const soon = items.filter((item) => item.diffDays <= 30)
  if (soon.length > 0) {
    const first = soon[0]
    const firstDateLabel = first.isLunarHint
      ? `${formatShortDate(first.day, first.month)} ÂL · DL ${formatSolarFull(first.nextDate)}`
      : formatShortDate(first.day, first.month)
    bannerText.textContent = `📅 Sắp tới ngày giỗ: ${first.name} (${firstDateLabel}) — ${formatDaysUntil(first.diffDays)}${soon.length > 1 ? ` (và ${soon.length - 1} ngày giỗ khác trong 30 ngày tới)` : ''}.`
    banner.classList.remove('d-none')
  } else {
    banner.classList.add('d-none')
  }

  const notifyBtn = document.getElementById('anniversary-notify-btn')
  const notifyStatus = document.getElementById('anniversary-notify-status')
  if (notifyBtn && notifyStatus) {
    const syncNotifyUi = () => {
      if (!('Notification' in window)) {
        notifyStatus.textContent = 'Trình duyệt này chưa hỗ trợ thông báo trực tiếp — hãy dùng nút “Lưu lịch điện thoại”.'
        notifyBtn.hidden = true
      } else if (Notification.permission === 'granted') {
        notifyStatus.textContent = '✓ Đã bật thông báo nhắc ngày giỗ trên thiết bị này.'
        notifyBtn.textContent = '🔔 Đã bật thông báo'
        notifyBtn.disabled = true
      } else if (Notification.permission === 'denied') {
        notifyStatus.textContent = 'Bạn đã chặn thông báo trong cài đặt trình duyệt.'
        notifyBtn.disabled = true
      }
    }
    syncNotifyUi()
    if (!notifyBtn.dataset.bound) {
      notifyBtn.dataset.bound = '1'
      notifyBtn.addEventListener('click', async () => {
        const { permission } = await requestAnniversaryNotifications()
        syncNotifyUi()
        if (permission === 'granted') {
          const first = items[0]
          const msg = first
            ? `Ngày giỗ gần nhất: ${first.name} (${formatShortDate(first.day, first.month)} · ${formatDaysUntil(first.diffDays)}).`
            : 'Bạn sẽ nhận được thông báo khi sắp tới ngày giỗ trong gia phả.'
          showBrowserNotification(`Đã bật nhắc giỗ — ${familyNameEl.textContent}`, msg, location.href)
        }
      })
    }
  }

  // If notifications are already granted and an anniversary is within 3 days, remind once per day
  if ('Notification' in window && Notification.permission === 'granted' && items.length > 0 && items[0].diffDays <= 3) {
    const nowLocal = new Date()
    const localDay = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`
    const todayKey = `mh-anniv-notified:${familyId}:${localDay}`
    if (!localStorage.getItem(todayKey)) {
      localStorage.setItem(todayKey, '1')
      const first = items[0]
      showBrowserNotification(
        `📅 Nhắc ngày giỗ — ${familyNameEl.textContent}`,
        `${first.name} (${formatShortDate(first.day, first.month)}) — ${formatDaysUntil(first.diffDays)}.`,
        location.href
      )
    }
  }

  const genMap = people.length
    ? getTreeLineage(people, viewerId, { ...familyKinship, style: currentKinshipStyle() }).generations
    : new Map()

  listEl.replaceChildren()
  for (const item of items) {
    const card = document.createElement('div')
    card.className = 'card'
    const body = document.createElement('div')
    body.className = 'card-body d-flex flex-wrap align-items-center justify-content-between gap-3'

    const info = document.createElement('div')
    const title = document.createElement('div')
    title.className = 'fw-bold fs-4'
    const gen = genMap.has(item.id) ? ` · Đời thứ ${genMap.get(item.id)}` : ''
    title.textContent = `${item.name}${gen}`

    const meta = document.createElement('div')
    meta.className = 'text-secondary'
    meta.textContent = item.isLunarHint
      ? `Ngày giỗ: ${formatShortDate(item.day, item.month)} Âm lịch (Dương lịch: ${formatSolarFull(item.nextDate)}) · ${formatDaysUntil(item.diffDays)}`
      : `Ngày giỗ: ${formatShortDate(item.day, item.month)} Dương lịch · ${formatDaysUntil(item.diffDays)}`
    info.append(title, meta)

    const actions = document.createElement('div')
    actions.className = 'd-flex flex-wrap gap-2'

    const shareBtn = document.createElement('button')
    shareBtn.type = 'button'
    shareBtn.className = 'btn btn-outline-primary btn-sm'
    shareBtn.textContent = '📤 Gửi nhắc Zalo'
    shareBtn.addEventListener('click', async () => {
      const dateStr = item.isLunarHint
        ? `${formatShortDate(item.day, item.month)} Âm lịch (nhằm ngày ${formatSolarFull(item.nextDate)} Dương lịch)`
        : `${formatShortDate(item.day, item.month)} Dương lịch`
      const msg = `📅 Nhắc ngày giỗ (${familyNameEl.textContent}):\n${item.name}${gen}\nNgày: ${dateStr} (${formatDaysUntil(item.diffDays)}).`
      if (navigator.share) {
        try {
          await navigator.share({ title: `Nhắc ngày giỗ ${item.name}`, text: msg })
          return
        } catch (err) {
          if (err?.name === 'AbortError') return
        }
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(msg)
        shareBtn.textContent = '✓ Đã sao chép!'
        setTimeout(() => { shareBtn.textContent = '📤 Gửi nhắc Zalo' }, 2200)
      }
    })

    const icsBtn = document.createElement('button')
    icsBtn.type = 'button'
    icsBtn.className = 'btn btn-outline-secondary btn-sm'
    icsBtn.textContent = '📲 Lưu lịch điện thoại'
    icsBtn.addEventListener('click', () => downloadAnniversaryIcs(item, familyNameEl.textContent))

    actions.append(shareBtn, icsBtn)
    body.append(info, actions)
    card.append(body)
    listEl.append(card)
  }
}

let bulkAnnivBound = false
let bulkAnnivPeople = []
const bulkAnnivEdits = new Map()

function setupBulkAnniversaryEditor(people) {
  bulkAnnivPeople = people
  const tabView = document.getElementById('anniv-tab-view')
  const tabBulk = document.getElementById('anniv-tab-bulk')
  const viewPane = document.getElementById('anniv-view-pane')
  const bulkPane = document.getElementById('anniv-bulk-pane')
  const filterEl = document.getElementById('anniv-bulk-filter')
  const scopeEl = document.getElementById('anniv-bulk-scope')
  const rowsEl = document.getElementById('anniv-bulk-rows')
  const dirtyCountEl = document.getElementById('anniv-bulk-dirty-count')
  const saveBtn = document.getElementById('anniv-bulk-save')
  const errEl = document.getElementById('anniv-bulk-error')
  const okEl = document.getElementById('anniv-bulk-success')

  if (!tabBulk || !rowsEl) return
  tabBulk.hidden = !canManageContributions

  function syncDirtyState() {
    const count = bulkAnnivEdits.size
    dirtyCountEl.textContent = count > 0 ? `Đang sửa ${count} thành viên.` : 'Chưa có thay đổi nào.'
    saveBtn.disabled = count === 0
    saveBtn.textContent = count > 0 ? `✓ Lưu tất cả thay đổi (${count})` : '✓ Lưu tất cả thay đổi'
  }

  function renderBulkRows() {
    const q = searchKey(filterEl.value.trim())
    const terms = q ? q.split(/\s+/) : []
    const scope = scopeEl.value
    const genMap = bulkAnnivPeople.length
      ? getTreeLineage(bulkAnnivPeople, viewerId, { ...familyKinship, style: currentKinshipStyle() }).generations
      : new Map()

    const sorted = [...bulkAnnivPeople].sort((a, b) => {
      const ga = genMap.get(a.id) ?? 99
      const gb = genMap.get(b.id) ?? 99
      if (ga !== gb) return ga - gb
      return personName(a).localeCompare(personName(b), 'vi')
    })

    rowsEl.replaceChildren()
    for (const p of sorted) {
      const name = personName(p)
      const original = String(p.data?.death || '').trim()
      const currentVal = bulkAnnivEdits.has(p.id) ? bulkAnnivEdits.get(p.id) : original

      if (scope === 'missing' && currentVal) continue
      if (scope === 'has' && !currentVal) continue
      if (terms.length && !terms.every((t) => searchKey(name).includes(t))) continue

      const row = document.createElement('div')
      row.className = 'd-flex flex-wrap align-items-center justify-content-between gap-2 p-2 rounded border'
      row.style.background = 'var(--mh-surface-warm)'

      const labelWrap = document.createElement('div')
      labelWrap.style.minWidth = '180px'
      labelWrap.style.flex = '1 1 200px'
      const nameEl = document.createElement('div')
      nameEl.className = 'fw-bold'
      nameEl.textContent = name
      const subEl = document.createElement('div')
      subEl.className = 'small text-secondary'
      const gen = genMap.has(p.id) ? `Đời thứ ${genMap.get(p.id)}` : ''
      const birth = p.data?.birthday ? `Sinh ${displayDate(p.data.birthday)}` : ''
      subEl.textContent = [gen, birth].filter(Boolean).join(' · ')
      labelWrap.append(nameEl, subEl)

      const inputWrap = document.createElement('div')
      inputWrap.className = 'd-flex align-items-center gap-2'
      inputWrap.style.flex = '1 1 260px'
      inputWrap.style.maxWidth = '340px'

      const input = document.createElement('input')
      input.type = 'text'
      input.className = 'form-control'
      input.maxLength = 100
      input.placeholder = 'VD: 12/03 ÂL hoặc 15/08/1995'
      input.value = currentVal
      input.setAttribute('aria-label', `Ngày giỗ của ${name}`)

      const lunarToggle = document.createElement('button')
      lunarToggle.type = 'button'
      lunarToggle.className = 'btn btn-sm flex-shrink-0'
      lunarToggle.title = 'Chuyển đổi giữa Âm lịch và Dương lịch'

      const syncLunarToggle = () => {
        const lunar = isLunarText(input.value)
        lunarToggle.className = `btn btn-sm flex-shrink-0 ${lunar ? 'btn-primary' : 'btn-outline-secondary'}`
        lunarToggle.textContent = lunar ? '🌙 Âm lịch' : '☀️ Dương'
        lunarToggle.setAttribute('aria-pressed', String(lunar))
      }

      const commitValue = () => {
        const next = input.value.trim()
        if (next === original) bulkAnnivEdits.delete(p.id)
        else bulkAnnivEdits.set(p.id, next)
        syncLunarToggle()
        syncDirtyState()
      }

      lunarToggle.addEventListener('click', () => {
        const makeLunar = !isLunarText(input.value)
        if (input.value.trim()) {
          input.value = toggleLunarSuffix(input.value, makeLunar)
          commitValue()
        } else {
          lunarToggle.className = `btn btn-sm flex-shrink-0 ${makeLunar ? 'btn-primary' : 'btn-outline-secondary'}`
          lunarToggle.textContent = makeLunar ? '🌙 Âm lịch' : '☀️ Dương'
          input.placeholder = makeLunar ? 'VD: 12/03 ÂL' : 'VD: 15/08/1995'
          input.focus()
        }
      })

      input.addEventListener('input', commitValue)
      syncLunarToggle()

      inputWrap.append(input, lunarToggle)
      row.append(labelWrap, inputWrap)
      rowsEl.append(row)
    }

    if (!rowsEl.childElementCount) {
      const empty = document.createElement('div')
      empty.className = 'text-center text-secondary py-3'
      empty.textContent = 'Không có thành viên nào phù hợp bộ lọc.'
      rowsEl.append(empty)
    }
    syncDirtyState()
  }

  function setMode(mode) {
    const isBulk = mode === 'bulk'
    viewPane.classList.toggle('d-none', isBulk)
    bulkPane.classList.toggle('d-none', !isBulk)
    tabView.className = isBulk ? 'btn btn-outline-secondary btn-sm' : 'btn btn-primary btn-sm'
    tabBulk.className = isBulk ? 'btn btn-primary btn-sm' : 'btn btn-outline-secondary btn-sm'
    tabView.setAttribute('aria-pressed', String(!isBulk))
    tabBulk.setAttribute('aria-pressed', String(isBulk))
    if (isBulk) renderBulkRows()
  }

  if (!bulkAnnivBound) {
    bulkAnnivBound = true
    tabView.addEventListener('click', () => setMode('view'))
    tabBulk.addEventListener('click', () => setMode('bulk'))
    filterEl.addEventListener('input', renderBulkRows)
    scopeEl.addEventListener('change', renderBulkRows)

    bulkPane.addEventListener('submit', async (e) => {
      e.preventDefault()
      if (!bulkAnnivEdits.size) return
      errEl.classList.add('d-none')
      okEl.classList.add('d-none')
      saveBtn.disabled = true
      saveBtn.textContent = 'Đang lưu…'

      const items = [...bulkAnnivEdits.entries()].map(([personId, deathDateText]) => ({ personId, deathDateText }))
      try {
        const { updatedCount } = await apiFetch(`/api/families/${encodeURIComponent(familyId)}/proposals`, {
          method: 'POST',
          body: JSON.stringify({ action: 'bulk-anniversaries', items }),
        })
        bulkAnnivEdits.clear()
        okEl.textContent = `✓ Đã cập nhật ngày giỗ cho ${updatedCount} thành viên!`
        okEl.classList.remove('d-none')
        await loadTree()
        renderBulkRows()
      } catch (err) {
        errEl.textContent = err instanceof ApiError ? err.message : 'Chưa lưu được danh sách ngày giỗ.'
        errEl.classList.remove('d-none')
      } finally {
        syncDirtyState()
      }
    })
  } else if (!bulkPane.classList.contains('d-none')) {
    renderBulkRows()
  }
}

init()

import { apiFetch } from './api.js'

export function setupGraveMembers(content, { site, familyId = null, isShare = false, demoClan = '', slotLabel = 'Mộ số' }) {
  const params = new URLSearchParams({ site })
  if (familyId) params.set('family', familyId)
  if (isShare) params.set('share', '1')
  if (demoClan) params.set('demoClan', demoClan)
  const endpoint = '/api/heritage/grave-members?' + params

  const dialog = content.querySelector('#grave-member-dialog')
  const title = dialog.querySelector('h2')
  const form = dialog.querySelector('form')
  const input = form.querySelector('input')
  const status = dialog.querySelector('#grave-member-status')
  const results = dialog.querySelector('#grave-member-results')
  const selection = dialog.querySelector('#grave-member-selection')
  const save = dialog.querySelector('#grave-member-save')
  const remove = dialog.querySelector('#grave-member-remove')
  const close = dialog.querySelector('#grave-member-close')

  const links = {}
  const listeners = []
  const rosterListeners = []
  let familyMembers = []
  let canEdit = !isShare
  let activeGrave
  let selected
  let request
  let saving = false

  function emitChange(grave) {
    for (const cb of listeners) cb(grave)
  }

  function emitRoster() {
    for (const cb of rosterListeners) cb({ links, familyMembers, canEdit })
  }

  const loaded = apiFetch(endpoint)
    .then((data) => {
      Object.assign(links, data.links || {})
      familyMembers = data.familyMembers || []
      canEdit = Boolean(data.canEdit)
      api.canEdit = canEdit
      Object.keys(links).forEach((grave) => emitChange(Number(grave)))
      emitRoster()
      return true
    })
    .catch(() => {
      emitRoster()
      return false
    })

  function describe(person) {
    const birth = person.birthDateText || (person.birthDate ? person.birthDate.slice(0, 4) : '')
    const death = person.deathDateText || (person.deathDate ? person.deathDate.slice(0, 4) : '')
    const years = birth && death ? `${birth}–${death}` : birth || death
    return [person.name, years, person.familyName].filter(Boolean).join(' · ')
  }

  function select(person) {
    selected = person
    selection.hidden = !person
    save.hidden = !person
    selection.textContent = person ? describe(person) : ''
  }

  function renderPeopleList(people) {
    results.replaceChildren()
    for (const person of people) {
      const row = document.createElement('li')
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = describe(person)
      button.addEventListener('click', () => {
        select(person)
        save.focus()
      })
      row.append(button)
      results.append(row)
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    request?.abort()
    const controller = new AbortController()
    request = controller
    const query = new URLSearchParams({ site, q: input.value.trim() })
    if (familyId) query.set('family', familyId)
    results.replaceChildren()
    select(null)
    status.textContent = 'Đang tìm…'
    try {
      const { people } = await apiFetch('/api/heritage/grave-members?' + query, { signal: controller.signal })
      if (controller.signal.aborted) return
      status.textContent = people.length
        ? 'Chọn một người trong danh sách.'
        : 'Không tìm thấy. Hãy thử nhập một phần tên.'
      renderPeopleList(people)
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.message
    }
  })

  async function update(personId) {
    saving = true
    request?.abort()
    const controls = [...dialog.querySelectorAll('button, input')]
    controls.forEach((control) => {
      control.disabled = true
    })
    status.textContent = 'Đang lưu…'
    try {
      const { person } = await apiFetch(endpoint, {
        method: 'PUT',
        body: JSON.stringify({ grave: activeGrave, personId }),
      })
      if (person) links[activeGrave] = person
      else delete links[activeGrave]
      dialog.close()
      emitChange(activeGrave)
      emitRoster()
      content.querySelector('#heritage-grave')?.focus()
    } catch (error) {
      status.textContent = error.message
    } finally {
      controls.forEach((control) => {
        control.disabled = false
      })
      saving = false
    }
  }

  save.addEventListener('click', () => update(selected.id))
  remove.addEventListener('click', () => update(null))
  close.addEventListener('click', () => dialog.close())
  dialog.addEventListener('cancel', (event) => {
    if (saving) event.preventDefault()
  })
  dialog.addEventListener('close', () => request?.abort())

  const api = {
    links,
    canEdit,
    loaded,
    getRoster() {
      return { links, familyMembers, canEdit }
    },
    onChange(callback) {
      listeners.push(callback)
    },
    onRoster(callback) {
      rosterListeners.push(callback)
    },
    async open(grave) {
      activeGrave = grave
      title.textContent = `Gắn thành viên vào ${slotLabel.toLowerCase()} ${String(grave).padStart(2, '0')}`
      form.reset()
      results.replaceChildren()
      select(null)
      remove.hidden = true
      status.textContent = ''
      dialog.showModal()
      const available = await loaded
      if (!dialog.open || activeGrave !== grave || (request && !request.signal.aborted)) return
      const existing = links[grave]
      remove.hidden = !existing
      if (existing) {
        status.textContent = `Đang gắn: ${describe(existing)}`
      } else if (!available) {
        status.textContent = 'Chưa tải được liên kết đã lưu.'
      } else if (familyMembers.length) {
        status.textContent = 'Chọn nhanh thành viên trong gia phả bên dưới hoặc gõ tên để tìm:'
      }
      if (familyMembers.length) {
        renderPeopleList(familyMembers.slice(0, 30))
      }
    },
  }

  return api
}

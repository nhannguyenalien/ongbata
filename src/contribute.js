import './contribute.css'
import { maxMediaBytes } from '../lib/contributions.js'

const $ = (id) => document.getElementById(id)
const query = new URLSearchParams(location.search)
const person = query.get('person')
const scope = query.get('manage') === 'clan-plot' ? 'clan-plot' : query.get('family')
const manages = query.has('manage')
const params = manages ? new URLSearchParams({ inbox: scope ?? '' }) : new URLSearchParams(query)
const endpoint = '/api/contributions?' + params
const status = $('status')
const report = (message) => { status.textContent = message }

async function request(url, options) {
  const response = await fetch(url, options)
  const body = await response.json().catch(() => null)
  if (!response.ok || !body) throw new Error(body?.error || 'Không kết nối được. Hãy thử lại.')
  return body
}

function manageAction(body) {
  return request(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}

async function useButton(button, run) {
  button.disabled = true
  try {
    await run()
  } catch (error) {
    report(error.message)
    status.scrollIntoView({ block: 'nearest' })
  } finally {
    button.disabled = false
  }
}

function setBack(href) {
  $('back').href = href
  $('back').hidden = false
}

function setupForm() {
  const form = $('send')
  const media = $('media')
  const record = $('record')
  const playback = $('playback')
  let recording
  let recorded
  let timer

  function clearRecording() {
    recorded = null
    if (playback.src) URL.revokeObjectURL(playback.src)
    playback.removeAttribute('src')
    playback.hidden = true
    $('discard').hidden = true
  }

  $('discard').onclick = clearRecording
  media.onchange = () => { if (media.files.length) clearRecording() }
  record.hidden = !(navigator.mediaDevices?.getUserMedia && window.MediaRecorder)
  record.onclick = () => useButton(record, async () => {
    if (recording?.state === 'recording') {
      recording.stop()
      return
    }
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      recording = new MediaRecorder(stream)
      const parts = []
      recording.ondataavailable = (event) => parts.push(event.data)
      recording.onstop = () => {
        clearTimeout(timer)
        stream.getTracks().forEach((track) => track.stop())
        record.textContent = 'Bắt đầu ghi âm'
        media.disabled = false
        form.querySelector('[type=submit]').disabled = false
        const type = recording.mimeType.split(';')[0]
        const blob = new Blob(parts, { type })
        if (!blob.size || blob.size > maxMediaBytes) {
          report('Không lưu được đoạn ghi âm. Hãy thử một đoạn ngắn hơn.')
          return
        }
        clearRecording()
        media.value = ''
        recorded = blob
        playback.src = URL.createObjectURL(blob)
        playback.hidden = false
        $('discard').hidden = false
        report('Đã ghi âm. Ông bà có thể nghe lại rồi bấm gửi.')
      }
      recording.start()
      timer = setTimeout(() => { if (recording.state === 'recording') recording.stop() }, 120_000)
      record.textContent = 'Dừng ghi âm'
      media.disabled = true
      form.querySelector('[type=submit]').disabled = true
      report('Đang ghi âm, tối đa 2 phút.')
    } catch {
      stream?.getTracks().forEach((track) => track.stop())
      throw new Error('Không mở được micrô. Ông bà có thể chọn tệp ghi âm đã lưu trên điện thoại.')
    }
  })

  form.onsubmit = (event) => {
    event.preventDefault()
    useButton(event.submitter, async () => {
      const body = new FormData(form)
      const file = recorded || media.files[0]
      if (file?.size > maxMediaBytes) throw new Error('Tệp quá lớn. Hãy chọn tệp tối đa 20 MB.')
      if (!file && !body.get('message').trim()) throw new Error('Hãy viết lời nhắn, ghi âm hoặc chọn một tệp.')
      if (recorded) body.set('media', recorded, 'ghi-am')
      record.disabled = true
      report('Đang gửi tư liệu…')
      try {
        await request(endpoint, { method: 'POST', body })
        form.reset()
        clearRecording()
        form.hidden = true
        const again = document.createElement('button')
        again.textContent = 'Gửi thêm tư liệu'
        again.onclick = () => { again.remove(); form.hidden = false; report(''); $('sender').focus() }
        form.after(again)
        report('Đã gửi. Cảm ơn ông bà đã góp tư liệu cho gia đình!')
        status.scrollIntoView({ block: 'nearest' })
      } finally {
        record.disabled = false
      }
    })
  }
}

const states = { pending: 'Chờ xem', kept: 'Đã lưu', dismissed: 'Đã bỏ qua' }

function setupProposalForm() {
  const form = $('propose-member')
  form.hidden = false
  form.onsubmit = (event) => {
    event.preventDefault()
    useButton(event.submitter, async () => {
      report('Đang gửi đề xuất…')
      await request(endpoint, { method: 'POST', body: new FormData(form) })
      form.hidden = true
      report('Đã gửi đề xuất. Người phụ trách sẽ xem và duyệt gắn vào mộ.')
      status.scrollIntoView({ block: 'nearest' })
    })
  }
}

function showProposal(card, entry) {
  const details = document.createElement('p')
  details.textContent = 'Đề xuất gắn ' + entry.proposedName + (entry.proposedFamily ? ' · ' + entry.proposedFamily : '')
  card.append(details)
  const state = document.createElement('p')
  state.textContent = entry.status === 'kept' ? 'Đã duyệt và gắn ' + entry.approvedName : states[entry.status]
  card.append(state)
  if (entry.status !== 'pending') return

  const form = document.createElement('form')
  form.innerHTML = `<label>Tìm hồ sơ trong gia phả <input type="search" minlength="2" maxlength="100" required></label>
    <button type="submit">Tìm thành viên</button>
    <p data-result role="status"></p>
    <label hidden>Chọn đúng người <select></select></label>
    <button type="button" data-approve disabled>Duyệt và gắn</button>
    <button type="button" data-dismiss>Bỏ qua</button>`
  const search = form.querySelector('input')
  const select = form.querySelector('select')
  const result = form.querySelector('[data-result]')
  const approve = form.querySelector('[data-approve]')
  const dismiss = form.querySelector('[data-dismiss]')
  search.value = entry.proposedName
  form.oninput = (event) => {
    if (event.target === search) {
      select.replaceChildren()
      select.parentElement.hidden = true
      result.textContent = ''
    }
    approve.disabled = !select.value
  }
  form.onsubmit = (event) => {
    event.preventDefault()
    useButton(event.submitter, async () => {
      const name = search.value.trim()
      if (name.length < 2) throw new Error('Hãy nhập ít nhất 2 ký tự để tìm.')
      approve.disabled = true
      select.parentElement.hidden = true
      result.textContent = 'Đang tìm…'
      const params = new URLSearchParams({ site: 'clan-plot', q: name })
      try {
        const { people } = await request('/api/heritage/grave-members?' + params)
        if (search.value.trim() !== name) return
        select.replaceChildren(new Option('Chọn một hồ sơ', ''))
        for (const person of people) {
          select.add(new Option([person.name, person.familyName, person.birthDateText || person.birthDate].filter(Boolean).join(' · '), person.id))
        }
        select.parentElement.hidden = !people.length
        result.textContent = people.length ? '' : 'Chưa tìm thấy. Hãy thử nhập một phần tên.'
      } catch (error) {
        result.textContent = error.message
      }
    })
  }
  function finish(button, action, message) {
    if (form.dataset.saving) return
    form.dataset.saving = 'true'
    useButton(button, async () => {
      try {
        const response = await manageAction({ id: entry.id, ...action })
        state.textContent = message(response)
        form.remove()
        report(state.textContent)
      } finally {
        delete form.dataset.saving
      }
    })
  }
  approve.onclick = () => {
    if (select.value) finish(approve, { action: 'approve-grave-member', personId: select.value },
      ({ approvedName }) => 'Đã duyệt và gắn ' + approvedName)
  }
  dismiss.onclick = () => finish(dismiss, { action: 'review', status: 'dismissed' }, () => states.dismissed)
  card.append(form)
}

function showEntry(entry) {
  const card = document.createElement('article')
  const title = document.createElement('strong')
  title.textContent = entry.label
  const meta = document.createElement('p')
  meta.textContent = (entry.sender || 'Khách') + ' · ' + new Date(entry.createdAt).toLocaleString('vi-VN')
  card.append(title, meta)
  if (entry.text) {
    const message = document.createElement('p')
    message.className = 'entry-message'
    message.textContent = entry.text
    card.append(message)
  }
  if (entry.media) {
    const link = document.createElement('a')
    link.href = endpoint + '&attachment=' + encodeURIComponent(entry.id)
    link.textContent = 'Tải ' + ({ image: 'ảnh', audio: 'ghi âm', video: 'video' }[entry.media.type.split('/')[0]])
    card.append(link)
  }
  if (entry.kind === 'grave-member') {
    showProposal(card, entry)
    $('inbox').append(card)
    return
  }
  const label = document.createElement('label')
  label.textContent = 'Trạng thái'
  const select = document.createElement('select')
  for (const [value, name] of Object.entries(states)) select.add(new Option(name, value))
  select.value = entry.status
  label.append(select)
  card.append(label)
  select.onchange = () => useButton(select, async () => {
    try {
      await manageAction({ action: 'review', id: entry.id, status: select.value })
      entry.status = select.value
    } catch (error) {
      select.value = entry.status
      throw error
    }
  })
  $('inbox').append(card)
}

function setupInvites() {
  $('revoke-panel').hidden = false
  $('revoke-form').onsubmit = (event) => {
    event.preventDefault()
    useButton(event.submitter, async () => {
      const token = new URL($('revoke-link').value).searchParams.get('invite')
      await manageAction({ action: 'revoke', token })
      if (token === new URL($('link').value || location.href).searchParams.get('invite')) $('share-panel').hidden = true
      $('revoke-form').reset()
      report('Đã thu hồi liên kết.')
    })
  }
  if (!person) return
  $('invites').hidden = false
  $('create').onclick = () => useButton($('create'), async () => {
    const { token } = await manageAction({ action: 'invite', person })
    $('link').value = new URL('/contribute.html?invite=' + token, location.origin).href
    $('share-panel').hidden = false
    $('share').hidden = !navigator.share
    $('link').focus()
    $('link').select()
    report('Liên kết đã sẵn sàng.')
  })
  $('share').onclick = () => navigator.share({ title: 'Gửi tư liệu gia đình', url: $('link').value }).catch((error) => {
    if (error.name !== 'AbortError') report('Hãy dùng nút Sao chép để gửi liên kết.')
  })
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('link').value)
      report('Đã sao chép liên kết.')
    } catch {
      $('link').focus()
      $('link').select()
      report('Hãy sao chép liên kết đang được chọn.')
    }
  }
}

async function init() {
  if (!manages) {
    const { label, kind } = await request(endpoint)
    if (query.get('site') === 'clan-plot') {
      const back = new URLSearchParams({ share: 'clan-plot' })
      const grave = /^grave-(\d+)$/.exec(query.get('point') ?? '')?.[1]
      if (grave) back.set('grave', grave)
      setBack('/heritage?' + back)
    }
    if (kind === 'grave-member') {
      $('title').textContent = 'Đề xuất gắn thành viên · ' + label
      setupProposalForm()
    } else {
      $('title').textContent = 'Gửi tư liệu · ' + label
      setupForm()
      $('send').hidden = false
    }
    report('')
    return
  }
  $('title').textContent = 'Hộp thư tư liệu'
  if (!scope) throw new Error('Thiếu gia phả hoặc khu mộ cần mở.')
  setBack(scope === 'clan-plot' ? '/heritage?site=clan-plot' : '/tree.html?family=' + encodeURIComponent(scope))
  let cursor
  async function load() {
    const page = await request(cursor ? endpoint + '&cursor=' + encodeURIComponent(cursor) : endpoint)
    cursor = page.cursor
    page.entries.forEach(showEntry)
    $('more').hidden = !cursor
    if (!$('inbox').childElementCount) $('inbox').textContent = 'Chưa có tư liệu gửi đến.'
  }
  await load()
  if (scope !== 'clan-plot') setupInvites()
  $('more').onclick = () => useButton($('more'), load)
  $('manage').hidden = false
  report('')
}

init().catch((error) => report(error.message))

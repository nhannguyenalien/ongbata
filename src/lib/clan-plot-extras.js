import { plotContributionLink } from '../../lib/contributions.js'
import { apiFetch } from './api.js'

const stories = {
  gate: 'Nhìn lên hai trụ cổng để thấy cặp tượng đá. Phía dưới mỗi tượng là một vế câu đối, còn hai mảng trang trí thấp nằm ở hai bên lối vào.',
  graves: 'Từ góc nhìn chéo có thể thấy cách các phần mộ xếp thành dãy và khoảng trống giữa các dãy. Chạm vào từng bia để xem số hiệu trong mô hình.',
  screen: 'Ở cuối khu mộ, bia giữa bình phong ghi Nguyễn Hữu Tộc, Đệ Tam Phái, Đệ Nhị Chi, Hệ I. Hai bên bia là hình chim hạc.',
}

const progressKey = 'heritage:clan-plot:visited'
const feedbackPath = '/api/heritage/feedback'

function setupTour(content) {
  const tour = content.querySelector('#heritage-tour')
  const progress = tour.querySelector('#tour-progress')
  const view = tour.querySelector('#tour-view')
  const story = tour.querySelector('#tour-story')
  const buttons = [...tour.querySelectorAll('[data-stop]')]
  const visited = new Set()
  let selected

  try {
    const saved = JSON.parse(localStorage.getItem(progressKey))
    if (Array.isArray(saved)) {
      for (const stop of saved) {
        if (Object.hasOwn(stories, stop)) visited.add(stop)
      }
    }
  } catch {
    // Storage can be unavailable in embedded browsers.
  }

  function updateProgress() {
    progress.textContent = `Đã xem ${visited.size}/${buttons.length} điểm tham quan.`
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.stop === selected))
      button.classList.toggle('is-visited', visited.has(button.dataset.stop))
    }
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      selected = button.dataset.stop
      visited.add(selected)
      story.textContent = stories[selected]
      view.hidden = false
      const contribute = tour.querySelector('#tour-contribute')
      contribute.href = plotContributionLink(selected)
      contribute.hidden = false
      updateProgress()
      try {
        localStorage.setItem(progressKey, JSON.stringify([...visited]))
      } catch {
        // Keep progress for the current session.
      }
    })
  }

  view.addEventListener('click', () => {
    const target = content.querySelector(`[data-view="${selected}"]`)
    target.click()
    target.focus({ preventScroll: true })
    content.querySelector('.heritage-viewer').scrollIntoView({ block: 'start' })
  })
  updateProgress()
  tour.hidden = false
}

function setupFeedback(content, publicView) {
  const panel = content.querySelector('#heritage-feedback')
  const form = panel.querySelector('form')
  const submit = form.querySelector('[type="submit"]')
  const status = form.querySelector('#feedback-status')
  const topics = form.elements.topic.options
  panel.hidden = false

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (submit.disabled) return
    const message = form.elements.message.value.trim()
    if (message.length < 5) {
      status.textContent = 'Vui lòng nhập ít nhất 5 ký tự cho nội dung góp ý.'
      return
    }
    submit.disabled = true
    status.textContent = 'Đang gửi góp ý…'
    try {
      await apiFetch(feedbackPath, {
        method: 'POST',
        body: JSON.stringify({ topic: form.elements.topic.value, message }),
      })
      form.reset()
      status.textContent = 'Đã gửi góp ý. Cảm ơn bạn đã đóng góp!'
    } catch {
      status.textContent = 'Chưa gửi được góp ý. Nội dung vẫn còn để bạn thử lại.'
    } finally {
      submit.disabled = false
    }
  })

  if (publicView) return
  const inbox = panel.querySelector('#feedback-inbox')
  const load = inbox.querySelector('#feedback-load')
  const inboxStatus = inbox.querySelector('#inbox-status')
  const list = inbox.querySelector('#inbox-list')
  const dates = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
  let cursor
  inbox.hidden = false
  load.addEventListener('click', async () => {
    load.disabled = true
    inboxStatus.textContent = 'Đang tải góp ý…'
    try {
      const query = cursor ? `?${new URLSearchParams({ cursor })}` : ''
      const data = await apiFetch(feedbackPath + query)
      if (!cursor) list.replaceChildren()
      for (const entry of data.entries) {
        const item = document.createElement('li')
        const heading = document.createElement('strong')
        const topic = [...topics].find((option) => option.value === entry.topic)
        heading.textContent = `${topic?.textContent ?? 'Ý kiến khác'} · ${dates.format(new Date(entry.createdAt))}`
        const message = document.createElement('p')
        message.textContent = entry.message
        item.append(heading, message)
        list.append(item)
      }
      cursor = data.cursor
      load.textContent = cursor ? 'Xem thêm góp ý' : 'Tải lại góp ý'
      inboxStatus.textContent = list.children.length ? '' : 'Chưa có góp ý.'
    } catch {
      inboxStatus.textContent = 'Chưa tải được góp ý. Vui lòng thử lại.'
    } finally {
      load.disabled = false
    }
  })
}

export function setupClanPlotExtras(content, publicView) {
  setupTour(content)
  setupFeedback(content, publicView)
}

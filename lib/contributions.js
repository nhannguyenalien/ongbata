export const maxMediaBytes = 20 * 1024 * 1024

const plotPoints = new Map([
  ['overview', 'Khu mộ tộc Nguyễn Hữu'],
  ['gate', 'Cổng và câu đối'],
  ['graves', 'Các dãy mộ'],
  ['screen', 'Bình phong và bia tộc'],
])

export function contributionPoint(point) {
  if (plotPoints.has(point)) return plotPoints.get(point)
  if (/^grave-(?:[1-9]|1[0-3])$/.test(point)) return 'Mộ số ' + point.slice(6).padStart(2, '0')
  return null
}

export function plotContributionLink(point = 'overview', mode) {
  const params = new URLSearchParams({ site: 'clan-plot', point })
  if (mode) params.set('mode', mode)
  return '/contribute.html?' + params
}

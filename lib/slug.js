export function slugify(input) {
  const base = input
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || 'gia-pha'
}

export function randomSlugSuffix() {
  return crypto.randomUUID().slice(0, 8)
}

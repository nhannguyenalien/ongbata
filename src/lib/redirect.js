/** Reads `?next=` from the URL, returning it only if it's a safe same-site relative path. */
export function getSafeNext(defaultPath) {
  const next = new URL(window.location.href).searchParams.get('next')
  if (next && next.startsWith('/') && !next.startsWith('//')) return next
  return defaultPath
}

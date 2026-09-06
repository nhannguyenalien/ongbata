let scriptLoadPromise = null

function loadGoogleScript() {
  if (scriptLoadPromise) return scriptLoadPromise
  scriptLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    script.onload = resolve
    script.onerror = reject
    document.head.appendChild(script)
  })
  return scriptLoadPromise
}

/**
 * Renders the "Sign in with Google" button into `containerId`, if
 * VITE_GOOGLE_CLIENT_ID is configured. Returns whether it actually rendered,
 * so the caller can show/hide surrounding chrome (a divider, etc) accordingly.
 */
export async function renderGoogleButton(containerId, onCredential) {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID
  const container = document.getElementById(containerId)
  if (!clientId || !container) return false

  try {
    await loadGoogleScript()
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => onCredential(response.credential),
    })
    window.google.accounts.id.renderButton(container, { theme: 'outline', size: 'large', width: 300 })
    return true
  } catch {
    // Google's script failed to load (offline, blocked, etc) — leave the container empty, password login still works.
    return false
  }
}

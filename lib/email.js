const DEFAULT_FROM = 'Gia Phả <onboarding@resend.dev>'

/**
 * Sends an email via Resend. If RESEND_API_KEY isn't configured (e.g. local dev
 * without the account set up yet), logs instead of sending so the calling flow
 * (invite creation, etc) still completes rather than erroring out.
 */
export async function sendEmail(env, { to, subject, html }) {
  if (!env.RESEND_API_KEY) {
    console.log(`[email:noop] RESEND_API_KEY not set — would send "${subject}" to ${to}`)
    return { sent: false }
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: env.RESEND_FROM || DEFAULT_FROM, to, subject, html }),
  })

  if (!res.ok) {
    console.error(`[email:error] Resend request failed (${res.status}): ${await res.text()}`)
    return { sent: false }
  }

  return { sent: true }
}

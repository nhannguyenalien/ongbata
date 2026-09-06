import { getDb } from '../../lib/db.js'
import { withErrorHandling, json } from '../../lib/http.js'

export const onRequestGet = withErrorHandling(async (context) => {
  const sql = getDb(context.env)
  const rows = await sql`select id, name, price_cents, currency, max_families, max_persons_per_family from plans order by price_cents`

  return json({
    plans: rows.map((p) => ({
      id: p.id,
      name: p.name,
      priceCents: p.price_cents,
      currency: p.currency,
      maxFamilies: p.max_families,
      maxPersonsPerFamily: p.max_persons_per_family,
    })),
  })
})

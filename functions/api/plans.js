import { getDb } from '../../lib/db.js'
import { withErrorHandling, json } from '../../lib/http.js'

const PLAN_DEFAULTS = {
  free: {
    name: 'Miễn phí',
    priceCents: 0,
    originalPriceCents: null,
    currency: 'vnd',
    billingInterval: 'free',
    whopPlanId: null,
    maxFamilies: 2,
    maxPersonsPerFamily: 150,
    unlimitedPersons: false,
  },
  premium: {
    name: 'Gia Tộc (Premium)',
    priceCents: 300000,
    monthlyPriceCents: 50000,
    originalPriceCents: 600000,
    currency: 'vnd',
    billingInterval: 'year',
    whopPlanId: 'plan_K1YY1M32AdWcO',
    whopMonthlyPlanId: 'plan_kUYoxupg7qFAm',
    maxFamilies: 10,
    maxPersonsPerFamily: 999999,
    unlimitedPersons: true,
  },
}

export const onRequestGet = withErrorHandling(async (context) => {
  const sql = getDb(context)

  let rows
  try {
    rows = await sql`
      select id, name, price_cents, original_price_cents, currency, billing_interval, whop_plan_id, max_families, max_persons_per_family
      from plans
      order by price_cents
    `
  } catch {
    // Graceful fallback if migration 0008 hasn't been applied to the DB yet.
    rows = await sql`
      select id, name, price_cents, currency, max_families, max_persons_per_family
      from plans
      order by price_cents
    `
  }

  return json({
    plans: rows.map((p) => {
      const defaults = PLAN_DEFAULTS[p.id] || {}
      const isLegacyUsd = p.id === 'premium' && p.currency === 'usd' && p.price_cents === 900
      return {
        id: p.id,
        name: isLegacyUsd ? defaults.name : p.name,
        priceCents: isLegacyUsd ? defaults.priceCents : p.price_cents,
        monthlyPriceCents: defaults.monthlyPriceCents ?? null,
        originalPriceCents: p.original_price_cents ?? defaults.originalPriceCents ?? null,
        currency: isLegacyUsd ? defaults.currency : p.currency,
        billingInterval: p.billing_interval || defaults.billingInterval || (p.price_cents === 0 ? 'free' : 'year'),
        whopPlanId: p.whop_plan_id || defaults.whopPlanId || null,
        whopMonthlyPlanId: defaults.whopMonthlyPlanId || null,
        maxFamilies: Math.max(p.max_families || 0, defaults.maxFamilies || 0),
        maxPersonsPerFamily: defaults.unlimitedPersons
          ? null
          : Math.max(p.max_persons_per_family || 0, defaults.maxPersonsPerFamily || 0),
        unlimitedPersons: Boolean(defaults.unlimitedPersons || p.max_persons_per_family >= 100000),
      }
    }),
  })
})

import { z } from 'zod'
import { getDb } from '../../lib/db.js'
import { withErrorHandling, readJson, json, requireUser } from '../../lib/http.js'

const DesignRequestSchema = z.object({
  contactName: z.string().trim().min(2, 'Vui lòng nhập họ tên.').max(120),
  phone: z.string().trim().min(8, 'Vui lòng nhập số điện thoại hoặc Zalo hợp lệ.').max(40),
  clanName: z.string().trim().max(150).optional().default(''),
  packageTier: z.enum(['3-5tr', '5-8tr', '8-10tr']).default('3-5tr'),
  notes: z.string().trim().max(1500).optional().default(''),
})

export const onRequestPost = withErrorHandling(async (context) => {
  const user = requireUser(context)
  const body = DesignRequestSchema.parse(await readJson(context.request))
  const sql = getDb(context)

  await sql`
    create table if not exists design_requests (
      id uuid primary key default gen_random_uuid(),
      user_id uuid references users(id) on delete set null,
      contact_name text not null,
      phone text not null,
      clan_name text not null default '',
      package_tier text not null default '3-5tr',
      notes text not null default '',
      status text not null default 'new',
      created_at timestamptz not null default now()
    )
  `

  const rows = await sql`
    insert into design_requests (user_id, contact_name, phone, clan_name, package_tier, notes)
    values (${user.id}, ${body.contactName}, ${body.phone}, ${body.clanName}, ${body.packageTier}, ${body.notes})
    returning id, created_at
  `

  return json({ ok: true, id: rows[0].id, createdAt: rows[0].created_at }, 201)
})

-- Switch billing plans to VND / Whop and add custom 3D design requests table.

alter table plans
  add column if not exists original_price_cents int,
  add column if not exists billing_interval text not null default 'year',
  add column if not exists whop_plan_id text;

update plans
set
  name = 'Miễn phí',
  price_cents = 0,
  original_price_cents = null,
  currency = 'vnd',
  billing_interval = 'free',
  whop_plan_id = null,
  max_families = 2,
  max_persons_per_family = 150
where id = 'free';

update plans
set
  name = 'Gia Tộc (Premium)',
  price_cents = 300000,
  original_price_cents = 600000,
  currency = 'vnd',
  billing_interval = 'year',
  whop_plan_id = 'plan_K1YY1M32AdWcO',
  max_families = 10,
  max_persons_per_family = 999999
where id = 'premium';

alter table users
  add column if not exists whop_user_id text,
  add column if not exists whop_membership_id text;

create index if not exists users_whop_user_id_idx on users(whop_user_id);
create index if not exists users_whop_membership_id_idx on users(whop_membership_id);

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
);

create index if not exists design_requests_created_at_idx on design_requests(created_at desc);

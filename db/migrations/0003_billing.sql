create table plans (
  id text primary key,
  name text not null,
  price_cents int not null default 0,
  currency text not null default 'usd',
  stripe_price_id text,
  max_families int not null,
  max_persons_per_family int not null,
  created_at timestamptz not null default now()
);

insert into plans (id, name, price_cents, currency, stripe_price_id, max_families, max_persons_per_family) values
  ('free', 'Miễn phí', 0, 'usd', null, 1, 50),
  ('premium', 'Premium', 900, 'usd', null, 10, 1000);

alter table users
  add column plan_id text not null default 'free' references plans(id),
  add column stripe_customer_id text,
  add column stripe_subscription_id text,
  add column subscription_status text,
  add column current_period_end timestamptz;

create index users_stripe_customer_id_idx on users(stripe_customer_id);

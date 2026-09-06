create table invites (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  person_id uuid references persons(id) on delete cascade,
  invited_email text not null,
  grant_role text check (grant_role in ('moderator')),
  token text not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'expired', 'revoked')),
  created_by uuid not null references users(id) on delete cascade,
  accepted_by uuid references users(id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index invites_family_id_idx on invites(family_id);
create index invites_token_idx on invites(token);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type text not null,
  message text not null,
  family_id uuid references families(id) on delete cascade,
  person_id uuid references persons(id) on delete set null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index notifications_user_id_idx on notifications(user_id, is_read, created_at desc);

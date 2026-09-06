create extension if not exists pgcrypto;

create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  display_name text not null,
  token_version int not null default 0,
  created_at timestamptz not null default now()
);

create table families (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references users(id) on delete restrict,
  name text not null,
  slug text not null unique,
  visibility text not null default 'private'
    check (visibility in ('private', 'unlisted', 'public', 'password_protected')),
  view_password_hash text,
  created_at timestamptz not null default now()
);

create index families_owner_user_id_idx on families(owner_user_id);

create table family_members (
  family_id uuid not null references families(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('owner', 'moderator')),
  created_at timestamptz not null default now(),
  primary key (family_id, user_id)
);

create index family_members_user_id_idx on family_members(user_id);

create table persons (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  first_name text not null,
  last_name text not null default '',
  gender char(1) not null check (gender in ('M', 'F')),
  birth_date date,
  birth_date_text text,
  death_date date,
  death_date_text text,
  is_alive boolean not null default true,
  birthplace text,
  deathplace text,
  profession text,
  bio text,
  photo_url text,
  longitude double precision,
  latitude double precision,
  father_id uuid references persons(id) on delete set null,
  mother_id uuid references persons(id) on delete set null,
  linked_user_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index persons_family_id_idx on persons(family_id);
create index persons_father_id_idx on persons(father_id);
create index persons_mother_id_idx on persons(mother_id);
create index persons_linked_user_id_idx on persons(linked_user_id);

create table spouses (
  person_a uuid not null references persons(id) on delete cascade,
  person_b uuid not null references persons(id) on delete cascade,
  status text not null default 'current' check (status in ('current', 'ex')),
  created_at timestamptz not null default now(),
  primary key (person_a, person_b),
  check (person_a < person_b)
);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references families(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index audit_logs_family_id_idx on audit_logs(family_id, created_at desc);

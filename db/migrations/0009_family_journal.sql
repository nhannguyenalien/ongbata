create table journal_entries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references families(id) on delete cascade,
  author_user_id uuid not null references users(id) on delete cascade,
  title text not null,
  content text not null,
  entry_date date not null default current_date,
  lunar_date_text text,
  category text not null default 'memory'
    check (category in ('memory', 'memoir', 'event', 'anniversary', 'holiday', 'milestone')),
  location text,
  visibility text not null default 'family'
    check (visibility in ('private', 'family', 'public')),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index journal_entries_family_date_idx
  on journal_entries(family_id, pinned desc, entry_date desc, created_at desc);

create index journal_entries_author_date_idx
  on journal_entries(author_user_id, entry_date desc, created_at desc);

create table journal_entry_persons (
  entry_id uuid not null references journal_entries(id) on delete cascade,
  person_id uuid not null references persons(id) on delete cascade,
  primary key (entry_id, person_id)
);

create index journal_entry_persons_person_id_idx
  on journal_entry_persons(person_id);

create table journal_entry_photos (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references journal_entries(id) on delete cascade,
  storage_key text not null,
  caption text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create index journal_entry_photos_entry_id_idx
  on journal_entry_photos(entry_id, sort_order asc, created_at asc);

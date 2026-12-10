alter table families add column if not exists kinship_settings jsonb not null default '{}';

-- Reference columns back to the old MySQL app's numeric ids, for support/debugging
-- and to key a future photo-file migration off of. Not used by any app logic.
alter table users
  add column legacy_user_id int unique,
  add column legacy_password_sha1 text;

alter table families
  add column legacy_family_id int unique;

alter table persons
  add column legacy_member_id int unique;

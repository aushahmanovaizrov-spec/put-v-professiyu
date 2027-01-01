-- Вход по логину и паролю. Почта, внешние учётные записи и коды приглашений больше не хранятся.
create table accounts (
  user_id text primary key references users (id) on delete cascade,
  login text not null unique check (login = lower(login)),
  pass_hash text not null,
  must_change boolean not null default true,
  temp_until timestamptz,
  seed_hash text,
  last_login timestamptz,
  created_at timestamptz not null default now()
);
alter table accounts enable row level security;
drop table identities;
drop table invites;
alter table users drop column email;

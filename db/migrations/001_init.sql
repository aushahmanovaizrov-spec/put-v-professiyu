-- Схема рабочей базы «Путь в профессию». Требуется PostgreSQL 14 или новее.
create table orgs (
  id text primary key,
  rev integer not null check (rev > 0),
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table units (
  id text primary key,
  rev integer not null check (rev > 0),
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table school_years (
  id text primary key,
  rev integer not null check (rev > 0),
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table cohorts (
  id text primary key,
  rev integer not null check (rev > 0),
  year_id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table instruments (
  id text primary key,
  rev integer not null check (rev > 0),
  kind text not null,
  version integer not null,
  status text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table users (
  id text primary key,
  rev integer not null check (rev > 0),
  code text,
  email text,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table user_roles (
  id text primary key,
  rev integer not null check (rev > 0),
  user_id text not null,
  role text not null,
  status text not null,
  org_id text,
  unit_id text,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table invites (
  id text primary key,
  rev integer not null check (rev > 0),
  code_hash text not null,
  used_by text,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table consents (
  id text primary key,
  rev integer not null check (rev > 0),
  user_id text not null,
  status text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table teachers (
  id text primary key,
  rev integer not null check (rev > 0),
  code text not null,
  cohort_id text not null,
  org_id text not null,
  user_id text,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table mentor_pairs (
  id text primary key,
  rev integer not null check (rev > 0),
  teacher_id text not null,
  cohort_id text not null,
  org_id text not null,
  mentor_id text not null,
  date_from date not null,
  date_to date,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table responses (
  id text primary key,
  rev integer not null check (rev > 0),
  teacher_id text not null,
  cohort_id text not null,
  org_id text not null,
  instrument text not null,
  instrument_id text,
  period text not null,
  status text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table expert_ratings (
  id text primary key,
  rev integer not null check (rev > 0),
  teacher_id text not null,
  cohort_id text not null,
  org_id text not null,
  rater_id text not null,
  period text not null,
  status text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table approved_cards (
  id text primary key,
  rev integer not null check (rev > 0),
  teacher_id text not null,
  cohort_id text not null,
  org_id text not null,
  year_id text not null,
  instrument text not null,
  period text not null,
  ver integer not null,
  current boolean not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table routes (
  id text primary key,
  rev integer not null check (rev > 0),
  teacher_id text not null,
  cohort_id text not null,
  org_id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table route_versions (
  id text primary key,
  rev integer not null check (rev > 0),
  teacher_id text not null,
  cohort_id text not null,
  org_id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table tasks (
  id text primary key,
  rev integer not null check (rev > 0),
  teacher_id text not null,
  cohort_id text not null,
  org_id text not null,
  status text not null,
  due date,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table events (
  id text primary key,
  rev integer not null check (rev > 0),
  cohort_id text not null,
  org_id text,
  host_id text,
  status text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table observations (
  id text primary key,
  rev integer not null check (rev > 0),
  teacher_id text not null,
  cohort_id text not null,
  org_id text not null,
  observer_id text not null,
  status text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table self_analyses (
  id text primary key,
  rev integer not null check (rev > 0),
  teacher_id text not null,
  cohort_id text not null,
  org_id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table diary_entries (
  id text primary key,
  rev integer not null check (rev > 0),
  teacher_id text not null,
  cohort_id text not null,
  org_id text not null,
  shared_with text,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table survey_ballots (
  id text primary key,
  rev integer not null check (rev > 0),
  user_id text not null,
  cohort_id text not null,
  kind text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table survey_answers (
  id text primary key,
  rev integer not null check (rev > 0),
  cohort_id text not null,
  kind text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table initiatives (
  id text primary key,
  rev integer not null check (rev > 0),
  cohort_id text not null,
  org_id text not null,
  status text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table leadership_cards (
  id text primary key,
  rev integer not null check (rev > 0),
  teacher_id text not null,
  cohort_id text not null,
  org_id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table portfolios (
  id text primary key,
  rev integer not null check (rev > 0),
  teacher_id text not null,
  cohort_id text not null,
  org_id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table materials (
  id text primary key,
  rev integer not null check (rev > 0),
  status text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table saved_materials (
  id text primary key,
  rev integer not null check (rev > 0),
  user_id text not null,
  material_id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table assignments (
  id text primary key,
  rev integer not null check (rev > 0),
  by_id text not null,
  assignee_id text,
  status text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table notifications (
  id text primary key,
  rev integer not null check (rev > 0),
  user_id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table files (
  id text primary key,
  rev integer not null check (rev > 0),
  owner_id text not null,
  cohort_id text,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table import_batches (
  id text primary key,
  rev integer not null check (rev > 0),
  cohort_id text not null,
  status text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table imported_activity (
  id text primary key,
  rev integer not null check (rev > 0),
  teacher_id text not null,
  cohort_id text not null,
  org_id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table completions (
  id text primary key,
  rev integer not null check (rev > 0),
  teacher_id text not null,
  cohort_id text not null,
  org_id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table audit_log (
  id text primary key,
  rev integer not null check (rev > 0),
  user_id text,
  action text not null,
  at text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table cohorts add constraint cohorts_year_id_fk foreign key (year_id) references school_years (id) deferrable initially deferred;
create index cohorts_year_id_ix on cohorts (year_id);
alter table user_roles add constraint user_roles_user_id_fk foreign key (user_id) references users (id) deferrable initially deferred;
create index user_roles_user_id_ix on user_roles (user_id);
alter table user_roles add constraint user_roles_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index user_roles_org_id_ix on user_roles (org_id);
alter table user_roles add constraint user_roles_unit_id_fk foreign key (unit_id) references units (id) deferrable initially deferred;
create index user_roles_unit_id_ix on user_roles (unit_id);
alter table invites add constraint invites_used_by_fk foreign key (used_by) references users (id) deferrable initially deferred;
create index invites_used_by_ix on invites (used_by);
alter table consents add constraint consents_user_id_fk foreign key (user_id) references users (id) deferrable initially deferred;
create index consents_user_id_ix on consents (user_id);
alter table teachers add constraint teachers_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index teachers_cohort_id_ix on teachers (cohort_id);
alter table teachers add constraint teachers_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index teachers_org_id_ix on teachers (org_id);
alter table teachers add constraint teachers_user_id_fk foreign key (user_id) references users (id) deferrable initially deferred;
create index teachers_user_id_ix on teachers (user_id);
alter table mentor_pairs add constraint mentor_pairs_teacher_id_fk foreign key (teacher_id) references teachers (id) deferrable initially deferred;
create index mentor_pairs_teacher_id_ix on mentor_pairs (teacher_id);
alter table mentor_pairs add constraint mentor_pairs_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index mentor_pairs_cohort_id_ix on mentor_pairs (cohort_id);
alter table mentor_pairs add constraint mentor_pairs_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index mentor_pairs_org_id_ix on mentor_pairs (org_id);
alter table mentor_pairs add constraint mentor_pairs_mentor_id_fk foreign key (mentor_id) references users (id) deferrable initially deferred;
create index mentor_pairs_mentor_id_ix on mentor_pairs (mentor_id);
alter table responses add constraint responses_teacher_id_fk foreign key (teacher_id) references teachers (id) deferrable initially deferred;
create index responses_teacher_id_ix on responses (teacher_id);
alter table responses add constraint responses_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index responses_cohort_id_ix on responses (cohort_id);
alter table responses add constraint responses_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index responses_org_id_ix on responses (org_id);
alter table responses add constraint responses_instrument_id_fk foreign key (instrument_id) references instruments (id) deferrable initially deferred;
create index responses_instrument_id_ix on responses (instrument_id);
alter table expert_ratings add constraint expert_ratings_teacher_id_fk foreign key (teacher_id) references teachers (id) deferrable initially deferred;
create index expert_ratings_teacher_id_ix on expert_ratings (teacher_id);
alter table expert_ratings add constraint expert_ratings_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index expert_ratings_cohort_id_ix on expert_ratings (cohort_id);
alter table expert_ratings add constraint expert_ratings_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index expert_ratings_org_id_ix on expert_ratings (org_id);
alter table expert_ratings add constraint expert_ratings_rater_id_fk foreign key (rater_id) references users (id) deferrable initially deferred;
create index expert_ratings_rater_id_ix on expert_ratings (rater_id);
alter table approved_cards add constraint approved_cards_teacher_id_fk foreign key (teacher_id) references teachers (id) deferrable initially deferred;
create index approved_cards_teacher_id_ix on approved_cards (teacher_id);
alter table approved_cards add constraint approved_cards_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index approved_cards_cohort_id_ix on approved_cards (cohort_id);
alter table approved_cards add constraint approved_cards_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index approved_cards_org_id_ix on approved_cards (org_id);
alter table approved_cards add constraint approved_cards_year_id_fk foreign key (year_id) references school_years (id) deferrable initially deferred;
create index approved_cards_year_id_ix on approved_cards (year_id);
alter table routes add constraint routes_teacher_id_fk foreign key (teacher_id) references teachers (id) deferrable initially deferred;
create index routes_teacher_id_ix on routes (teacher_id);
alter table routes add constraint routes_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index routes_cohort_id_ix on routes (cohort_id);
alter table routes add constraint routes_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index routes_org_id_ix on routes (org_id);
alter table route_versions add constraint route_versions_teacher_id_fk foreign key (teacher_id) references teachers (id) deferrable initially deferred;
create index route_versions_teacher_id_ix on route_versions (teacher_id);
alter table route_versions add constraint route_versions_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index route_versions_cohort_id_ix on route_versions (cohort_id);
alter table route_versions add constraint route_versions_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index route_versions_org_id_ix on route_versions (org_id);
alter table tasks add constraint tasks_teacher_id_fk foreign key (teacher_id) references teachers (id) deferrable initially deferred;
create index tasks_teacher_id_ix on tasks (teacher_id);
alter table tasks add constraint tasks_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index tasks_cohort_id_ix on tasks (cohort_id);
alter table tasks add constraint tasks_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index tasks_org_id_ix on tasks (org_id);
alter table events add constraint events_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index events_cohort_id_ix on events (cohort_id);
alter table events add constraint events_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index events_org_id_ix on events (org_id);
alter table events add constraint events_host_id_fk foreign key (host_id) references users (id) deferrable initially deferred;
create index events_host_id_ix on events (host_id);
alter table observations add constraint observations_teacher_id_fk foreign key (teacher_id) references teachers (id) deferrable initially deferred;
create index observations_teacher_id_ix on observations (teacher_id);
alter table observations add constraint observations_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index observations_cohort_id_ix on observations (cohort_id);
alter table observations add constraint observations_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index observations_org_id_ix on observations (org_id);
alter table observations add constraint observations_observer_id_fk foreign key (observer_id) references users (id) deferrable initially deferred;
create index observations_observer_id_ix on observations (observer_id);
alter table self_analyses add constraint self_analyses_teacher_id_fk foreign key (teacher_id) references teachers (id) deferrable initially deferred;
create index self_analyses_teacher_id_ix on self_analyses (teacher_id);
alter table self_analyses add constraint self_analyses_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index self_analyses_cohort_id_ix on self_analyses (cohort_id);
alter table self_analyses add constraint self_analyses_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index self_analyses_org_id_ix on self_analyses (org_id);
alter table diary_entries add constraint diary_entries_teacher_id_fk foreign key (teacher_id) references teachers (id) deferrable initially deferred;
create index diary_entries_teacher_id_ix on diary_entries (teacher_id);
alter table diary_entries add constraint diary_entries_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index diary_entries_cohort_id_ix on diary_entries (cohort_id);
alter table diary_entries add constraint diary_entries_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index diary_entries_org_id_ix on diary_entries (org_id);
alter table diary_entries add constraint diary_entries_shared_with_fk foreign key (shared_with) references users (id) deferrable initially deferred;
create index diary_entries_shared_with_ix on diary_entries (shared_with);
alter table survey_ballots add constraint survey_ballots_user_id_fk foreign key (user_id) references users (id) deferrable initially deferred;
create index survey_ballots_user_id_ix on survey_ballots (user_id);
alter table survey_ballots add constraint survey_ballots_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index survey_ballots_cohort_id_ix on survey_ballots (cohort_id);
alter table survey_answers add constraint survey_answers_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index survey_answers_cohort_id_ix on survey_answers (cohort_id);
alter table initiatives add constraint initiatives_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index initiatives_cohort_id_ix on initiatives (cohort_id);
alter table initiatives add constraint initiatives_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index initiatives_org_id_ix on initiatives (org_id);
alter table leadership_cards add constraint leadership_cards_teacher_id_fk foreign key (teacher_id) references teachers (id) deferrable initially deferred;
create index leadership_cards_teacher_id_ix on leadership_cards (teacher_id);
alter table leadership_cards add constraint leadership_cards_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index leadership_cards_cohort_id_ix on leadership_cards (cohort_id);
alter table leadership_cards add constraint leadership_cards_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index leadership_cards_org_id_ix on leadership_cards (org_id);
alter table portfolios add constraint portfolios_teacher_id_fk foreign key (teacher_id) references teachers (id) deferrable initially deferred;
create index portfolios_teacher_id_ix on portfolios (teacher_id);
alter table portfolios add constraint portfolios_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index portfolios_cohort_id_ix on portfolios (cohort_id);
alter table portfolios add constraint portfolios_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index portfolios_org_id_ix on portfolios (org_id);
alter table saved_materials add constraint saved_materials_user_id_fk foreign key (user_id) references users (id) deferrable initially deferred;
create index saved_materials_user_id_ix on saved_materials (user_id);
alter table saved_materials add constraint saved_materials_material_id_fk foreign key (material_id) references materials (id) deferrable initially deferred;
create index saved_materials_material_id_ix on saved_materials (material_id);
alter table assignments add constraint assignments_by_id_fk foreign key (by_id) references users (id) deferrable initially deferred;
create index assignments_by_id_ix on assignments (by_id);
alter table assignments add constraint assignments_assignee_id_fk foreign key (assignee_id) references users (id) deferrable initially deferred;
create index assignments_assignee_id_ix on assignments (assignee_id);
alter table notifications add constraint notifications_user_id_fk foreign key (user_id) references users (id) deferrable initially deferred;
create index notifications_user_id_ix on notifications (user_id);
alter table files add constraint files_owner_id_fk foreign key (owner_id) references users (id) deferrable initially deferred;
create index files_owner_id_ix on files (owner_id);
alter table files add constraint files_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index files_cohort_id_ix on files (cohort_id);
alter table import_batches add constraint import_batches_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index import_batches_cohort_id_ix on import_batches (cohort_id);
alter table imported_activity add constraint imported_activity_teacher_id_fk foreign key (teacher_id) references teachers (id) deferrable initially deferred;
create index imported_activity_teacher_id_ix on imported_activity (teacher_id);
alter table imported_activity add constraint imported_activity_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index imported_activity_cohort_id_ix on imported_activity (cohort_id);
alter table imported_activity add constraint imported_activity_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index imported_activity_org_id_ix on imported_activity (org_id);
alter table completions add constraint completions_teacher_id_fk foreign key (teacher_id) references teachers (id) deferrable initially deferred;
create index completions_teacher_id_ix on completions (teacher_id);
alter table completions add constraint completions_cohort_id_fk foreign key (cohort_id) references cohorts (id) deferrable initially deferred;
create index completions_cohort_id_ix on completions (cohort_id);
alter table completions add constraint completions_org_id_fk foreign key (org_id) references orgs (id) deferrable initially deferred;
create index completions_org_id_ix on completions (org_id);
alter table audit_log add constraint audit_log_user_id_fk foreign key (user_id) references users (id) deferrable initially deferred;
create index audit_log_user_id_ix on audit_log (user_id);

-- Учётные записи внешнего входа хранятся отдельно от условных кодов участников.
create table identities (
  issuer text not null, subject text not null,
  user_id text not null references users (id) on delete cascade,
  email text not null, last_login timestamptz not null default now(),
  primary key (issuer, subject)
);
create index identities_user_ix on identities (user_id);
create table sessions (
  token_hash text primary key, user_id text not null references users (id) on delete cascade,
  created_at timestamptz not null default now(), last_seen timestamptz not null default now(), expires_at timestamptz not null
);
create index sessions_user_ix on sessions (user_id);
create table processed_ops (
  user_id text not null references users (id) on delete cascade, op_id text not null,
  result jsonb, at timestamptz not null default now(), primary key (user_id, op_id)
);
create table file_blobs (file_id text primary key references files (id) on delete cascade, body bytea not null);

-- Правила уникальности. Повтор запроса и параллельная отправка не создают вторую действующую запись.
create unique index approved_cards_current_ux on approved_cards (teacher_id, year_id, instrument, period) where current;
create unique index approved_cards_version_ux on approved_cards (teacher_id, year_id, instrument, period, ver);
create unique index responses_ux on responses (teacher_id, instrument, period);
create unique index expert_ratings_ux on expert_ratings (teacher_id, rater_id, period);
create unique index teachers_code_ux on teachers (cohort_id, code);
create index users_code_ix on users (code); -- код педагога повторяется в разных наборах
create unique index mentor_pairs_open_ux on mentor_pairs (teacher_id) where date_to is null;
create unique index routes_teacher_ux on routes (teacher_id);
create unique index instruments_version_ux on instruments (kind, version);
create unique index survey_ballots_ux on survey_ballots (user_id, cohort_id, kind);
create unique index saved_materials_ux on saved_materials (user_id, material_id);
create unique index invites_code_ux on invites (code_hash);
create index audit_log_at_ix on audit_log (at desc);

alter table approved_cards add constraint approved_cards_period_ck check (period in ('in', 'mid', 'final'));
alter table expert_ratings add constraint expert_ratings_period_ck check (period in ('in', 'mid', 'final'));
alter table responses add constraint responses_period_ck check (period in ('in', 'mid', 'final'));
alter table user_roles add constraint user_roles_role_ck check (role in ('teacher', 'mentor', 'methodist', 'head', 'admin'));

-- Ответы построчно: для сверки расчётов и собственных запросов методической службы.
create view answer_items as
  select 'card' as source, c.id as record_id, c.teacher_id, c.cohort_id, c.instrument, c.period, a.key::integer as item, a.value::integer as value from approved_cards c, jsonb_each_text(c.data -> 'scores') a where c.current
  union all
  select 'response', r.id, r.teacher_id, r.cohort_id, r.instrument, r.period, a.key::integer, a.value::integer from responses r, jsonb_each_text(r.data -> 'answers') a where r.status = 'submitted';
revoke all on answer_items from public;

-- Браузер не обращается к базе напрямую. Если таблицы увидит другая роль базы, без отдельной политики она не прочитает ни одной строки.
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = current_schema() loop
    execute format('alter table %I enable row level security', t.tablename); execute format('revoke all on %I from public', t.tablename);
  end loop;
end $$;

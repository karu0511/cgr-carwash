create table if not exists public.cgr_store (
  id int primary key,
  data jsonb not null,
  version int not null default 1
);
alter table public.cgr_store enable row level security;
-- No policies: only the server (service_role key) can read/write.

grant select, insert, update, delete on public.cgr_store to service_role;

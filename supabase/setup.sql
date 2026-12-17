create table if not exists public.portfolio_content (
  id smallint primary key check (id = 1),
  data jsonb not null
);

alter table public.portfolio_content enable row level security;
revoke all on table public.portfolio_content from anon, authenticated;
grant all on table public.portfolio_content to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'portfolio-media',
  'portfolio-media',
  true,
  20971520,
  array['image/avif', 'image/gif', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

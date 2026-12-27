-- The weekly leader screen is one small compressed object, so the tab stays fresh
-- even when the database reserve stops the optional table refresh.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('leader-screen', 'leader-screen', false, 512000, array['application/gzip'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy authenticated_read_leader_screen on storage.objects
  for select to authenticated using (bucket_id = 'leader-screen' and name = 'leader-screen.json.gz');

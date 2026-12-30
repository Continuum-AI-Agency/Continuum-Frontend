-- The bucket and the rule production has for it: a member may do everything inside their brand's folder.
insert into storage.buckets (id, name, file_size_limit) values ('media-source', 'media-source', 5368709120);
create policy "member all" on storage.objects for all to authenticated
  using (bucket_id = 'media-source' and split_part(name, '/', 1) = '0b9f2c1e-0000-4000-8000-000000000001'
    and current_setting('request.jwt.claims', true)::json ->> 'sub' = '0b9f2c1e-0000-4000-8000-000000000003')
  with check (bucket_id = 'media-source' and split_part(name, '/', 1) = '0b9f2c1e-0000-4000-8000-000000000001'
    and current_setting('request.jwt.claims', true)::json ->> 'sub' = '0b9f2c1e-0000-4000-8000-000000000003');

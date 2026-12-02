-- Job-description files can be deleted by their owner (like CVs already can): the app removes the stored file when a mandate or a JD is deleted.
-- Same rule as the cvs bucket: only objects in your own folder (<your user id>/...). Nothing existing changes.
create policy "jds delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'jds' and (storage.foldername(name))[1] = (select auth.uid())::text);

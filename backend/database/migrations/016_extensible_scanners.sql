-- Scanner types are registered by the platform and executed by isolated workers.
-- Profiles retain either an approved repository or an authorized URL target.
DO $$
DECLARE constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid='scan_profiles'::regclass AND contype='c'
      AND (
        conname='scan_profiles_registered_target_check'
        OR pg_get_constraintdef(oid) ILIKE '%scan_type%'
      )
  LOOP
    EXECUTE format('ALTER TABLE scan_profiles DROP CONSTRAINT %I',constraint_name);
  END LOOP;
END $$;

ALTER TABLE scan_profiles
  ADD CONSTRAINT scan_profiles_registered_target_check CHECK (
    (repository_id IS NOT NULL AND target_url IS NULL)
    OR
    (repository_id IS NULL AND target_url IS NOT NULL AND authorization_confirmed=true)
  );

-- Preserve the origin of scans created from saved profiles without coupling
-- historical scan records to the lifetime of the profile itself.
ALTER TABLE scan_requests
  ADD COLUMN IF NOT EXISTS source_profile_id uuid
    REFERENCES scan_profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS scan_requests_source_profile_idx
  ON scan_requests(source_profile_id, created_at DESC)
  WHERE source_profile_id IS NOT NULL;

-- A global reference supersedes identical project references.
DELETE FROM security_documents p
USING global_security_documents g
WHERE p.content_sha256 = g.content_sha256
   OR lower(trim(trailing '/' from p.url)) = lower(trim(trailing '/' from g.url));

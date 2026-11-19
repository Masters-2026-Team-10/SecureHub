-- The knowledge base was removed (issue #37); AI analysis no longer reads
-- reference documents, so their snapshots are dropped.
DROP TABLE IF EXISTS security_documents;
DROP TABLE IF EXISTS global_security_documents;

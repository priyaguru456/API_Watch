-- APIWatch: Enforce append-only immutability on audit_logs
-- Blocks UPDATE and DELETE operations at the PostgreSQL trigger level.
-- TRUNCATE is unaffected so test harnesses can reset state between test cases.

CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: % is not permitted', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_logs_append_only_trigger ON "audit_logs";
CREATE TRIGGER audit_logs_append_only_trigger
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

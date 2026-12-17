-- SEC Rule 17a-4 / FINRA Rule 4511: Append-Only WORM Audit Trail Enforcement
-- Prevents UPDATE or DELETE on regulatory and administrative audit logs.

CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'WORM_AUDIT_LOG_IMMUTABLE: % operations are prohibited on audit table %', TG_OP, TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.rebalance_audit_events') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_worm_rebalance_audit_events ON public.rebalance_audit_events;
    CREATE TRIGGER trg_worm_rebalance_audit_events
      BEFORE UPDATE OR DELETE ON public.rebalance_audit_events
      FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();
  END IF;

  IF to_regclass('public.admin_audit_log') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_worm_admin_audit_log ON public.admin_audit_log;
    CREATE TRIGGER trg_worm_admin_audit_log
      BEFORE UPDATE OR DELETE ON public.admin_audit_log
      FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();
  END IF;
END
$$;

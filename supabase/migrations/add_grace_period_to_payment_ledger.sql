-- ============================================================================
-- Migration: add_grace_period_to_payment_ledger.sql
-- Purpose : Allow 'grace_period' settlement_status in payment_ledger for 
--           Pillar VI failed-payment 3-day grace period protection.
-- ============================================================================

DO $$
BEGIN
    -- Drop existing check constraint if present
    ALTER TABLE public.payment_ledger 
        DROP CONSTRAINT IF EXISTS payment_ledger_settlement_status_check;

    -- Add updated check constraint including 'grace_period'
    ALTER TABLE public.payment_ledger 
        ADD CONSTRAINT payment_ledger_settlement_status_check 
        CHECK (settlement_status IN ('pending', 'confirmed', 'rejected', 'refunded', 'grace_period'));
EXCEPTION
    WHEN undefined_table THEN
        -- If table doesn't exist yet, migration will be picked up by lock_subscription_ledger.sql
        NULL;
END $$;

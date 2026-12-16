-- ============================================================================
-- Migration: update_active_bots_status_enum.sql
-- Purpose : Harmonize active_bots table status constraint with backend 
--           and frontend vocabularies to eliminate state desynchronization.
-- ============================================================================

DO $$
BEGIN
    -- Drop existing check constraint if present
    ALTER TABLE public.active_bots 
        DROP CONSTRAINT IF EXISTS active_bots_status_check;

    -- Add harmonized check constraint
    ALTER TABLE public.active_bots 
        ADD CONSTRAINT active_bots_status_check 
        CHECK (status IN (
            'ACTIVE', 
            'RUNNING', 
            'PAUSED', 
            'STOPPED', 
            'QUEUED', 
            'INITIALIZING', 
            'PENDING', 
            'FAILED', 
            'ERROR', 
            'COMPLETED'
        ));
EXCEPTION
    WHEN undefined_table THEN
        NULL;
END $$;

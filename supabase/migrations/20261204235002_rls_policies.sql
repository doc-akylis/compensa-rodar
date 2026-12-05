-- ============================================================================
-- Migration: 20261204235002_rls_policies.sql
-- Projeto: Compensa Rodar? — Row Level Security (RLS) Estrito por auth.uid()
-- Regras de segurança:
--   1. RLS habilitado e FORÇADO em 100% das tabelas com dados de usuário.
--   2. Role `anon` não possui privilégio algum nas tabelas privadas.
--   3. Toda operação (SELECT/INSERT/UPDATE/DELETE) exige user_id = auth.uid().
--   4. `audit_logs` é append-only (sem UPDATE/DELETE pelo cliente).
-- ============================================================================

BEGIN;

-- Revoga qualquer permissão pública/anônima nas tabelas privadas
REVOKE ALL ON TABLE
  public.profiles,
  public.user_settings,
  public.vehicles,
  public.fixed_expenses,
  public.rides,
  public.offers,
  public.fuel_entries,
  public.maintenance_entries,
  public.cashflow_entries,
  public.financial_goals,
  public.work_sessions,
  public.location_entries,
  public.audit_logs,
  public.sync_mutations
FROM PUBLIC, anon;

-- Concede privilégios mínimos ao role authenticated (controlados por RLS)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.user_settings,
  public.vehicles,
  public.fixed_expenses,
  public.rides,
  public.offers,
  public.fuel_entries,
  public.maintenance_entries,
  public.cashflow_entries,
  public.financial_goals,
  public.work_sessions,
  public.location_entries
TO authenticated;

-- audit_logs e sync_mutations são append-only (sem UPDATE/DELETE pelo cliente)
GRANT SELECT, INSERT ON TABLE
  public.audit_logs,
  public.sync_mutations
TO authenticated;

-- Macro auxiliar: habilita + força RLS e cria políticas SELECT/INSERT/UPDATE/DELETE estritas
DO $$
DECLARE
  tbl TEXT;
  crud_tables TEXT[] := ARRAY[
    'profiles',
    'user_settings',
    'vehicles',
    'fixed_expenses',
    'rides',
    'offers',
    'fuel_entries',
    'maintenance_entries',
    'cashflow_entries',
    'financial_goals',
    'work_sessions',
    'location_entries'
  ];
  append_tables TEXT[] := ARRAY[
    'audit_logs',
    'sync_mutations'
  ];
BEGIN
  FOREACH tbl IN ARRAY crud_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_select_own', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (user_id = auth.uid())',
      tbl || '_select_own', tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_insert_own', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid())',
      tbl || '_insert_own', tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_update_own', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())',
      tbl || '_update_own', tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_delete_own', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (user_id = auth.uid())',
      tbl || '_delete_own', tbl
    );
  END LOOP;

  FOREACH tbl IN ARRAY append_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_select_own', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (user_id = auth.uid())',
      tbl || '_select_own', tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_insert_own', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid())',
      tbl || '_insert_own', tbl
    );
  END LOOP;
END $$;

COMMIT;

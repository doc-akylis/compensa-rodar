-- ============================================================================
-- Migration: 20261204235003_triggers_and_sync_functions.sql
-- Projeto: Compensa Rodar? — Integridade de Propriedade, updated_at e Bootstrap
-- ============================================================================

BEGIN;

-- 1. Atualiza updated_at automaticamente em todo UPDATE
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

-- 2. Nunca confia em user_id enviado pelo frontend: força auth.uid() na inserção
--    e bloqueia alteração de propriedade (user_id) em updates.
CREATE OR REPLACE FUNCTION public.enforce_owner_user_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL THEN
      IF NEW.user_id IS NOT NULL AND NEW.user_id <> v_uid THEN
        RAISE EXCEPTION 'Violação de propriedade RLS: user_id divergente de auth.uid()'
          USING ERRCODE = '42501';
      END IF;
      NEW.user_id := v_uid;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.user_id <> OLD.user_id THEN
      RAISE EXCEPTION 'Alteração de user_id não permitida'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$$;

-- 3. Incrementa revision automaticamente em atualizações de entidades sincronizadas
CREATE OR REPLACE FUNCTION public.bump_entity_revision()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.revision := GREATEST(COALESCE(OLD.revision, 1) + 1, COALESCE(NEW.revision, 1));
  END IF;
  RETURN NEW;
END;
$$;

-- Aplica triggers nas tabelas de domínio
DO $$
DECLARE
  tbl TEXT;
  updated_tables TEXT[] := ARRAY[
    'profiles', 'user_settings', 'vehicles', 'fixed_expenses', 'rides', 'offers',
    'fuel_entries', 'maintenance_entries', 'cashflow_entries', 'financial_goals',
    'work_sessions', 'location_entries'
  ];
  owner_tables TEXT[] := ARRAY[
    'profiles', 'user_settings', 'vehicles', 'fixed_expenses', 'rides', 'offers',
    'fuel_entries', 'maintenance_entries', 'cashflow_entries', 'financial_goals',
    'work_sessions', 'location_entries', 'audit_logs', 'sync_mutations'
  ];
  revision_tables TEXT[] := ARRAY[
    'user_settings', 'vehicles', 'fixed_expenses', 'rides', 'offers',
    'fuel_entries', 'maintenance_entries', 'cashflow_entries', 'financial_goals',
    'work_sessions', 'location_entries'
  ];
BEGIN
  FOREACH tbl IN ARRAY updated_tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      tbl, tbl
    );
  END LOOP;

  FOREACH tbl IN ARRAY owner_tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_owner ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_owner BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.enforce_owner_user_id()',
      tbl, tbl
    );
  END LOOP;

  FOREACH tbl IN ARRAY revision_tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_revision ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_revision BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.bump_entity_revision()',
      tbl, tbl
    );
  END LOOP;
END $$;

-- 4. Bootstrap automático de profile + user_settings ao criar conta no Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT;
BEGIN
  v_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'Motorista'
  );

  INSERT INTO public.profiles (user_id, full_name, email)
  VALUES (NEW.id, left(v_name, 80), COALESCE(NEW.email, ''))
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

COMMIT;

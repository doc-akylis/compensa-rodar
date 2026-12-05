-- ============================================================================
-- Migration: 20261204235001_initial_schema.sql
-- Projeto: Compensa Rodar? — Modelo Relacional PostgreSQL v3 (Supabase)
-- Política monetária: valores financeiros em centavos inteiros (BIGINT) — NUNCA float/real.
-- Isolamento multi-tenant: chaves primárias e estrangeiras compostas por (user_id, id).
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Perfis de usuários autenticados (vinculado 1:1 com auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 1 AND 80),
  email TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '' CHECK (char_length(bio) <= 160),
  avatar_url TEXT NOT NULL DEFAULT '' CHECK (char_length(avatar_url) <= 500),
  schema_version SMALLINT NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 2. Configurações gerais do usuário (plataformas, rateio, preferências e consentimentos)
CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  active_vehicle_id TEXT NULL,
  default_platform TEXT NOT NULL DEFAULT 'Uber'
    CHECK (default_platform IN ('Uber', '99', 'InDrive', 'Particular')),
  platform_configs JSONB NOT NULL DEFAULT '{}'::jsonb,
  allocation_model TEXT NOT NULL DEFAULT 'diario'
    CHECK (allocation_model IN ('diario', 'por_km', 'por_hora')),
  work_days_per_month SMALLINT NOT NULL DEFAULT 25 CHECK (work_days_per_month BETWEEN 1 AND 31),
  estimated_monthly_km NUMERIC(10, 2) NOT NULL DEFAULT 5000 CHECK (estimated_monthly_km > 0),
  estimated_monthly_hours NUMERIC(8, 2) NOT NULL DEFAULT 200 CHECK (estimated_monthly_hours > 0),
  geolocation_consent BOOLEAN NOT NULL DEFAULT FALSE,
  external_ai_consent BOOLEAN NOT NULL DEFAULT FALSE,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  last_local_backup_at TIMESTAMPTZ NULL,
  schema_version SMALLINT NOT NULL DEFAULT 3,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 3. Veículos (multi-veículos preservando IDs locais por usuário)
CREATE TABLE IF NOT EXISTS public.vehicles (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (char_length(trim(id)) BETWEEN 1 AND 80),
  model TEXT NOT NULL CHECK (char_length(trim(model)) BETWEEN 1 AND 80),
  plate TEXT NOT NULL DEFAULT '' CHECK (char_length(plate) <= 12),
  model_year SMALLINT NULL CHECK (model_year IS NULL OR model_year BETWEEN 1970 AND 2035),
  default_fuel_type TEXT NOT NULL DEFAULT 'Gasolina'
    CHECK (default_fuel_type IN ('Gasolina', 'Etanol', 'GNV', 'Diesel', 'Elétrico')),
  fuel_price_cents BIGINT NOT NULL DEFAULT 589 CHECK (fuel_price_cents >= 0),
  avg_consumption_km_l NUMERIC(8, 3) NOT NULL DEFAULT 11.500 CHECK (avg_consumption_km_l > 0),
  maintenance_reserve_cents_per_km BIGINT NOT NULL DEFAULT 18 CHECK (maintenance_reserve_cents_per_km >= 0),
  tires_reserve_cents_per_km BIGINT NOT NULL DEFAULT 7 CHECK (tires_reserve_cents_per_km >= 0),
  depreciation_cents_per_km BIGINT NOT NULL DEFAULT 0 CHECK (depreciation_cents_per_km >= 0),
  daily_km_goal NUMERIC(8, 2) NOT NULL DEFAULT 200.00 CHECK (daily_km_goal > 0),
  min_profit_cents_per_km BIGINT NOT NULL DEFAULT 150 CHECK (min_profit_cents_per_km > 0),
  min_profit_cents_per_hour BIGINT NOT NULL DEFAULT 3500 CHECK (min_profit_cents_per_hour > 0),
  current_odometer_km NUMERIC(10, 1) NOT NULL DEFAULT 0.0 CHECK (current_odometer_km >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  schema_version SMALLINT NOT NULL DEFAULT 3,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  client_updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, id)
);

-- 4. Despesas fixas mensais (fonte única de rateio)
CREATE TABLE IF NOT EXISTS public.fixed_expenses (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (char_length(trim(id)) BETWEEN 1 AND 80),
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 100),
  category TEXT NOT NULL DEFAULT 'Outros' CHECK (char_length(category) <= 40),
  monthly_amount_cents BIGINT NOT NULL CHECK (monthly_amount_cents >= 0),
  schema_version SMALLINT NOT NULL DEFAULT 3,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  client_updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, id)
);

-- 5. Corridas (ciclo de vida completo + fotografia imutável de parâmetros no fechamento)
CREATE TABLE IF NOT EXISTS public.rides (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (char_length(trim(id)) BETWEEN 1 AND 80),
  vehicle_id TEXT NULL,
  platform TEXT NOT NULL DEFAULT 'Uber' CHECK (platform IN ('Uber', '99', 'InDrive', 'Particular')),
  status TEXT NOT NULL CHECK (status IN ('ofertada', 'aceita', 'recusada', 'concluida', 'cancelada')),
  source TEXT NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual', 'ocr_android', 'deep_link', 'importacao_csv', 'importacao_json', 'migracao_legada', 'sincronizacao')),
  occurred_at TIMESTAMPTZ NOT NULL,
  concluded_at TIMESTAMPTZ NULL,
  pending_confirmation BOOLEAN NOT NULL DEFAULT FALSE,
  migrated_from_legacy BOOLEAN NOT NULL DEFAULT FALSE,
  -- Valores realizados em centavos exatos (preenchidos quando status = 'concluida')
  received_amount_cents BIGINT NULL CHECK (received_amount_cents IS NULL OR received_amount_cents >= 0),
  platform_fee_cents BIGINT NULL CHECK (platform_fee_cents IS NULL OR platform_fee_cents >= 0),
  net_revenue_cents BIGINT NULL,
  realized_distance_km NUMERIC(10, 2) NULL CHECK (realized_distance_km IS NULL OR realized_distance_km > 0),
  realized_duration_min NUMERIC(10, 2) NULL CHECK (realized_duration_min IS NULL OR realized_duration_min > 0),
  allocated_fuel_cost_cents BIGINT NULL,
  allocated_maintenance_cost_cents BIGINT NULL,
  allocated_tires_cost_cents BIGINT NULL,
  allocated_depreciation_cost_cents BIGINT NULL,
  allocated_fixed_cost_cents BIGINT NULL,
  allocated_total_cost_cents BIGINT NULL,
  realized_net_profit_cents BIGINT NULL,
  cancellation_cost_cents BIGINT NULL CHECK (cancellation_cost_cents IS NULL OR cancellation_cost_cents >= 0),
  estimate_snapshot JSONB NULL,
  realized_snapshot JSONB NULL,
  cancellation_snapshot JSONB NULL,
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 300),
  schema_version SMALLINT NOT NULL DEFAULT 3,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  client_updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, vehicle_id) REFERENCES public.vehicles(user_id, id) ON DELETE SET NULL,
  CONSTRAINT chk_rides_fee_lte_received CHECK (
    platform_fee_cents IS NULL OR received_amount_cents IS NULL OR platform_fee_cents <= received_amount_cents
  )
);

-- 6. Histórico de ofertas simuladas / capturadas (manual ou OCR Android)
CREATE TABLE IF NOT EXISTS public.offers (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (char_length(trim(id)) BETWEEN 1 AND 80),
  ride_id TEXT NULL,
  vehicle_id TEXT NULL,
  platform TEXT NOT NULL DEFAULT 'Uber' CHECK (platform IN ('Uber', '99', 'InDrive', 'Particular')),
  source TEXT NOT NULL DEFAULT 'manual',
  status TEXT NOT NULL DEFAULT 'ofertada'
    CHECK (status IN ('ofertada', 'aceita', 'recusada', 'concluida', 'cancelada')),
  offered_amount_cents BIGINT NOT NULL CHECK (offered_amount_cents > 0),
  total_distance_km NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (total_distance_km >= 0),
  total_duration_min NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (total_duration_min >= 0),
  verdict TEXT NOT NULL DEFAULT 'aguardando',
  estimated_profit_cents BIGINT NOT NULL DEFAULT 0,
  origin_region TEXT NOT NULL DEFAULT '' CHECK (char_length(origin_region) <= 80),
  destination_region TEXT NOT NULL DEFAULT '' CHECK (char_length(destination_region) <= 80),
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 200),
  schema_version SMALLINT NOT NULL DEFAULT 3,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  client_updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, vehicle_id) REFERENCES public.vehicles(user_id, id) ON DELETE SET NULL,
  FOREIGN KEY (user_id, ride_id) REFERENCES public.rides(user_id, id) ON DELETE SET NULL
);

-- 7. Abastecimentos (litros, preço/L, centavos totais e hodômetro)
CREATE TABLE IF NOT EXISTS public.fuel_entries (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (char_length(trim(id)) BETWEEN 1 AND 80),
  vehicle_id TEXT NOT NULL,
  entry_date DATE NOT NULL,
  station_name TEXT NOT NULL DEFAULT 'Posto não informado' CHECK (char_length(station_name) <= 80),
  fuel_type TEXT NOT NULL DEFAULT 'Gasolina'
    CHECK (fuel_type IN ('Gasolina', 'Etanol', 'GNV', 'Diesel', 'Elétrico')),
  liters NUMERIC(10, 3) NOT NULL CHECK (liters > 0 AND liters <= 500),
  price_per_liter NUMERIC(10, 3) NOT NULL CHECK (price_per_liter > 0 AND price_per_liter <= 100),
  total_amount_cents BIGINT NOT NULL CHECK (total_amount_cents > 0),
  odometer_km NUMERIC(10, 1) NOT NULL CHECK (odometer_km >= 0 AND odometer_km <= 3000000),
  full_tank BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 140),
  schema_version SMALLINT NOT NULL DEFAULT 3,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  client_updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, vehicle_id) REFERENCES public.vehicles(user_id, id) ON DELETE RESTRICT
);

-- 8. Manutenções preventivas e corretivas
CREATE TABLE IF NOT EXISTS public.maintenance_entries (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (char_length(trim(id)) BETWEEN 1 AND 80),
  vehicle_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'oleo_filtros', 'pneus', 'freios', 'suspensao', 'alinhamento',
    'bateria', 'revisoes', 'documentacao', 'seguro', 'outros'
  )),
  entry_date DATE NOT NULL,
  odometer_km NUMERIC(10, 1) NOT NULL DEFAULT 0 CHECK (odometer_km >= 0 AND odometer_km <= 3000000),
  description TEXT NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 120),
  amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
  next_due_date DATE NULL,
  next_due_odometer_km NUMERIC(10, 1) NULL CHECK (next_due_odometer_km IS NULL OR next_due_odometer_km > odometer_km),
  workshop_name TEXT NOT NULL DEFAULT '' CHECK (char_length(workshop_name) <= 80),
  schema_version SMALLINT NOT NULL DEFAULT 3,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  client_updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, vehicle_id) REFERENCES public.vehicles(user_id, id) ON DELETE RESTRICT
);

-- 9. Livro-caixa (operacional x pessoal com índice único anti-duplicidade)
CREATE TABLE IF NOT EXISTS public.cashflow_entries (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (char_length(trim(id)) BETWEEN 1 AND 80),
  vehicle_id TEXT NULL,
  entry_date DATE NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('receita', 'despesa')),
  scope TEXT NOT NULL CHECK (scope IN ('operacional', 'pessoal')),
  category TEXT NOT NULL DEFAULT 'outros' CHECK (char_length(category) <= 40),
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 100),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  recurrence TEXT NOT NULL DEFAULT 'unica'
    CHECK (recurrence IN ('unica', 'diaria', 'semanal', 'mensal', 'anual')),
  accounting_origin TEXT NOT NULL DEFAULT 'manual'
    CHECK (accounting_origin IN ('manual', 'corrida', 'abastecimento', 'manutencao', 'despesa_fixa')),
  origin_id TEXT NULL,
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 140),
  schema_version SMALLINT NOT NULL DEFAULT 3,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  client_updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, vehicle_id) REFERENCES public.vehicles(user_id, id) ON DELETE SET NULL,
  CONSTRAINT chk_cashflow_origin_id_required CHECK (
    accounting_origin = 'manual' OR (origin_id IS NOT NULL AND char_length(trim(origin_id)) > 0)
  )
);

-- Índice único parcial que impede dupla contagem no banco para qualquer entidade vinculada
CREATE UNIQUE INDEX IF NOT EXISTS idx_cashflow_unique_origin
  ON public.cashflow_entries (user_id, accounting_origin, origin_id)
  WHERE accounting_origin <> 'manual' AND origin_id IS NOT NULL AND deleted_at IS NULL;

-- 10. Metas financeiras multi-período (diária, semanal e mensal)
CREATE TABLE IF NOT EXISTS public.financial_goals (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  horizon TEXT NOT NULL CHECK (horizon IN ('diaria', 'semanal', 'mensal')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  revenue_goal_cents BIGINT NOT NULL DEFAULT 0 CHECK (revenue_goal_cents >= 0),
  profit_goal_cents BIGINT NOT NULL DEFAULT 0 CHECK (profit_goal_cents >= 0),
  hours_goal NUMERIC(8, 2) NOT NULL DEFAULT 0 CHECK (hours_goal >= 0),
  km_goal NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (km_goal >= 0),
  savings_goal_cents BIGINT NOT NULL DEFAULT 0 CHECK (savings_goal_cents >= 0),
  schema_version SMALLINT NOT NULL DEFAULT 3,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  client_updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, horizon)
);

-- 11. Jornadas de trabalho (sessões operacionais)
CREATE TABLE IF NOT EXISTS public.work_sessions (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (char_length(trim(id)) BETWEEN 1 AND 80),
  vehicle_id TEXT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ NULL,
  start_odometer_km NUMERIC(10, 1) NULL CHECK (start_odometer_km IS NULL OR start_odometer_km >= 0),
  end_odometer_km NUMERIC(10, 1) NULL CHECK (end_odometer_km IS NULL OR end_odometer_km >= 0),
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 200),
  schema_version SMALLINT NOT NULL DEFAULT 3,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  client_updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, vehicle_id) REFERENCES public.vehicles(user_id, id) ON DELETE SET NULL,
  CONSTRAINT chk_work_sessions_time CHECK (ended_at IS NULL OR ended_at >= started_at)
);

-- 12. Registros geográficos autorizados (somente mediante ação ou consentimento explícito)
CREATE TABLE IF NOT EXISTS public.location_entries (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (char_length(trim(id)) BETWEEN 1 AND 80),
  ride_id TEXT NULL,
  entry_date DATE NOT NULL,
  platform TEXT NOT NULL DEFAULT 'Uber' CHECK (platform IN ('Uber', '99', 'InDrive', 'Particular')),
  origin_region TEXT NOT NULL CHECK (char_length(trim(origin_region)) BETWEEN 1 AND 80),
  destination_region TEXT NOT NULL CHECK (char_length(trim(destination_region)) BETWEEN 1 AND 80),
  origin_lat NUMERIC(9, 6) NULL CHECK (origin_lat IS NULL OR origin_lat BETWEEN -90 AND 90),
  origin_lng NUMERIC(9, 6) NULL CHECK (origin_lng IS NULL OR origin_lng BETWEEN -180 AND 180),
  dest_lat NUMERIC(9, 6) NULL CHECK (dest_lat IS NULL OR dest_lat BETWEEN -90 AND 90),
  dest_lng NUMERIC(9, 6) NULL CHECK (dest_lng IS NULL OR dest_lng BETWEEN -180 AND 180),
  fare_cents BIGINT NOT NULL DEFAULT 0,
  net_profit_cents BIGINT NOT NULL DEFAULT 0,
  distance_km NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (distance_km >= 0),
  captured_via_gps BOOLEAN NOT NULL DEFAULT FALSE,
  schema_version SMALLINT NOT NULL DEFAULT 3,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  client_updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, ride_id) REFERENCES public.rides(user_id, id) ON DELETE SET NULL
);

-- 13. Trilha de auditoria financeira (append-only por política RLS)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (char_length(trim(id)) BETWEEN 1 AND 80),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  entity_type TEXT NOT NULL CHECK (char_length(trim(entity_type)) BETWEEN 1 AND 40),
  entity_id TEXT NOT NULL DEFAULT '' CHECK (char_length(entity_id) <= 80),
  action TEXT NOT NULL CHECK (char_length(trim(action)) BETWEEN 1 AND 40),
  source TEXT NOT NULL DEFAULT 'manual',
  summary TEXT NOT NULL DEFAULT '' CHECK (char_length(summary) <= 200),
  before_state JSONB NULL,
  after_state JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, id)
);

-- 14. Controle de idempotência de mutações de sincronização offline-first
CREATE TABLE IF NOT EXISTS public.sync_mutations (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  mutation_id TEXT NOT NULL CHECK (char_length(trim(mutation_id)) BETWEEN 1 AND 120),
  entity_type TEXT NOT NULL CHECK (char_length(trim(entity_type)) BETWEEN 1 AND 40),
  entity_id TEXT NOT NULL CHECK (char_length(trim(entity_id)) BETWEEN 1 AND 120),
  operation TEXT NOT NULL CHECK (operation IN ('upsert', 'delete', 'import')),
  payload_hash TEXT NOT NULL CHECK (char_length(trim(payload_hash)) BETWEEN 1 AND 128),
  status TEXT NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'conflict', 'rejected')),
  applied_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, mutation_id)
);

-- Índices de consulta operacional, filtros por período e sync incremental
CREATE INDEX IF NOT EXISTS idx_rides_user_status_date
  ON public.rides (user_id, status, occurred_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_rides_user_updated
  ON public.rides (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_fuel_user_vehicle_date
  ON public.fuel_entries (user_id, vehicle_id, entry_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_maintenance_user_vehicle_date
  ON public.maintenance_entries (user_id, vehicle_id, entry_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_cashflow_user_date_scope
  ON public.cashflow_entries (user_id, entry_date DESC, scope) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_offers_user_created
  ON public.offers (user_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_locations_user_date
  ON public.location_entries (user_id, entry_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_occurred
  ON public.audit_logs (user_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_sync_mutations_user_applied
  ON public.sync_mutations (user_id, applied_at DESC);

COMMIT;

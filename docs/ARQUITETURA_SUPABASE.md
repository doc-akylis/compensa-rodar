# Arquitetura de Integração Supabase — Compensa Rodar?

> **Status:** Modo padrão do produto é **100% local offline** (`localStorage` + Backup JSON v3). A camada **Supabase** é opcional e está implementada no cliente com migrações SQL versionadas, políticas RLS e testes automatizados locais. **Validação em instância Supabase remota pendente de configuração de `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` pelo titular do projeto.** O servidor em `backend/` é mantido apenas como legado/transição opcional ([`backend/README.md`](../backend/README.md)).

---

## 1. Arquitetura em Camadas (Desacoplamento Total do Domínio)

```text
Presentation Layer   index.html, app.js, dashboard.js, src/presentation/platform-ui.js
        │            (Badges de estado: Local/offline, Conectado, Sincronizando, Sincronizado, Conflito, Falha)
        ▼
Application Layer    src/application/platform-service.js
        │            (Casos de uso transacionais; independe de nuvem)
        ▼
Domain Layer         src/domain/* + calculator.js + analytics.js + expenses.js
        │            (ZERO dependência de Supabase, rede ou SDK externo)
        ▼
Infrastructure Layer
  ├── Local Offline  storage.js, src/infrastructure/storage-v3.js (localStorage isolado por usuário)
  ├── Supabase Cloud assets/vendor/supabase.min.js (@supabase/supabase-js@2.120.0 empacotado localmente)
  │                  src/infrastructure/supabase-client.js    (validação HTTPS + rejeição de service_role)
  │                  src/infrastructure/supabase-auth.js      (cadastro, login, logout, reset, refresh/expiração)
  │                  src/infrastructure/offline-sync.js       (fila persistente, idempotência, backoff, conflitos)
  │                  src/infrastructure/supabase-migration.js (importação controlada v1/v2/v3 -> PostgreSQL)
  └── Legado (B8)    backend/ + src/infrastructure/sync-client.js (mantido para transição/compatibilidade)
```

---

## 2. Estratégia do SDK Offline-First (Zero CDN em Runtime)

Para preservar o requisito inviolável de funcionamento 100% offline no GitHub Pages sem dependência de CDNs:

- O bundle UMD oficial do pacote `@supabase/supabase-js@2.120.0` foi empacotado localmente em [`assets/vendor/supabase.min.js`](../assets/vendor/supabase.min.js) (`222.811 bytes`) e registrado no precache do Service Worker `compensa-rodar-cache-v6` ([`sw.js`](../sw.js)).
- Sem `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`, o módulo `supabase-client.js` mantém o modo nuvem **explicitamente desabilitado**, operando integralmente em `Local/offline` sem erros de rede nem exibição de dados fictícios.

---

## 3. Modelo de Dados PostgreSQL (`supabase/migrations/`)

Migrações versionadas no padrão Supabase CLI:

1. [`20261204235001_initial_schema.sql`](../supabase/migrations/20261204235001_initial_schema.sql) — 14 tabelas normalizadas:
   - `profiles`, `user_settings`, `vehicles`, `fixed_expenses`, `rides`, `offers`, `fuel_entries`, `maintenance_entries`, `cashflow_entries`, `financial_goals`, `work_sessions`, `location_entries`, `audit_logs`, `sync_mutations`.
   - **Precisão monetária:** 100% em `BIGINT` (`*_cents`) — **zero** colunas `FLOAT` ou `REAL`. Quilometragem/litros em `NUMERIC(10, 2)` / `NUMERIC(10, 3)`.
   - **Isolamento multi-tenant e preservação de IDs:** chaves primárias compostas `(user_id, id)` e FKs compostas `(user_id, vehicle_id)` / `(user_id, ride_id)`, impedindo colisões entre usuários (ex.: ambos possuírem `veh_principal`) e impedindo referência cruzada entre contas.
   - **Anti-dupla contagem no banco:** índice único parcial `idx_cashflow_unique_origin` em `(user_id, accounting_origin, origin_id)` para lançamentos vinculados não excluídos.
   - **Soft-delete e concorrência:** `deleted_at` (tombstone), `client_updated_at` e `revision`.
2. [`20261204235002_rls_policies.sql`](../supabase/migrations/20261204235002_rls_policies.sql) — `REVOKE ALL FROM PUBLIC, anon`, `ENABLE/FORCE ROW LEVEL SECURITY` e políticas `user_id = auth.uid()` em todas as 14 tabelas (`audit_logs` e `sync_mutations` append-only).
3. [`20261204235003_triggers_and_sync_functions.sql`](../supabase/migrations/20261204235003_triggers_and_sync_functions.sql) — triggers `set_updated_at()`, `enforce_owner_user_id()`, `bump_entity_revision()` e bootstrap automático `handle_new_auth_user()` em `auth.users`.

---

## 4. Estratégia de Sincronização Offline-First (`offline-sync.js`)

- **Fila persistente isolada por `userId`:** toda operação offline gera `mutationId` estável + `payloadHash` e fica gravada em `localStorage`.
- **Exclusões por Tombstone:** exclusões enviam `deleted_at` (soft-delete) para propagar remoções sem ressuscitar registros antigos.
- **Retry com Backoff Exponencial:** `1s → 2s → 4s → 8s → 16s` (máx. 60s, até 5 tentativas); falhas parciais isolam apenas o item com erro sem bloquear os demais nem apagar dados locais.
- **Resolução Explícita de Conflitos Financeiros (Sem Blind LWW):** para `rides`, `fixed_expenses`, `fuel_entries`, `maintenance_entries`, `cashflow_entries` e `vehicles`, se `remote.revision > mutation.baseRevision` com conteúdo divergente, a sobrescrita é bloqueada, o estado passa para **`Conflito pendente`** e o usuário escolhe explicitamente entre `Manter Local`, `Aceitar Remoto` ou mesclagem manual.

---

## 5. Transição do Backend Atual (`backend/` — Item B8)

- `backend/server.js`, `backend/store.js` e `src/infrastructure/sync-client.js` foram auditados e mantidos intactos durante a transição para preservar compatibilidade e os testes de regressão existentes (`tests/backend_sync.test.js`).
- Na UI, a seção do backend próprio foi claramente separada como **Transição / Auto-hospedado**, evitando concorrência ambígua com o provedor oficial **Supabase Cloud**. A remoção definitiva de `backend/` só deve ocorrer após validação em produção de um projeto Supabase real.

---

## 6. Guia de Configuração do Projeto Supabase Real

1. Crie um projeto no [Supabase Dashboard](https://supabase.com/dashboard).
2. Copie `.env.example` para `.env` (nunca versione `.env`) e preencha:
   - `SUPABASE_URL` (Settings → API → Project URL)
   - `SUPABASE_PUBLISHABLE_KEY` (Settings → API → Publishable / `anon` public key — **nunca** `service_role`)
3. Aplique as migrações na ordem:
   ```bash
   supabase link --project-ref SEU_PROJECT_REF
   supabase db push
   ```
   *(Ou execute os 3 arquivos de `supabase/migrations/` em ordem no SQL Editor do Supabase Dashboard).*
4. Em **Authentication → URL Configuration**, adicione `https://doc-akylis.github.io/compensa-rodar/` às Redirect URLs permitidas (necessário para recuperação de senha e confirmação de e-mail).
5. No PWA, abra **Configurações → Supabase Cloud**, informe a `SUPABASE_URL` e a `SUPABASE_PUBLISHABLE_KEY` e autentique-se na aba **Conta Nuvem**.
6. Execute a suíte automatizada:
   ```bash
   node --test tests/*.test.js
   python -B tests/e2e_browser.py
   ```

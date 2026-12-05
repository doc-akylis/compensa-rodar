# Segurança e Políticas Row Level Security (RLS) — Compensa Rodar?

> **Migração oficial:** [`supabase/migrations/20261204235002_rls_policies.sql`](../supabase/migrations/20261204235002_rls_policies.sql) e [`20261204235003_triggers_and_sync_functions.sql`](../supabase/migrations/20261204235003_triggers_and_sync_functions.sql)

---

## 1. Modelo de Defesa em Profundidade

1. **Revogação total de acesso anônimo (`anon` / `PUBLIC`):** nenhuma tabela financeira privada concede privilégio ao role `anon`.
2. **`ENABLE` + `FORCE ROW LEVEL SECURITY`** em todas as 14 tabelas com dados de usuário.
3. **Políticas explícitas por operação (`SELECT`, `INSERT`, `UPDATE`, `DELETE`)** para `authenticated` impondo `USING (user_id = auth.uid())` e `WITH CHECK (user_id = auth.uid())`.
4. **Não-confiança no `user_id` do cliente:** trigger `BEFORE INSERT OR UPDATE` (`public.enforce_owner_user_id()`) valida e força `NEW.user_id := auth.uid()` na inserção (lançando erro `42501` se o payload tentar falsificar outro `user_id`) e bloqueia alteração de `user_id` em `UPDATE`.
5. **Chaves estrangeiras compostas por tenant:** `FOREIGN KEY (user_id, vehicle_id) REFERENCES public.vehicles(user_id, id)` impede que um usuário referencie entidades pertencentes a outro usuário.
6. **Imutabilidade de auditoria:** `public.audit_logs` e `public.sync_mutations` concedem apenas `SELECT` e `INSERT` a `authenticated` (sem políticas de `UPDATE` ou `DELETE`).
7. **Bloqueio de `service_role` e chaves secretas no frontend:**
   - Somente a `SUPABASE_PUBLISHABLE_KEY` (ou `anon` public key) pode ser configurada no cliente;
   - `validarConfigSupabase()` inspeciona prefixos (`sb_secret_*`) e decodifica o payload JWT em JavaScript puro para bloquear qualquer token com `"role": "service_role"`;
   - `.gitignore` bloqueia `.env` e `.env.*`; o repositório contém apenas `.env.example` sem segredos.

---

## 2. Matriz de Políticas por Tabela

| Tabela | `anon` | `SELECT` (`authenticated`) | `INSERT` (`authenticated`) | `UPDATE` (`authenticated`) | `DELETE` (`authenticated`) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `profiles`, `user_settings`, `vehicles`, `fixed_expenses`, `rides`, `offers`, `fuel_entries`, `maintenance_entries`, `cashflow_entries`, `financial_goals`, `work_sessions`, `location_entries` | Negado | `user_id = auth.uid()` | `user_id = auth.uid()` + trigger | `user_id = auth.uid()` (USING + CHECK) | `user_id = auth.uid()` |
| `audit_logs`, `sync_mutations` | Negado | `user_id = auth.uid()` | `user_id = auth.uid()` + trigger | Negado (append-only) | Negado (append-only) |

---

## 3. Testes de Isolamento Executados e Limitação Remota

Em [`tests/supabase_integration.test.js`](../tests/supabase_integration.test.js) (testes 1, 2 e 3):
- Auditoria estática das migrations confirmando `FORCE ROW LEVEL SECURITY`, `REVOKE FROM PUBLIC, anon`, `user_id = auth.uid()` e triggers em 100% das 14 tabelas;
- Simulação comportamental de RLS com **Usuário A**, **Usuário B** e **Anônimo (`anon`)** validando bloqueio de leitura cruzada, alteração cruzada, exclusão cruzada, falsificação de `user_id`, acesso anônimo e mutação em `audit_logs`;
- Varredura de segurança no bundle frontend confirmando zero chaves secretas ou JWTs fixos.

> **Limitação documentada:** Como não há credenciais de um projeto Supabase remoto nem daemon Docker PostgreSQL em execução neste ambiente (`DOCKER_DAEMON_UP=False`, `SUPABASE_URL_SET=False`), os testes acima validam o DDL SQL e o comportamento RLS localmente em simulador estrito. **Antes de entrar em produção na nuvem, execute um teste equivalente com dois usuários reais contra a instância PostgreSQL do seu projeto Supabase após rodar `supabase db push`.**

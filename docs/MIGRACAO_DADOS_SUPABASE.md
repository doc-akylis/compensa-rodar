# Estratégia de Migração Controlada de Dados Locais para o Supabase

> **Módulo:** [`src/infrastructure/supabase-migration.js`](../src/infrastructure/supabase-migration.js)  
> **UI:** Modal `#modal-migracao-supabase` em Configurações → Supabase Cloud → *Importar p/ Nuvem*

---

## 1. Princípios Obrigatórios de Segurança

1. **Separação estrita de identidades:** um Perfil Local (`modoConta: 'local'`) **nunca** é confundido com uma Conta Supabase (`modoConta: 'supabase'`).
2. **Proibição de auto-migração por e-mail:** mesmo que um perfil local possua o mesmo endereço de e-mail de uma conta Supabase recém-autenticada, o sistema **não** mescla nem envia dados automaticamente.
3. **Autorização explícita:** a importação só ocorre após autenticação Supabase confirmada, apresentação do resumo quantitativo e marcação explícita do termo de consentimento.

---

## 2. Fluxo em 10 Etapas Auditadas

1. **Verificação de autenticação:** exige `supabaseSession.user.id` válido e não expirado.
2. **Validação de integridade:** valida o estado local via `validarIntegridadeDadosUsuario()` (ou `validarBackup()` para arquivos JSON v1/v2/v3).
3. **Backup local pré-migração automático:** grava uma cópia imutável de segurança em `localStorage` (`compensa_rodar_pre_cloud_backup_v1::<localUserId>::<timestamp>`) antes de qualquer envio.
4. **Mapeamento determinístico para PostgreSQL:** converte valores monetários para centavos inteiros (`BIGINT`), preserva IDs locais (`veh_*`, `ride_*`, `fuel_*`, `mnt_*`, `cx_*`) e gera `planoId` determinístico baseado no checksum do pacote.
5. **Resumo transparente:** exibe ao motorista exatamente quantos veículos, despesas fixas, corridas, ofertas, abastecimentos, manutenções, lançamentos de caixa e metas serão enviados.
6. **Autorização explícita:** `executarMigracaoLocalParaSupabase` bloqueia a operação se `autorizacaoExplicita !== true`.
7. **Envio ordenado por dependências de FK:** `vehicles → user_settings → fixed_expenses → rides → offers → fuel_entries → maintenance_entries → cashflow_entries → financial_goals → location_entries → audit_logs`.
8. **Idempotência garantida:** verifica e registra `planoId` em `public.sync_mutations`; reimportações repetidas usam `upsert` sobre `(user_id, id)` sem duplicar registros.
9. **Verificação pós-importação:** consulta contagens remotas por tabela e compara com as contagens enviadas; divergências abortam a marcação de conclusão.
10. **Preservação local em falhas:** qualquer erro de rede/permissão retorna `{ ok: false, concluida: false, dadosLocaisPreservados: true }` mantendo 100% dos dados locais intactos.

---

## 3. Cobertura de Testes

Validado em [`tests/supabase_integration.test.js`](../tests/supabase_integration.test.js) (teste 6):
- Bloqueio sem sessão Supabase;
- Bloqueio sem autorização explícita;
- Criação do backup local pré-migração;
- Simulação de falha remota na tabela `maintenance_entries` confirmando `concluida === false` e preservação integral dos dados locais;
- Importação completa v3 com preservação exata de IDs e verificação de contagens;
- Reimportação repetida confirmando idempotência (`idempotente === true`, zero duplicidade);
- Importação retrocompatível de backup legado `v1`.

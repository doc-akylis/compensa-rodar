# ADR-003: Persistência Local Schema v3, Migrações Idempotentes e Backend Opcional

- **Status:** Aceito e implementado
- **Data:** 2026-12-04
- **Contexto:** O GitHub Pages serve apenas arquivos estáticos, portanto o modo padrão da plataforma deve permanecer 100% local e offline-first. Contudo, a evolução da plataforma requer novas coleções isoladas por usuário (frota multi-veículos, abastecimentos, manutenções, livro-caixa, ofertas, metas multi-período, localizações, auditoria), migração segura de v1/v2 e caminho real para backup/sincronização remota opcional.
- **Decisão:**
  1. Evoluir a persistência local em `src/infrastructure/storage-v3.js` mantendo isolamento por `userId`, transações com snapshot e rollback atômico (`executarTransacaoStorage`), migração idempotente `v1/v2 -> v3` com snapshot pré-migração (`BACKUP_PRE_V3`), e backup JSON v3 com checksum FNV-1a-32 retrocompatível com backups v1 e v2.
  2. Implementar backend HTTP opcional em Node.js puro (`backend/server.js`, `backend/store.js`) com hash de senha `crypto.scryptSync` + `timingSafeEqual`, tokens HMAC-SHA256 com revogação no logout, isolamento estrito pelo `token.sub`, sincronização idempotente (`X-Idempotency-Key` / `mutationId`) e detecção explícita de conflitos.
  3. Implementar `src/infrastructure/sync-client.js` impondo HTTPS em produção (HTTP apenas em `localhost`/`127.0.0.1`) e mantendo o modo local intacto quando o servidor remoto não estiver configurado ou estiver offline.
- **Consequências:**
  - *Positivas:* Nenhuma perda de dados na evolução de usuários antigos; sincronização remota validada ponta a ponta via HTTP local; ausência total de segredos ou senhas em texto puro no frontend ou no repositório.
  - *Limitação documentada:* O deploy em nuvem do backend opcional (com TLS e banco gerenciado) depende de infraestrutura externa fora do GitHub Pages.

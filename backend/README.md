# Compensa Rodar? — Backend Opcional de Contas e Sincronização

O PWA hospedado no **GitHub Pages** opera integralmente em modo local offline-first (`localStorage` + backup JSON v3). Como o GitHub Pages é hospedagem estática, este diretório fornece um backend HTTP modular em Node.js puro (zero dependências externas) para quem desejar ativar contas autenticadas, backup remoto e sincronização multi-dispositivo em infraestrutura própria.

## Recursos Implementados

- Autenticação segura com `crypto.scryptSync` + salt aleatório por usuário + `timingSafeEqual` (senhas nunca salvas em texto puro).
- Tokens Bearer assinados com HMAC-SHA256 (`HS256`) com expiração e revogação (`POST /api/auth/logout`).
- Isolamento estrito por usuário (`token.sub`): nenhum usuário acessa dados de outro perfil.
- Sincronização idempotente (`POST /api/sync` com header `X-Idempotency-Key` / `mutationId`) e mesclagem sem duplicação de entidades, retornando lista explícita de conflitos resolvidos.
- Migração versionada de banco (`VERSAO_DB_BACKEND = 1`).

## Execução Local

```powershell
$env:COMPENSA_AUTH_SECRET = "defina-um-segredo-forte-aqui"
$env:COMPENSA_CORS_ORIGIN = "https://doc-akylis.github.io"
node backend/server.js
```

> **Nota de Infraestrutura e Transição (B8):** o provedor oficial principal de autenticação e nuvem do projeto passou a ser **Supabase Auth + PostgreSQL com RLS** (ver [docs/ARQUITETURA_SUPABASE.md](../docs/ARQUITETURA_SUPABASE.md) e `supabase/migrations/`). Este diretório `backend/` e `src/infrastructure/sync-client.js` permanecem preservados em modo de transição/compatibilidade local auto-hospedada enquanto a instância remota Supabase não estiver provisionada em produção, evitando remoção prematura e mantendo todos os testes de regressão operacionais.

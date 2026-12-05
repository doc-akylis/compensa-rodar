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

> **Nota de Infraestrutura:** o backend está implementado e coberto por testes HTTP automatizados (`tests/backend_sync.test.js`), mas **não é hospedado no GitHub Pages** — requer provisionamento em VPS, Render, Railway, Cloud Run ou servidor próprio com HTTPS para uso em produção.

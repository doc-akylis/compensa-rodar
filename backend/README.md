# Compensa Rodar? — Backend Próprio Opcional (Legado / Transição)

> **Status Arquitetural:** **OPCIONAL / LEGADO DE TRANSIÇÃO** — o modo padrão do **Compensa Rodar?** é **100% local offline** (`localStorage` + Backup JSON v3), e a camada oficial de nuvem opcional é **Supabase Auth + PostgreSQL com RLS** ([docs/ARQUITETURA_SUPABASE.md](../docs/ARQUITETURA_SUPABASE.md)). Este servidor Node.js permanece preservado, auditado e fora do fluxo obrigatório da interface (recolhido em *Perfil → Configurações Avançadas*).

## Recursos Auditados e Endurecidos

- **Autenticação segura:** `crypto.scryptSync` + salt aleatório por usuário + `crypto.timingSafeEqual`, proteção contra timing oracle em e-mail inexistente, validação estrita de e-mail e limite máximo de 128 caracteres na senha.
- **Tokens HMAC-SHA256 (`HS256`):** validação explícita de `header.alg`/`typ`, presença de `jti`, expiração automática e revogação imediata no logout com limpeza periódica de tokens expirados.
- **Proteção HTTP e concorrência:** headers `Cache-Control: no-store`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, rate limiting por IP em `/api/auth/*` (`429`) e escrita atômica em disco com arquivos temporários únicos (`UUID`) para suportar requisições concorrentes sem colisão.
- **Isolamento e sincronização idempotente:** escopo estrito por `token.sub` e `POST /api/sync` idempotente via `X-Idempotency-Key` / `mutationId`.

## Execução Local (Opcional)

```powershell
$env:COMPENSA_AUTH_SECRET = "defina-um-segredo-forte-aqui"
$env:COMPENSA_CORS_ORIGIN = "https://doc-akylis.github.io"
node backend/server.js
```

## Testes Automatizados

```powershell
node --test tests/backend_sync.test.js
```

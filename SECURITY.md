# Política de Segurança e Privacidade — Compensa Rodar?

A segurança financeira e a privacidade dos motoristas são requisitos centrais do **Compensa Rodar?**.

---

## 1. Garantias Arquiteturais de Segurança e Privacidade

### PWA (Navegador / GitHub Pages)
- **Armazenamento local por padrão:** dados financeiros, veículos e corridas são salvos apenas no `localStorage` do dispositivo do motorista, isolados por `userId`.
- **Sem senhas locais em texto puro:** perfis locais não coletam nem armazenam senhas (`auth.js`). O modo local não substitui autenticação de servidor caso outra pessoa tenha acesso físico ao aparelho.
- **Proteção do Service Worker (`sw.js`):** o cache offline (`compensa-rodar-cache-v6`) ignora explicitamente rotas privadas (`/api/`, `/auth/`, `/rest/v1/`, `/storage/v1/`, `/realtime/`), requisições com cabeçalhos `Authorization`/`apikey` e respostas `Cache-Control: no-store` ou `private`.
- **Exportação CSV segura:** neutralização contra *CSV Formula Injection* (`=`, `+`, `-`, `@`) nos relatórios exportados.

### Supabase (Camada de Nuvem Opcional)
- **RLS obrigatório:** todas as 14 tabelas das migrações em `supabase/migrations/` utilizam `REVOKE ALL FROM PUBLIC, anon`, `ENABLE/FORCE ROW LEVEL SECURITY`, políticas `user_id = auth.uid()` e trigger `enforce_owner_user_id()` no banco ([`docs/SEGURANCA_RLS.md`](./docs/SEGURANCA_RLS.md)).
- **Bloqueio de chaves privadas no frontend:** somente `SUPABASE_PUBLISHABLE_KEY` (chave pública) é aceita no cliente; `validarConfigSupabase()` rejeita prefixos `sb_secret_*` e payloads JWT com `"role": "service_role"`.
- **Sem auto-migração silenciosa:** perfis locais nunca são mesclados automaticamente a contas Supabase apenas por coincidência de e-mail ([`docs/MIGRACAO_DADOS_SUPABASE.md`](./docs/MIGRACAO_DADOS_SUPABASE.md)).

### Android Companion (`android-companion/`)
- **Operação 100% offline:** o `AndroidManifest.xml` remove explicitamente `INTERNET` e `ACCESS_NETWORK_STATE` (`tools:node="remove"`), impedindo tráfego de rede no processo do aplicativo.
- **Sem `AccessibilityService` e sem contorno de `FLAG_SECURE`:** a leitura usa exclusivamente a API oficial `MediaProjection` com consentimento explícito e notificação persistente (*Foreground Service*).
- **Zero retenção de imagens ou logs sensíveis:** frames são descartados em memória após o OCR local (ML Kit on-device) e nenhum conteúdo de tela é salvo ou registrado em log.

### Backend Próprio (Legado / Opcional em `backend/`)
- Mantido apenas como transição opcional fora do fluxo padrão, utilizando `crypto.scryptSync` + `timingSafeEqual`, tokens `HMAC-SHA256` revogáveis no logout, rate limiting (`429`) e headers defensivos (`no-store`, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`).

---

## 2. Boas Práticas para Desenvolvedores e Operadores

- Nunca versione arquivos `.env`, tokens, dumps de banco ou `service_role` keys (use `.env.example` apenas com placeholders fictícios).
- Caso ative o Supabase em produção, execute as migrações de `supabase/migrations/` na ordem correta e valide o isolamento RLS com dois usuários reais antes de abrir para terceiros.
- Exporte backups JSON regularmente quando utilizar o PWA exclusivamente em modo local.

---

## 3. Como Reportar uma Vulnerabilidade

Se encontrar uma falha de segurança (por exemplo, vazamento de dados entre perfis, bypass de RLS, XSS, injeção em CSV/deep link ou regressão de permissão no Android):

1. **Não divulgue publicamente** detalhes exploráveis em issues abertas antes da correção.
2. Utilize o canal privado de **Security Advisories** do repositório no GitHub (`Security → Report a vulnerability`), caso habilitado, ou entre em contato diretamente com o mantenedor do repositório `doc-akylis/compensa-rodar`.
3. Inclua passos mínimos de reprodução, arquivo/módulo afetado e impacto observado.

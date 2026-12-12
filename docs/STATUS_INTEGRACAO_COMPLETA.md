# Status da Integração Arquitetural Completa — Compensa Rodar?

> **Nota de Vigência:** Este documento registra o marco histórico da integração arquitetural v3. Para o estado consolidado atual da versão final **v1.0.0** (incluindo auditoria financeira independente, simplificação mobile-first, PWA instalável v6, leitura contínua Android v1.0.0 e Supabase opcional), consulte **[STATUS_FINAL_PRODUTO.md](./STATUS_FINAL_PRODUTO.md)**.
>
> **Branch:** `main`
> **Baseline anterior:** `447afbf2b8fa8352ca12f626e863b8200697cde1` (`feat: finalize pitch-ready dashboard and Android offer capture`)
> **Aplicação publicada:** https://doc-akylis.github.io/compensa-rodar/

---

## 1. Resumo Arquitetural

A plataforma foi evoluída de forma incremental sobre a baseline validada das Etapas 1–3, introduzindo um monólito modular em 4 camadas sob `src/` sem descartar ou reescrever módulos aprovados:

- **Domain Layer (`src/domain/`):** `money.js`, `entities.js`, `financial-engine.js`, `fuel.js`, `maintenance.js`, `cashflow.js`, `goals.js`, `reports.js`, `maps.js`, `assistant.js`.
- **Infrastructure Layer (`src/infrastructure/` e `backend/`):** `storage-v3.js`, `platform-adapters.js`, `sync-client.js`, `backend/store.js`, `backend/server.js`.
- **Application Layer (`src/application/`):** `platform-service.js` (casos de uso transacionais atômicos).
- **Presentation Layer (`src/presentation/` e raiz PWA):** `platform-ui.js`, `index.html`, `app.js`, `calculator.js`, `dashboard.js`, `auth.js`, `storage.js`, `assets/icons.js`, `assets/tailwind.css`, `sw.js` (`compensa-rodar-cache-v4`).
- **ADRs documentados:** [ADR-001](./adr/ADR-001-arquitetura-modular-monolitica-pwa.md), [ADR-002](./adr/ADR-002-precisao-monetaria-e-fonte-unica-contabil.md), [ADR-003](./adr/ADR-003-persistencia-v3-migracoes-e-sync-opcional.md), [ADR-004](./adr/ADR-004-privacidade-mapas-ia-plataformas-e-android.md).

---

## 2. Classificação Honesta por Módulo

| Módulo | Status | Evidências / Observações |
| :--- | :--- | :--- |
| **Motor Financeiro Único & Centavos (`money.js`, `calculator.js`, `financial-engine.js`)** | `IMPLEMENTADO E TESTADO` | Precisão `HALF_UP`, taxas por plataforma, depreciação/km, margem %, ponto de equilíbrio; 20 testes legados + testes v3 + fluxo 13 etapas aprovados. |
| **Dashboard Financeiro & Analytics (`analytics.js`, `dashboard.js`)** | `IMPLEMENTADO E TESTADO` | Períodos, comparativos, gráficos SVG offline, metas, panorama v3 consolidado; 19 testes Node + E2E Chrome aprovados. |
| **Ciclo de Vida de Corridas e Ofertas (`entities.js`, `calculator.js`, `dashboard.js`)** | `IMPLEMENTADO E TESTADO` | Transições explícitas (`ofertada → aceita/recusada`, `aceita → concluida/cancelada`), histórico de ofertas, sincronização automática no caixa. |
| **Abastecimento (`src/domain/fuel.js`, `platform-service.js`)** | `IMPLEMENTADO E TESTADO` | Consumo real entre tanques cheios com parciais, rejeição de regressão de hodômetro e outliers (`<2` ou `>45 km/L`), sincronização com veículo e caixa. |
| **Multi-Veículos e Manutenção (`src/domain/maintenance.js`)** | `IMPLEMENTADO E TESTADO` | Troca de veículo ativo, 10 categorias, alertas preventivos por data (`≤15d`) e hodômetro (`≤500 km`), sincronização no caixa. |
| **Fluxo de Caixa & Custos Fixos (`expenses.js`, `src/domain/cashflow.js`)** | `IMPLEMENTADO E TESTADO` | Rateios Diário/KM/Hora, separação operacional vs. pessoal, bloqueio de duplicidade contábil e de exclusão fora da entidade de origem. |
| **Metas Multi-Período e Projeções (`src/domain/goals.js`)** | `IMPLEMENTADO E TESTADO` | Horizontes diário, semanal e mensal (faturamento, lucro, horas, km, economia) com projeções marcadas `ehEstimativa: true`. |
| **Relatórios Combináveis, CSV Seguro e Importação (`reports.js`, `platform-adapters.js`)** | `IMPLEMENTADO E TESTADO` | Filtros combinados, neutralização de CSV Formula Injection (`= + - @`), download verificado em Chrome sem colisão global, importação CSV idempotente. |
| **Mapas & Análise Regional (`src/domain/maps.js`)** | `IMPLEMENTADO E TESTADO` | Provedor SVG offline padrão + contrato substituível (`registrarProvedorMapa`), bloqueio de GPS sem consentimento explícito. |
| **Assistente Financeiro Local (`src/domain/assistant.js`)** | `IMPLEMENTADO E TESTADO` | Diagnóstico e Q&A determinísticos 100% offline + contrato de provedor externo com bloqueio sem consentimento e remoção de PII. |
| **Persistência v3, Migrações e Backup JSON v3 (`storage.js`, `storage-v3.js`)** | `IMPLEMENTADO E TESTADO` | Migração idempotente `v1/v2 → v3` com snapshot prévio, rollback atômico em `QuotaExceededError`, backup v3 com FNV-1a-32 retrocompatível com v1/v2. |
| **PWA Offline-First e Service Worker v4 (`sw.js`, `assets/tailwind.css`, `assets/icons.js`)** | `IMPLEMENTADO E TESTADO` | Cache `compensa-rodar-cache-v4` com 29 arquivos essenciais locais, limpeza de caches antigos (`v1`–`v3`), 0 CDNs externos, validado offline no Chrome. |
| **Backend Opcional e SyncClient (`backend/`, `sync-client.js`)** | `IMPLEMENTADO COM VALIDAÇÃO PENDENTE` | Implementado e validado via HTTP real local (scrypt, HMAC-SHA256, revogação, isolamento entre usuários, `X-Idempotency-Key`, conflitos). Provisionamento/deploy em servidor de produção externo com HTTPS depende de infraestrutura fora do GitHub Pages. |
| **Android Companion OCR (`android-companion/`)** | `IMPLEMENTADO COM VALIDAÇÃO PENDENTE` | Evoluído com histórico de sessão em memória (15 itens), reabertura, erro sanitizado, correção de ordenação de tempos no parser (`1h20` vs `5 min`); 16/16 testes JUnit aprovados, APK debug compilado (48,23 MB) e manifesto mesclado sem `INTERNET`/`ACCESS_NETWORK_STATE`/`BIND_ACCESSIBILITY_SERVICE`. Validação ao vivo em aparelho físico Android com Uber/99 pendente de hardware. |
| **Integração Oficial API Uber / 99 / InDrive** | `BLOQUEADO POR DEPENDÊNCIA EXTERNA` | Nenhuma das plataformas oferece API pública self-service de leitura de ofertas/ganhos para motoristas individuais. Documentado com transparência na UI; canais legítimos ativos: manual, OCR Android e CSV idempotente. |

---

## 3. Revisão de Segurança e Ameaças

- **Sem senhas em texto puro:** Perfis locais no PWA não armazenam senhas (`auth.js`, backups v2/v3 auditados). No backend opcional (`backend/store.js`), senhas usam `crypto.scryptSync` com sal aleatório por usuário e verificação `crypto.timingSafeEqual`.
- **Isolamento de dados:** Storage v2/v3 isolado por `userId`; backend autentica rotas exclusivamente pelo `token.sub` validado via HMAC-SHA256 e revoga tokens no logout.
- **Proteção contra injeção:** Escapamento HTML consistente (`escaparHTML` / `escUI`) e sanitização contra CSV Formula Injection (`sanitizarCelulaCSV`).
- **Privacidade:** GPS bloqueado sem `consentimentoGeolocalizacao`; IA externa bloqueada sem `consentimentoIAExterna` e com remoção de `usuario`/`email`; Android Companion sem permissão de internet nem acessibilidade.
- **Transporte seguro:** `SyncClient.validarUrlBackendSegura()` exige `https:` em produção e permite `http:` apenas em `localhost`/`127.0.0.1`.
- **Higiene de repositório:** `.gitignore` bloqueia `.env`, `.env.*`, `backend/data/`, `local.properties`, `.gradle/`, `build/` e `*.apk`.

---

## 4. Resumo das Validações Executadas

- **Sintaxe JS (`node --check`):** 35/35 arquivos `.js` aprovados (0 erros).
- **Suíte Node (`node --test tests/*.test.js`):** 63/63 testes aprovados em 8 suítes (0 falhas), incluindo fluxo ponta a ponta completo de 13 etapas, auditoria estática HTML/JS/ícones/SW v4 e testes HTTP reais do backend opcional + `SyncClient`.
- **E2E Navegador Real (`python -B tests/e2e_browser.py`):** Aprovado no Chrome headless (mobile 390px + desktop 1280px, acessibilidade de labels e modais, 0 overflow horizontal, fluxo v1–v3 completo, CSV consolidado, backup v3, SW v4 offline, deep link `?oferta=`, 0 erros de console e 0 exceções).
- **Android Companion (`gradlew testDebugUnitTest assembleDebug`):** `BUILD SUCCESSFUL`, 16/16 testes JUnit aprovados (0 falhas), `app-debug.apk` gerado (48,23 MB) e manifesto mesclado auditado sem permissões de rede ou acessibilidade.

---

## 5. Limitações e Bloqueios Externos Documentados

1. **APIs oficiais de Uber, 99 e InDrive:** Bloqueadas por ausência de API pública para motoristas individuais (não utilizamos scraping nem engenharia reversa).
2. **Dispositivo Android físico:** A captura `MediaProjection` + OCR sobre telas reais de apps de corrida em OEMs específicos requer teste presencial em aparelho físico.
3. **Hospedagem em nuvem do backend opcional:** O servidor Node.js opcional está pronto e validado localmente, mas não há infraestrutura de nuvem provisionada no escopo deste repositório estático (GitHub Pages permanece 100% funcional em modo local offline).

---

## 6. Veredito Técnico

**`INTEGRAÇÃO IMPLEMENTADA COM VALIDAÇÕES PENDENTES`** — Todos os módulos planejados estão implementados, integrados em arquitetura modular coerente e aprovados em testes automatizados (Node, HTTP backend, Chrome E2E e JUnit/APK Android), permanecendo pendentes exclusivamente validações dependentes de hardware/infraestrutura externa (dispositivo Android físico, hospedagem de nuvem opcional e bloqueio externo das APIs oficiais de Uber/99/InDrive).

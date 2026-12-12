# Auditoria Técnica dos Módulos JavaScript da Raiz

Este documento registra o papel real de cada arquivo JavaScript mantido na raiz do repositório, sua relação com a camada `src/` e os resultados da auditoria estática realizada na etapa de organização do repositório.

> **Decisão técnica:** todos os 7 arquivos abaixo são carregados diretamente por [`index.html`](../../index.html), armazenados em precache pelo Service Worker [`sw.js`](../../sw.js) (`compensa-rodar-cache-v6`) e cobertos pelas suítes de testes. Mantê-los na raiz preserva 100% da compatibilidade com o GitHub Pages, caminhos relativos e cache offline sem introduzir risco de regressão.

---

## 1. Inventário e Classificação dos Módulos da Raiz

| Arquivo | Linhas | Funções top-level | Classificação | Papel Atual e Relação com `src/` |
| :--- | :---: | :---: | :--- | :--- |
| [`storage.js`](../../storage.js) | 1.662 | 48 | **Ativo (núcleo + compatibilidade v1/v2)** | Primitivas de `localStorage` isolado por `userId`, migrações idempotentes v1→v2, parser BR/US (`parseNumeroBR`), formatação BRL, checksum `FNV-1a-32` e backup base. Estendido (não substituído) por `src/infrastructure/storage-v3.js`. |
| [`auth.js`](../../auth.js) | 676 | 20 | **Ativo (estendido por `supabase-auth.js`)** | Gestão de perfis locais sem senha em texto puro, `AuthProviderLocal`, remoção de senhas legadas e gatilho da migração v3 (`executarMigracaoV3`) e logout Supabase opcional (`sairContaSupabase`). |
| [`expenses.js`](../../expenses.js) | 512 | 10 | **Ativo (integrado a `money.js`)** | Cadastro/remoção de despesas fixas mensais e cálculo dos três modelos exclusivos de rateio (`diario`, `por_km`, `por_hora`), utilizando aritmética em centavos de `src/domain/money.js`. |
| [`calculator.js`](../../calculator.js) | 1.677 | 22 | **Ativo (fonte única do simulador)** | Motor de viabilidade de oferta (`calcularViabilidadeCorrida`), fechamento realizado (`calcularResultadoRealizado`), custos/km (`calcularCustosPorKm`) e recepção de deep link Android (`?oferta=...`). Consumido diretamente por `src/domain/financial-engine.js` e `src/application/platform-service.js`. |
| [`analytics.js`](../../analytics.js) | 1.171 | 19 | **Ativo (fonte única de agregações)** | Filtros de período em horário local, agregação financeira/produtividade, comparativo de períodos, ranking por plataforma e geração de gráficos SVG nativos. Consumido por `src/domain/financial-engine.js`, `src/domain/goals.js` e `src/domain/reports.js`. |
| [`dashboard.js`](../../dashboard.js) | 1.689 | 33 | **Ativo (UI principal + ciclo de vida)** | Renderização do Dashboard/Resumo, modais de conclusão e cancelamento de corridas e exportação CSV. Sincroniza lançamentos no livro-caixa via `src/application/platform-service.js` e atualiza a UI v3 via `src/presentation/platform-ui.js`. |
| [`app.js`](../../app.js) | 727 | 16 | **Ativo (orquestrador do PWA)** | Inicialização geral do PWA, navegação, registro do Service Worker `v6`, indicador offline, banner de instalação (`pwa-install.js`), captura experimental de tela (`screen-share-capture.js`), onboarding e ligação dos listeners de autenticação/sincronização Supabase. |

---

## 2. Resultados da Auditoria Estática

1. **Arquivos efetivamente utilizados:** **7 de 7** (`100%` ativos em runtime no navegador e nos testes). Nenhum arquivo JavaScript da raiz é obsoleto ou órfão.
2. **Compatibilidade histórica:** `storage.js` e `auth.js` concentram a retrocompatibilidade com schemas/backups `v1` e `v2` e limpeza de dados legados, sendo invocados por `src/infrastructure/storage-v3.js` e `src/infrastructure/supabase-migration.js`.
3. **Extensão parcial por `src/`:** nenhum módulo da raiz foi descartado; em vez de duplicar regras, `src/domain/*` e `src/infrastructure/*` compõem diretamente sobre `storage.js`, `calculator.js` e `analytics.js` (ver [`ADR-001`](../adr/ADR-001-arquitetura-modular-monolitica-pwa.md)).
4. **Código duplicado:** **0 definições de função top-level duplicadas** entre os 7 arquivos da raiz e `src/`.
5. **Funções não utilizadas (código morto):** **0 funções top-level não referenciadas** nos 7 arquivos da raiz (verificação cruzada sobre `index.html`, raiz, `src/` e `tests/`).
6. **Dependências circulares (documentadas, sem risco de carregamento):**
   - Por utilizarem funções globais ligadas em tempo de execução (callbacks de eventos e refresh de tela após `DOMContentLoaded`), existem referências mútuas entre módulos de interface da raiz:
     - `auth.js ↔ app.js` e `auth.js ↔ dashboard.js`
     - `expenses.js ↔ calculator.js` e `expenses.js ↔ app.js`
     - `calculator.js ↔ dashboard.js` e `calculator.js ↔ app.js`
     - `dashboard.js ↔ app.js`
     - `src/presentation/platform-ui.js ↔` helpers de refresh na raiz (`renderizarDespesas`, `atualizarSimulacao`, `renderizarDashboard`, `mostrarSnackBar`)
   - `storage.js` permanece como base acíclica sem chamadas a outros módulos da raiz ou `src/`.
   - Como a ordem de carregamento em `index.html` e `tests/helpers.js` é fixa e essas chamadas ocorrem apenas sob interação ou inicialização concluída, manter a estrutura atual evita refatorações desnecessárias nesta etapa.
7. **Referências antigas identificadas e tratadas:**
   - **Código runtime (`index.html`, `style.css`, `*.js`):** 0 referências residuais ao template pedagógico original (`ifap` / `Meu App`) ou versões antigas de cache (`v1`–`v5`).
   - **Documentação:** referências desatualizadas a `compensa-rodar-cache-v3` (`docs/REGRAS_CALCULO_E_ESTADOS.md`) e `compensa-rodar-cache-v5` (`docs/ARQUITETURA_SUPABASE.md`) foram alinhadas para `compensa-rodar-cache-v6`; documentos de etapas anteriores foram movidos para [`docs/archive/`](../archive/).

# Histórico de Alterações (Changelog)

Este arquivo registra a evolução comprovada do **Compensa Rodar?** a partir do histórico real de commits da branch `main`.  
As versões do **PWA** e do **Android Companion** seguem versionamento explícito; tarefas de organização documental e CI são tratadas como manutenção sem incremento artificial de versão funcional.

---

## [Não lançado — Manutenção do Repositório]

### Remoções e Decisões Arquiteturais
- Remoção definitiva do módulo **Assistente Financeiro / IA** (`src/domain/assistant.js`, tela `#tela-assistente`, atalho de navegação, ícone `bot`, campos `consentimentoIAExterna`/`provedorIAAtivo` e testes exclusivos), formalizada em [`docs/adr/ADR-005-remocao-assistente-financeiro.md`](./docs/adr/ADR-005-remocao-assistente-financeiro.md) (substituindo exclusivamente a decisão 2 do `ADR-004`).

### Organização, Documentação e CI
- Reorganização da documentação oficial em [`docs/README.md`](./docs/README.md), consolidando [`docs/STATUS_FINAL_PRODUTO.md`](./docs/STATUS_FINAL_PRODUTO.md) como fonte única do estado do produto.
- Arquivamento de relatórios de etapas anteriores e do guia herdado do template inicial em `docs/archive/`.
- Extração do material administrativo de registro INPI e estado pendente de licença para [`docs/legal/REGISTRO_INPI.md`](./docs/legal/REGISTRO_INPI.md).
- Reescrita objetiva do [`README.md`](./README.md) com capturas reais e atualização de [`android-companion/README.md`](./android-companion/README.md).
- Criação dos documentos de governança e auditoria: [`CONTRIBUTING.md`](./CONTRIBUTING.md), [`SECURITY.md`](./SECURITY.md), [`CHANGELOG.md`](./CHANGELOG.md) e [`docs/architecture/MODULOS_RAIZ.md`](./docs/architecture/MODULOS_RAIZ.md).
- Alinhamento das referências de Service Worker (`compensa-rodar-cache-v6`) na documentação técnica.
- Adição da pipeline de integração contínua em [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) (sintaxe/testes Node, E2E Playwright Chromium e Android JUnit + APK debug como artefato), permissão executável em `android-companion/gradlew` e fixação de dependência em `tests/requirements-e2e.txt`.

---

## [1.0.0] — 2026-12-12

**Commit:** `ef5aeb0889ff2d1449d4243611b9b2eb1bd0c917` (`release: finalize compensa rodar application`)  
**PWA:** `v1.0.0` (`compensa-rodar-cache-v6`, Schema Local `v3`, Backup JSON `v3`)  
**Android Companion:** `v1.0.0` (`versionCode = 2`)

### Principais entregas
- Consolidação do modo local offline (`localStorage` + Backup JSON v3) como modo padrão, mantendo Supabase como integração opcional sem bloqueio de uso e reclassificando `backend/` como legado/opcional endurecido.
- Simplificação mobile-first da interface (Simulador Rápido, Resumo Financeiro com lucro líquido em destaque, acordeões para métricas avançadas, 5 abas principais + 6 ferramentas extras sem duplicação e guia de primeiro uso em 5 passos).
- Instalação PWA aprimorada pelo Chrome com ícones PNG oficiais (`192×192`, `512×512`, `maskable`, `apple-touch-icon`), screenshots reais no `manifest.json`, fluxo `beforeinstallprompt` (`src/infrastructure/pwa-install.js`) e Service Worker `compensa-rodar-cache-v6` com precache de 41 recursos locais.
- Evolução da captura contínua no Android Companion (`ContinuousCaptureProcessor` sem sobreposição de OCR via `AtomicBoolean`, throttle configurável, descarte de frames inalterados, detecção de `FLAG_SECURE`, 7 estados visíveis, confiança por campo e ação direta na notificação).
- Adição de captura experimental de tela no navegador (`src/infrastructure/screen-share-capture.js`) com colagem local de texto.

---

## Histórico de Desenvolvimento Anterior à `v1.0.0`

Os marcos abaixo antecedem a consolidação da versão `1.0.0` e correspondem aos commits registrados na branch `main`:

- **`cf24dc9` (2026-12-04) — `feat: add supabase persistence and financial audit hardening`**
  - Auditoria financeira independente em `BigInt` (`docs/AUDITORIA_FINANCEIRA.md`, `tests/financial_audit.test.js`), correções de arredondamento `HALF_UP`, snapshot `parametrosSnapshot` no fechamento, proteção contra taxas maiores que o valor bruto e validação real de calendário.
  - Integração opcional com Supabase: 3 migrações PostgreSQL em `supabase/migrations/` (`14` tabelas em `BIGINT` centavos + `FORCE ROW LEVEL SECURITY` + triggers), SDK local em `assets/vendor/supabase.min.js`, fila offline-first e migração controlada v1/v2/v3 → Supabase.
- **`3a9f429` (2026-12-04) — `feat: integrate complete driver financial management platform`**
  - Arquitetura modular em 4 camadas sob `src/` (`domain`, `application`, `infrastructure`, `presentation`) e 4 ADRs (`docs/adr/`).
  - Módulos de abastecimento, multi-veículos, manutenção preventiva, fluxo de caixa com prevenção de dupla contagem, metas multi-período, relatórios CSV seguros, mapas offline, assistente determinístico local, persistência Schema `v3` e backend HTTP próprio opcional (`backend/`).
- **`447afbf` (2026-12-03) — `feat: finalize pitch-ready dashboard and Android offer capture`**
  - Dashboard Financeiro completo (`analytics.js`, `dashboard.js`) com 9 filtros de período, indicadores de produtividade, metas diárias, comparativos históricos, desempenho por plataforma e 4 gráficos SVG nativos offline.
  - Primeira versão funcional do Android Companion (`android-companion/`) com `MediaProjection`, Foreground Service, ML Kit OCR local, parser tolerante, deduplicação e integração via deep link `?oferta=...`.
- **`c678801` (2026-12-03) — `feat: stabilize financial engine and offline PWA`**
  - Estabilização do motor financeiro (`calculator.js`, `expenses.js`), ciclo de vida completo das corridas (`recusada`, `aceita`, `concluida`, `cancelada`), persistência v2 isolada por usuário, migrações legadas, backup/restauração JSON com checksum e funcionamento offline sem CDNs (`assets/tailwind.css`, `assets/icons.js`).
- **`36e69b1` (2026-12-03) — `Prepara Compensa Rodar para Github Pages`**
  - Estrutura inicial do **Compensa Rodar?** adaptada para publicação estática no GitHub Pages.

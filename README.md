# Compensa Rodar? — Plataforma Integrada de Gestão Financeira para Motoristas

> **PWA Offline-First + Android Companion OCR + Backend Opcional de Sincronização**
>
> Plataforma modular de análise de viabilidade de corridas, gestão financeira operacional e inteligência local para motoristas de aplicativo (Uber, 99, InDrive e Particular).

---

## 1. Visão Geral e Módulos Integrados

O **Compensa Rodar?** evoluiu de uma calculadora rápida de corridas para uma plataforma unificada com arquitetura em camadas (`Presentation`, `Application`, `Domain` e `Infrastructure`), mantendo operação **100% offline-first** no GitHub Pages e fonte única de verdade contábil:

- **Perfis Locais sem Senha em Texto Puro (`auth.js`):** Isolamento completo de dados por usuário e migração automática idempotente `v1/v2 → v3`.
- **Motor Financeiro Único (`calculator.js`, `src/domain/money.js`, `src/domain/financial-engine.js`):** Precisão em centavos inteiros (`HALF_UP`), taxas independentes por plataforma, depreciação por km, margem líquida %, ponto de equilíbrio e separação explícita entre custos estimados do simulador e resultados realizados.
- **Simulador, Ofertas e Fechamento (`calculator.js`, `dashboard.js`, `src/domain/entities.js`):** Máquina de estados validada (`ofertada → aceita/recusada`, `aceita → concluida/cancelada`), histórico rastreável de ofertas e reconciliação exata no fechamento.
- **Dashboard Financeiro & Analytics (`analytics.js`, `dashboard.js`):** Filtros de período (Hoje, Ontem, 7d, 30d, Semana, Mês, Personalizado e Tudo), gráficos SVG nativos, comparação entre períodos e panorama consolidado.
- **Abastecimento Inteligente (`src/domain/fuel.js`):** Cálculo real de consumo (`km/L`) entre tanques cheios com acumulação de abastecimentos parciais, detecção de regressão de hodômetro e outliers, sincronizando preço/consumo do veículo e o livro-caixa sem duplicidade.
- **Frota Multi-Veículos e Manutenção Preventiva (`src/domain/maintenance.js`):** Suporte a múltiplos veículos, 10 categorias de manutenção e alertas automáticos por data (`≤ 15 dias`) e hodômetro (`≤ 500 km`), integrados ao fluxo de caixa.
- **Custos Fixos e Fluxo de Caixa (`expenses.js`, `src/domain/cashflow.js`):** Rateio exclusivo (Diário, Por KM ou Por Hora), separação entre receitas/despesas **operacionais** e **pessoais**, e proteção anti-duplicidade (`origemContabil + origemId`).
- **Metas Multi-Período e Projeções (`src/domain/goals.js`):** Metas diárias, semanais e mensais (faturamento, lucro, horas, km e economia) com projeções lineares transparentemente rotuladas como estimativas.
- **Relatórios Combináveis e Importação/Exportação (`src/domain/reports.js`, `src/infrastructure/platform-adapters.js`):** Filtros combinados, exportação CSV UTF-8 com proteção contra CSV Formula Injection e importação CSV idempotente.
- **Mapas & Inteligência Regional (`src/domain/maps.js`):** Visualização SVG offline padrão com contrato de provedor substituível e consentimento explícito para GPS.
- **Assistente Financeiro Local (`src/domain/assistant.js`):** Diagnósticos, alertas e Q&A determinísticos 100% offline, com contrato substituível para IA externa protegido por consentimento explícito e remoção de PII.
- **Android Companion OCR (`android-companion/`):** Captura local sob demanda (`MediaProjection` + ML Kit OCR on-device), histórico em memória de sessão, zero permissão de rede/acessibilidade e envio por deep link (`?oferta=`) ao simulador.
- **Backend Opcional de Sincronização (`backend/`, `src/infrastructure/sync-client.js`):** API HTTP Node.js zero-dependências com `scrypt`, tokens HMAC-SHA256 revogáveis, isolamento por usuário e `POST /api/sync` idempotente.

---

## 2. Aplicação Online e Documentação

- **PWA Publicado (GitHub Pages):** https://doc-akylis.github.io/compensa-rodar/
- **Regras de Cálculo e Estados:** [docs/REGRAS_CALCULO_E_ESTADOS.md](./docs/REGRAS_CALCULO_E_ESTADOS.md)
- **Auditoria Financeira Independente:** [docs/AUDITORIA_FINANCEIRA.md](./docs/AUDITORIA_FINANCEIRA.md)
- **Arquitetura Supabase & Sincronização Offline:** [docs/ARQUITETURA_SUPABASE.md](./docs/ARQUITETURA_SUPABASE.md)
- **Migração Controlada Local → Supabase:** [docs/MIGRACAO_DADOS_SUPABASE.md](./docs/MIGRACAO_DADOS_SUPABASE.md)
- **Segurança e Políticas RLS:** [docs/SEGURANCA_RLS.md](./docs/SEGURANCA_RLS.md)
- **Status Completo da Integração:** [docs/STATUS_INTEGRACAO_COMPLETA.md](./docs/STATUS_INTEGRACAO_COMPLETA.md)
- **Decisões Arquiteturais (ADRs):** [docs/adr/](./docs/adr)
- **Migrações PostgreSQL:** [supabase/migrations/](./supabase/migrations)
- **Android Companion:** [android-companion/README.md](./android-companion/README.md)
- **Backend Próprio (Transição):** [backend/README.md](./backend/README.md)

---

## 3. Estrutura de Camadas

```text
├── index.html, style.css, manifest.json, sw.js (cache v4)
├── assets/
│   ├── tailwind.css                 # Bundle local compilado (offline)
│   ├── icons.js                     # Ícones SVG locais (sem CDN)
│   └── icon.svg
├── storage.js, auth.js, expenses.js, calculator.js, analytics.js, dashboard.js, app.js
├── src/
│   ├── domain/                      # Regras puras (money, entities, financial-engine, fuel, maintenance, cashflow, goals, reports, maps, assistant)
│   ├── infrastructure/              # storage-v3, platform-adapters, sync-client
│   ├── application/                 # platform-service (casos de uso atômicos)
│   └── presentation/                # platform-ui (integração com DOM)
├── backend/                         # Servidor HTTP opcional Node.js (server.js, store.js)
├── android-companion/               # App Android Kotlin (MediaProjection + ML Kit OCR)
├── docs/                            # Especificações, ADRs e status de integração
└── tests/                           # Testes Node (unitário, integração, contrato, backend) e E2E Chrome
```

---

## 4. Como Executar Localmente e Rodar os Testes

O PWA não exige build em runtime nem dependências npm obrigatórias:

1. Clone o repositório e sirva os arquivos via HTTP local:
   ```bash
   git clone https://github.com/doc-akylis/compensa-rodar.git
   python -m http.server 4173
   ```
2. Execute a suíte completa de testes Node (requer Node.js 18+):
   ```bash
   node --test tests/*.test.js
   ```
3. Execute o E2E em navegador real (requer Python 3 + Playwright + Chrome):
   ```bash
   python -B tests/e2e_browser.py
   ```
4. (Opcional) Execute o backend local de sincronização:
   ```bash
   node backend/server.js
   ```
5. (Opcional) Execute os testes e build do Android Companion:
   ```bash
   cd android-companion && ./gradlew testDebugUnitTest assembleDebug
   ```

---

## 5. Ficha Técnica para Registro no INPI (e-Software)

| Campo | Informação |
| :--- | :--- |
| **Título do Programa** | `Compensa Rodar? — Plataforma de Gestão Financeira para Motoristas` |
| **Linguagens de Programação** | `HTML5`, `CSS3`, `JavaScript`, `Kotlin` |
| **Tipo de Programa** | `AP-01 — Aplicativo / Software de Gestão Financeira e Calculadora Mobile` |
| **Campo de Aplicação** | `AD-01 / TR-01 — Administração Financeira / Transporte de Passageiros` |
| **Autores (Nome Completo)** | `[Nome Completo do(a) Aluno(a) 1]` |
| **Turma / Instituição** | `Curso de Desenvolvimento de Apps — Instituto Federal do Amapá (IFAP)` |
| **Titularidade** | `[Nome do Titular dos Direitos — Aluno(a) ou Instituição conforme orientação da coordenação]` |
| **Data da Versão Final** | `[DD/MM/AAAA]` |
| **Algoritmo de Hash** | `SHA-512` |
| **Resumo Digital (Hash SHA-512)** | `[Cole aqui o código hexadecimal SHA-512 gerado do arquivo .zip do código-fonte]` |

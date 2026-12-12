# Compensa Rodar? — Calculadora e Gestão Financeira Offline para Motoristas

> **PWA Instalável no Chrome (100% Offline-First) • Leitor Automático Android (MediaProjection + ML Kit OCR) • Nuvem Supabase Opcional**
>
> Aplicativo mobile-first para motoristas de **Uber, 99, InDrive e Particular** avaliarem em segundos se uma corrida compensa e acompanharem lucro líquido real, custos operacionais, abastecimentos e manutenções — **sem precisar de conta online nem internet**.

---

## 1. Aplicação Publicada e Instalação Rápida

- **Endereço oficial (GitHub Pages):** https://doc-akylis.github.io/compensa-rodar/
- **Instalação direta pelo Chrome (Android e Desktop):**
  1. Acesse https://doc-akylis.github.io/compensa-rodar/ pelo Google Chrome.
  2. Toque no botão **"Instalar aplicativo"** (ou menu `⋮` → *Instalar aplicativo* / *Adicionar à tela inicial*).
  3. O app será instalado com ícones PNG oficiais (`192×192` e `512×512` `any`/`maskable`), abrirá em tela cheia (`standalone`) e funcionará offline via Service Worker (`compensa-rodar-cache-v6`).

---

## 2. Recursos Principais

- **Modo Local como Padrão (Zero Atrito):** perfis locais isolados sem senhas em texto puro, persistência atômica (`storage.js` + `storage-v3.js`), migração idempotente `v1/v2 → v3` e backup/restauração JSON com checksum `FNV-1a-32`.
- **Interface Simplificada Mobile-First:**
  - **Simulador Rápido:** valor, distância, tempo, plataforma e veredito direto (**COMPENSA**, **ATENÇÃO**, **NÃO COMPENSA**), com lucro estimado, ganho/hora e ganho/km visíveis de imediato e detalhes de custos/taxas recolhidos em seções expansíveis.
  - **Resumo Financeiro (Dashboard):** lucro líquido em destaque no topo, acompanhado de faturamento, despesas, horas trabalhadas, km rodados, média/hora e média/km; metas, gráficos SVG nativos, comparações e produtividade detalhada recolhidos em acordeões limpos.
  - **Finanças, Veículo e Ferramentas Extras:** custos fixos (rateio Diário, Por KM ou Por Hora), fluxo de caixa operacional vs. pessoal, abastecimento com cálculo real entre tanques cheios, multi-veículos, manutenção preventiva com alertas, metas, relatórios CSV, mapas offline e assistente local.
- **Motor Financeiro Auditado (`src/domain/money.js`, `calculator.js`, `src/domain/financial-engine.js`):** centavos inteiros `BigInt`/`HALF_UP` sem deriva de ponto flutuante, snapshot histórico no fechamento e separação contábil anti-dupla contagem.
- **Android Companion (`android-companion/` v1.0.0):** captura contínua autorizada via `MediaProjection` + `Foreground Service` + ML Kit OCR 100% local (sem permissão `INTERNET` e sem `AccessibilityService`), `ContinuousCaptureProcessor` sem sobreposição de OCR, descarte de frames ocupados/inalterados, detecção de `FLAG_SECURE`, 7 estados visíveis, confiança por campo, separação entre distância até embarque/viagem/total e deep link direto para o simulador.
- **Captura Experimental no Navegador (`src/infrastructure/screen-share-capture.js`):** compartilhamento explícito via `getDisplayMedia` (desktop/navegadores compatíveis) + parser local de texto de oferta, mantendo o Android Companion como canal principal no celular.
- **Supabase Opcional (`supabase/migrations/`, `src/infrastructure/supabase-*.js`, `offline-sync.js`):** migrações PostgreSQL em centavos `BIGINT`, RLS forçado em 14 tabelas, SDK oficial empacotado localmente (`assets/vendor/supabase.min.js`), fila offline-first e migração controlada — permanece **desabilitado por padrão** até o usuário configurar `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`.
- **Backend Próprio (Legado / Opcional em `backend/`):** servidor Node.js zero-dependências endurecido (scrypt, HMAC-SHA256, rate limit, escrita atômica concorrente), mantido apenas para compatibilidade e fora do fluxo obrigatório.

---

## 3. Documentação Oficial

- **Status Final do Produto (Guia Completo e Pendências Honestas):** [docs/STATUS_FINAL_PRODUTO.md](./docs/STATUS_FINAL_PRODUTO.md)
- **Regras de Cálculo e Estados:** [docs/REGRAS_CALCULO_E_ESTADOS.md](./docs/REGRAS_CALCULO_E_ESTADOS.md)
- **Auditoria Financeira Independente:** [docs/AUDITORIA_FINANCEIRA.md](./docs/AUDITORIA_FINANCEIRA.md)
- **Arquitetura Supabase & Sincronização Offline:** [docs/ARQUITETURA_SUPABASE.md](./docs/ARQUITETURA_SUPABASE.md)
- **Migração Controlada Local → Supabase:** [docs/MIGRACAO_DADOS_SUPABASE.md](./docs/MIGRACAO_DADOS_SUPABASE.md)
- **Segurança e Políticas RLS:** [docs/SEGURANCA_RLS.md](./docs/SEGURANCA_RLS.md)
- **Decisões Arquiteturais (ADRs):** [docs/adr/](./docs/adr)
- **Android Companion (Captura Contínua e Build APK):** [android-companion/README.md](./android-companion/README.md)
- **Backend Próprio (Legado / Opcional):** [backend/README.md](./backend/README.md)

---

## 4. Estrutura do Projeto

```text
├── index.html, style.css, manifest.json, sw.js (cache v6)
├── assets/
│   ├── tailwind.css                 # CSS local compilado (100% offline)
│   ├── icons.js                     # Ícones SVG locais (sem CDN)
│   ├── icon.svg                     # Marca vetorial oficial
│   ├── icons/                       # Ícones PNG oficiais (192/512 any, maskable e apple-touch)
│   ├── screenshots/                 # Capturas mobile/desktop para instalação rica no Chrome
│   └── vendor/supabase.min.js       # SDK @supabase/supabase-js empacotado localmente
├── storage.js, auth.js, expenses.js, calculator.js, analytics.js, dashboard.js, app.js
├── src/
│   ├── domain/                      # money, entities, financial-engine, fuel, maintenance, cashflow, goals, reports, maps, assistant
│   ├── infrastructure/              # storage-v3, pwa-install, screen-share-capture, supabase-*, offline-sync, platform-adapters, sync-client
│   ├── application/                 # platform-service (casos de uso atômicos)
│   └── presentation/                # platform-ui (integração com DOM)
├── supabase/migrations/             # 3 migrações PostgreSQL versionadas (14 tabelas + RLS + triggers)
├── android-companion/               # App Android Kotlin v1.0.0 (MediaProjection + ML Kit OCR local)
├── backend/                         # Backend HTTP Node.js opcional (legado/transição)
├── docs/                            # Auditorias, ADRs, guias e STATUS_FINAL_PRODUTO.md
└── tests/                           # Suítes Node (unitário, auditoria, RLS, PWA, backend) e E2E Chrome
```

---

## 5. Como Executar Localmente e Rodar Todos os Testes

1. **Servir o PWA localmente (zero dependências npm obrigatórias):**
   ```powershell
   python -m http.server 4173
   ```
   Abra `http://127.0.0.1:4173/` no Chrome.

2. **Executar todas as suítes automatizadas Node (Node.js 18+):**
   ```powershell
   node --test tests/*.test.js
   ```

3. **Executar validação E2E em navegador real Chrome (Python 3 + Playwright + Chrome):**
   ```powershell
   python -B tests/e2e_browser.py
   ```

4. **Compilar e testar o Android Companion (JDK 17 + Android SDK API 35):**
   ```powershell
   cd android-companion
   .\gradlew.bat testDebugUnitTest assembleDebug --no-daemon
   ```

5. **(Opcional) Executar o backend próprio legado localmente:**
   ```powershell
   node backend/server.js
   ```

---

## 6. Ficha Técnica para Registro no INPI (e-Software)

| Campo | Informação |
| :--- | :--- |
| **Título do Programa** | `Compensa Rodar? — Plataforma de Gestão Financeira para Motoristas` |
| **Linguagens de Programação** | `HTML5`, `CSS3`, `JavaScript`, `Kotlin`, `SQL` |
| **Tipo de Programa** | `AP-01 — Aplicativo / Software de Gestão Financeira e Calculadora Mobile` |
| **Campo de Aplicação** | `AD-01 / TR-01 — Administração Financeira / Transporte de Passageiros` |
| **Autores (Nome Completo)** | `[Nome Completo do(a) Aluno(a) 1]` |
| **Turma / Instituição** | `Curso de Desenvolvimento de Apps — Instituto Federal do Amapá (IFAP)` |
| **Titularidade** | `[Nome do Titular dos Direitos — Aluno(a) ou Instituição conforme orientação da coordenação]` |
| **Data da Versão Final** | `[DD/MM/AAAA]` |
| **Algoritmo de Hash** | `SHA-512` |
| **Resumo Digital (Hash SHA-512)** | `[Cole aqui o código hexadecimal SHA-512 gerado do arquivo .zip do código-fonte]` |

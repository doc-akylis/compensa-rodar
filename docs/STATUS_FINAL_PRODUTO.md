# Status Final do Produto — Compensa Rodar? (v1.0.0)

> **Aplicação publicada:** https://doc-akylis.github.io/compensa-rodar/  
> **Repositório:** https://github.com/doc-akylis/compensa-rodar (`main`)  
> **Versão PWA:** `v1.0.0` (Service Worker `compensa-rodar-cache-v6`, Schema Local `v3`, Backup JSON `v3`)  
> **Versão Android Companion:** `v1.0.0` (`versionCode = 2`)  
> **Data de consolidação:** 2026-12-12  
> **Classificação Honesta:** **PRONTO COM LIMITAÇÕES DOCUMENTADAS** (100% operacional em modo local offline no PWA; leitura física sobre apps reais no Android e instância remota Supabase aguardam hardware físico e credenciais externas).

---

## 1. Recursos Finalizados (Implementados)

- **Persistência Local como Modo Padrão (Sem Conta Obrigatória):**
  - Perfis locais sem senhas em texto puro (`auth.js`), isolamento total por `userId`, migrações idempotentes `v1/v2 → v3`, transações atômicas com rollback em `QuotaExceededError` (`storage.js`, `src/infrastructure/storage-v3.js`) e diagnóstico de espaço usado no `localStorage`.
  - Avaliação técnica de capacidade: cada corrida concluída ocupa ~1,5 KB (~1,5 MB para 1.000 corridas), confortavelmente dentro da cota padrão de 5–10 MB do Chrome, dispensando migração complexa para IndexedDB nesta versão.
- **Motor Financeiro Auditado (`src/domain/money.js`, `calculator.js`, `src/domain/financial-engine.js`, `analytics.js`):**
  - Aritmética em centavos inteiros (`BigInt` / `HALF_UP`), bloqueio de taxas maiores que o valor bruto/recebido, preservação de tempo fracionário, fotografia imutável `parametrosSnapshot` no fechamento, separação contábil formal (`separacaoContabil`) contra dupla contagem, validação real de calendário (incluindo anos bissextos) e prevenção de contaminação pós-regressão de hodômetro no abastecimento.
- **Interface Simplificada Mobile-First (`index.html`, `style.css`, `dashboard.js`, `calculator.js`, `src/presentation/platform-ui.js`):**
  - **Simulador Rápido:** valor, distância, tempo, plataforma, botão explícito **Calcular se compensa**, veredito direto (**COMPENSA**, **ATENÇÃO**, **NÃO COMPENSA**), lucro estimado, ganho/hora, ganho/km e botões imediatos **Recusei / Aceitar Corrida**; detalhes de custos (Raio-X), taxas da plataforma e captura experimental recolhidos em seções expansíveis.
  - **Resumo Financeiro (Dashboard):** lucro líquido em destaque máximo + faturamento, despesas, horas trabalhadas, km rodados, média/hora e média/km; metas, gráficos SVG nativos, comparações e indicadores avançados recolhidos em acordeões limpos.
  - **Navegação limpa:** 5 abas principais na barra inferior (*Simular*, *Resumo*, *Finanças*, *Veículo*, *Perfil*) + barra compacta com apenas as 5 ferramentas extras (*Abastecimento*, *Metas*, *Relatórios*, *Ofertas*, *Mapas*), sem duplicação visual.
  - **Configurações Avançadas recolhidas:** Supabase Cloud (Opcional), Backend Próprio (Legado) e Auditoria permanecem recolhidos na aba *Perfil* sem poluir o cabeçalho ou bloquear o uso offline.
  - **Guia de Primeiro Uso (5 passos):** onboarding progressivo que permite simular imediatamente sem obrigar configuração prévia de todos os módulos.
- **PWA Instalável pelo Chrome (`manifest.json`, `sw.js`, `src/infrastructure/pwa-install.js`):**
  - Ícones PNG oficiais gerados a partir de `assets/icon.svg` (`192×192` e `512×512` `any` + `maskable` + `apple-touch-icon.png` `180×180`), capturas de tela reais (`mobile-simulador.png` e `desktop-resumo.png`), `display: "standalone"`, `beforeinstallprompt` com botão **"Instalar aplicativo"**, tratamento de aceite/cancelamento/`appinstalled`, detecção de modo standalone e instruções honestas por navegador.
  - Service Worker `compensa-rodar-cache-v6`: precache de 40 arquivos essenciais locais (0 CDNs), limpeza segura de caches `v1`–`v5` sem tocar no `localStorage`, fallback offline de navegação e exclusão rigorosa de rotas privadas (`/api/`, `/auth/`, `/rest/v1/`, header `Authorization`, `Cache-Control: no-store`).
- **Captura Experimental no Navegador (`src/infrastructure/screen-share-capture.js`):**
  - Compartilhamento oficial sob ação explícita (`getDisplayMedia`) com indicador visual, parada imediata, detecção de mudança de frame em grade 16×16, suporte opcional a `TextDetector` quando disponível e parser local de texto de oferta.
- **Android Companion v1.0.0 (`android-companion/`):**
  - Captura contínua com `MediaProjection` + `Foreground Service` + `ImageReader` listener com drenagem de fila + `ContinuousCaptureProcessor` (`AtomicBoolean` evitando sobreposição de OCR, throttle configurável `1,5s`/`2,0s`/`4,0s`, descarte de frames ocupados/inalterados, detecção de `FLAG_SECURE`), ML Kit OCR 100% local, 7 estados visíveis, níveis de confiança por campo, separação entre distância até embarque/viagem/total, horário da captura e ação rápida na notificação para abrir o simulador do PWA.
- **Supabase Opcional e Backend Próprio Endurecido:**
  - 3 migrações PostgreSQL (`14` tabelas em `BIGINT` centavos + `FORCE ROW LEVEL SECURITY` + triggers `enforce_owner_user_id`), SDK `@supabase/supabase-js` empacotado localmente (`assets/vendor/supabase.min.js`), fila offline-first e migração controlada v1/v2/v3 → Supabase.
  - Backend próprio legado (`backend/server.js`, `backend/store.js`) endurecido com escrita atômica concorrente por UUID, validação estrita de e-mail/senha, proteção contra timing oracle, validação de header JWT `HS256`, headers `no-store`/`DENY` e rate limiting (`429`).

---

## 2. Recursos Testados (Evidências Reais)

| Camada | Comando / Ferramenta | Resultado Real |
|---|---|---|
| Sintaxe JavaScript | `node --check` (42 arquivos `.js`, excl. vendor) | **42/42 aprovados** |
| Suíte Automatizada Node | `node --test tests/*.test.js` (10 suítes) | **79/79 aprovados (0 falhas)** |
| Auditoria Financeira Independente | `tests/financial_audit.test.js` (referência `BigInt` pura) | **7/7 aprovados** |
| Backend Próprio + SyncClient | `tests/backend_sync.test.js` (HTTP real + concorrência + rate limit) | **3/3 aprovados** |
| Supabase SQL/RLS/Auth/Sync/Migração (local) | `tests/supabase_integration.test.js` | **6/6 aprovados** |
| PWA, Manifesto, Install Prompt, SW v6, Screen Share | `tests/pwa.test.js` | **8/8 aprovados** |
| Navegador Real Chrome (Local E2E) | `python -B tests/e2e_browser.py` (390×844 e 1280×800) | **Aprovado (0 erros de console/página)** |
| Android Companion (JUnit + APK + Manifesto) | `.\gradlew.bat testDebugUnitTest assembleDebug --no-daemon` | **23/23 JUnit aprovados**, APK debug `47,13 MB` gerado, manifesto mesclado sem `INTERNET`/`ACCESSIBILITY` |

---

## 3. Recursos Validados em Produção (GitHub Pages)

Validados diretamente em `https://doc-akylis.github.io/compensa-rodar/` após o deploy do GitHub Actions (`pages build and deployment`):

- Carregamento HTTP `200` do HTML, CSS local, ícones PNG (`192×192`, `512×512`, `maskable`, `apple-touch-icon`), screenshots, `manifest.json`, `sw.js` (`compensa-rodar-cache-v6`), `assets/vendor/supabase.min.js` e todos os módulos JS;
- Inicialização sem erros em Chrome Desktop (`1280×800`) e viewport Mobile (`390×844`) sem overflow horizontal;
- Funcionamento **100% offline real** após ativação do Service Worker `compensa-rodar-cache-v6` com zero requisições externas;
- Simulação, precisão financeira `HALF_UP`, modo local padrão sem bloqueio de nuvem e rejeição de chaves privadas `sb_secret_*` na interface.

---

## 4. Pendente de Teste Físico

- **Leitura contínua real do Android Companion sobre Uber, 99 e InDrive em aparelho físico:** nenhum aparelho Android estava conectado via `adb devices` neste ambiente. Compilação, 23 testes unitários JVM, geração do APK (`app-debug.apk`) e auditoria do manifesto foram concluídos, mas a validação prática de consentimento `MediaProjection`, latência e precisão real do ML Kit OCR sobre telas vivas de Uber, 99 e InDrive, notificações em OEMs específicos (Xiaomi/Samsung/Motorola) e comportamento diante de `FLAG_SECURE` requer instalação física via `adb install -r`.
- **Instalação PWA em Chrome Android físico e Samsung Internet físico:** o fluxo de instalação (`beforeinstallprompt` + standalone) foi validado via código, manifesto, ícones PNG, testes unitários e Chrome Desktop headless; a confirmação presencial da criação de WebAPK na tela inicial de celulares Android físicos e no Samsung Internet depende de teste em aparelho real.

---

## 5. Pendente de Infraestrutura Externa

- **Supabase Cloud em instância real:** não foram fornecidos `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, projeto Supabase remoto nem banco PostgreSQL local ativo (`supabase` CLI e `psql` ausentes; Docker daemon parado). As 3 migrações SQL, políticas RLS, cliente local, fila offline-first e migração controlada estão prontos e testados localmente, mas a execução de migrações e testes RLS com dois usuários reais em PostgreSQL/PostgREST depende da criação do projeto Supabase pelo responsável.
- **APIs oficiais de Uber, 99 e InDrive:** bloqueadas externamente pela ausência de APIs públicas self-service de leitura de ofertas/ganhos para motoristas individuais (não realizamos scraping nem engenharia reversa).
- **Publicação de APK em Release Oficial:** o APK debug é gerado pela CI como artefato de validação, mas uma release oficial distribuível depende de decisão de assinatura (`keystore`) e validação física prévia.

---

## 6. Descontinuado e Legado Fora do Fluxo Principal

- **Assistente Financeiro / IA (`src/domain/assistant.js`):** removido definitivamente do produto conforme [`ADR-005`](./adr/ADR-005-remocao-assistente-financeiro.md) (substituindo a decisão 2 do `ADR-004`), reduzindo complexidade e mantendo o foco direto nos indicadores do Dashboard, Relatórios, Metas e Mapas.
- **Template pedagógico original (`GUIA_ALUNO_DEPLOY_INPI.md` / modelo genérico IFAP):** descontinuado e arquivado em [`docs/archive/GUIA_ALUNO_TEMPLATE_IFAP.md`](./archive/GUIA_ALUNO_TEMPLATE_IFAP.md).
- **Senhas locais em texto puro (`auth.js` v1):** descontinuadas e removidas automaticamente por migração; perfis locais operam sem senha local falsa.
- **Backend próprio Node.js (`backend/`):** reclassificado como **legado/opcional de transição**, preservado e endurecido com testes de regressão ([`backend/README.md`](../backend/README.md)), mas fora do fluxo padrão do PWA e atrás da camada opcional Supabase.

---

## 7. Planejado (Ainda Não Implementado)

- **Definição formal de licença de software (`LICENSE`):** aguarda decisão expressa do responsável pelo projeto ([`docs/legal/REGISTRO_INPI.md`](./legal/REGISTRO_INPI.md)).
- **APK assinado de release e eventual preparação para Google Play:** depende de validação em dispositivos físicos, revisão de política de `MediaProjection` e definição de assinatura de produção.
- **Ativação opcional de provedores externos (Supabase Cloud real ou provedor de mapas externo):** arquitetura de adaptadores pronta, mas sem provisionamento nem credenciais ativas nesta versão.

---

## 8. Limitações Conhecidas

1. **Compartilhamento de tela no navegador (`getDisplayMedia`):** Chrome Android mobile geralmente não disponibiliza `getDisplayMedia`, e a maioria dos navegadores não expõe `TextDetector` offline nativo. Por isso o recurso no PWA é marcado como **Experimental** (oferecendo também colagem rápida de texto para o parser local), mantendo o **Android Companion** como solução principal no celular.
2. **Armazenamento local (`localStorage`):** limpar os dados do navegador ou desinstalar o navegador apaga os dados locais se o motorista não tiver exportado um backup JSON (ou ativado nuvem opcional).
3. **Telas protegidas (`FLAG_SECURE`) e variações de layout:** por respeito às regras de segurança do Android e da Google Play, o Companion não tenta contornar telas marcadas com `FLAG_SECURE`, não utiliza `AccessibilityService` e não automatiza aceitação/recusa de corridas; tampouco garante reconhecimento universal para todas as telas ou versões dos aplicativos de transporte.

---

## 9. Instruções de Instalação e Utilização

### PWA no Celular (Chrome Android) ou Computador (Chrome / Edge)
1. Acesse https://doc-akylis.github.io/compensa-rodar/.
2. Toque no botão **"Instalar aplicativo"** (exibido automaticamente quando o navegador liberar o prompt, ou na aba **Perfil → Instalar Aplicativo**) ou use o menu `⋮` → *Instalar aplicativo* / *Adicionar à tela inicial*.
3. Abra o ícone na tela inicial (modo tela cheia `standalone`, funciona sem internet).

### Primeiro Uso (5 Passos)
1. Crie seu perfil local informando apenas **Nome** e **E-mail** (sem senha).
2. No **Simulador**, já é possível testar corridas imediatamente: escolha a plataforma, informe valor, distância e tempo e toque em **Calcular se compensa**.
3. Na aba **Veículo**, ajuste preço do combustível, consumo médio (`km/L`), manutenção/pneus e metas mínimas de ganho por km e por hora.
4. Na aba **Finanças**, cadastre despesas fixas mensais (parcela, seguro, aluguel) e escolha o rateio (*Diário*, *Por KM* ou *Por Hora*).
5. Na aba **Resumo**, conclua as viagens aceitas com os valores reais para acompanhar lucro líquido, faturamento, despesas, horas, km e médias reais.

### Android Companion (Opcional para Leitura Automática)
1. Gere o APK com `cd android-companion && .\gradlew.bat assembleDebug --no-daemon`.
2. Conecte o celular com Depuração USB ativa e instale com `adb install -r android-companion/app/build/outputs/apk/debug/app-debug.apk`.
3. Abra o app **Compensa Rodar? Leitor**, toque em **Iniciar leitura da tela**, conceda a autorização do Android e alterne para o app de corridas.

---

## 10. Procedimentos de Backup e Recuperação

### Como Fazer Backup
1. Abra a aba **Perfil**.
2. No cartão **Backup e Restauração**, toque em **Exportar JSON**.
3. Guarde o arquivo `compensa-rodar-backup-AAAA-MM-DD.json` em local seguro (Google Drive, WhatsApp privado, computador ou cartão SD).

### Como Recuperar / Restaurar Dados
1. Em um novo aparelho ou após limpar o navegador, crie/acesse um perfil local.
2. Abra **Perfil → Backup e Restauração → Restaurar JSON** e selecione o arquivo `.json` exportado (compatível com backups `v1`, `v2` e `v3`).
3. Confira o resumo exibido no modal (veículo, corridas, despesas, abastecimentos, manutenções e integridade FNV-1a) e toque em **Restaurar Dados**.
4. Caso ocorra falha de escrita (ex.: falta de espaço), a restauração executa **rollback atômico** preservando os dados anteriores sem corrupção.

---

## 11. Versão Final e Controle de Release

- **Versão do Produto (PWA e Android Companion):** `1.0.0` (`release: finalize compensa rodar application`, commit `ef5aeb0889ff2d1449d4243611b9b2eb1bd0c917`)
- **Service Worker:** `compensa-rodar-cache-v6`
- **Android Companion:** `versionName = "1.0.0"`, `versionCode = 2`
- **Branch principal:** `main`
- **Histórico completo:** consulte [`CHANGELOG.md`](../CHANGELOG.md).

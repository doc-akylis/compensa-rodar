# Status da Versão de Pitch — Compensa Rodar?

> **Documento histórico (arquivado):** registro preservado da versão de demonstração do pitch (Etapas 1–3). Para o estado oficial atual do produto (**v1.0.0**), consulte [`docs/STATUS_FINAL_PRODUTO.md`](../STATUS_FINAL_PRODUTO.md).

Documento consolidado da versão de demonstração (**Etapas 1, 2 e 3**) antes da publicação definitiva.

---

## 1. O que o Compensa Rodar? faz hoje

O aplicativo responde à pergunta prática do motorista de aplicativo — **"Esta corrida compensa? Quanto estou realmente ganhando?"** — sem depender de backend nem planilhas:

- **PWA Principal (raiz do repositório):**
  - **Simulador de corridas em tempo real** (`calculator.js`): calcula lucro líquido, ganho/km, ganho/hora, custos de combustível, manutenção, pneus e rateio de despesas fixas em três modelos exclusivos (`diario`, `por_km`, `por_hora`), além de taxas percentuais/fixas independentes por plataforma (`Uber`, `99`, `InDrive`, `Particular`).
  - **Ciclo de vida e histórico** (`dashboard.js`, `storage.js`): separa corridas `recusada`, `aceita`, `concluida` e `cancelada`, mantendo faturamento/lucro realizados exclusivamente sobre corridas concluídas.
  - **Dashboard Financeiro** (`analytics.js`, `dashboard.js`): 9 filtros de período em horário local (`Hoje` a `Ver Tudo` e `Personalizado`), 6 indicadores financeiros, 8 métricas de produtividade (`—` quando tempo/distância não existem), metas diárias configuráveis, comparativo com período anterior, desempenho por plataforma e 4 gráficos nativos em SVG sem bibliotecas externas.
  - **Offline, Backup e Integração OCR** (`sw.js`, `app.js`, `auth.js`, `calculator.js`): Service Worker `compensa-rodar-cache-v3`, exportação/restauração JSON v2 com checksum FNV-1a e rollback, exportação CSV e importação segura via deep link `?oferta=...` sem registrar corridas automaticamente.
- **Android Companion (`android-companion/`):**
  - Sessão autorizada via `MediaProjection` em Foreground Service (`foregroundServiceType="mediaProjection"`) com notificação persistente e ação **"Parar captura"**.
  - OCR local on-device via ML Kit Text Recognition (`com.google.mlkit:text-recognition:16.0.1`), sem permissão `INTERNET`, sem `AccessibilityService` e sem armazenamento de imagens.
  - Parser tolerante (`OfferTextParser`), detector de mudança de tela (`FrameChangeDetector`), deduplicação (`OfferDeduplicator`), modo **"Testar oferta simulada (Demo Pitch)"**, conferência editável dos campos reconhecidos e disparo de deep link (`PwaDeepLinkBuilder`).

---

## 2. Matriz Honesta de Maturidade

| Componente / Capacidade | Status | Evidência / Observação |
| :--- | :--- | :--- |
| Motor financeiro, taxas e ciclo de vida (Etapa 1) | **Validado em navegador e testes** | Suites Node + Chrome Playwright E2E aprovados |
| Dashboard Financeiro, filtros, metas e gráficos SVG (Etapa 2) | **Validado em navegador e testes** | `tests/dashboard_analytics.test.js` + Chrome E2E mobile/desktop |
| PWA offline e Service Worker v3 | **Validado em navegador e testes** | Recarga offline simulada no Chrome com `0` erros |
| Deep link `?oferta=...` no simulador PWA | **Validado em navegador e testes** | `tests/offer_deeplink.test.js` + Chrome E2E |
| Projeto Android, manifest restrito (`MediaProjection`) e ML Kit | **Compilado** | `assembleDebug` OK; permissões `INTERNET`/`ACCESS_NETWORK_STATE` removidas no manifest mesclado |
| Parser OCR, deduplicador, Demo Pitch e gerador de URL | **Testado automaticamente** | 12 testes JUnit JVM aprovados (`0` falhas), incluindo texto exato do Demo Pitch |
| Captura real em segundo plano sobre Uber/99/InDrive | **Pendente de dispositivo físico** | Sem dispositivo físico conectado (`adb devices` vazio) e AVD local indisponível |
| App Android pronto para Play Store / produção | **Não / Pendente** | Requer testes de campo em aparelho real e declaração MediaProjection na Play Console |

---

## 3. Como Executar, Compilar e Demonstrar

### PWA Local
1. Inicie um servidor HTTP estático na raiz do repositório (ex.: `python -m http.server 8080`).
2. Acesse `http://127.0.0.1:8080/index.html` ou teste a importação direta adicionando `?oferta=%7B%22plataforma%22%3A%22Uber%22%2C%22valor%22%3A28.5%2C%22kmEmbarque%22%3A1.5%2C%22kmViagem%22%3A8.5%2C%22tempoEmbarqueMin%22%3A4%2C%22tempoViagemMin%22%3A20%2C%22conferido%22%3Atrue%7D`.

### Compilar e Instalar APK Android (Debug)
Com JDK 17+ (`JAVA_HOME`) e Android SDK API 35 (`ANDROID_HOME`):
```powershell
cd android-companion
.\gradlew.bat testDebugUnitTest assembleDebug --no-daemon
adb install -r app\build\outputs\apk\debug\app-debug.apk
```
APK de demonstração gerado em: `android-companion/app/build/outputs/apk/debug/app-debug.apk`.

### Demonstração Simulada (Demo Pitch)
1. No app Android, toque em **"Testar oferta simulada (Demo Pitch)"** (executa o `OfferTextParser` e o `OfferDeduplicator` reais sobre uma oferta exemplo `UberX • R$ 28,50`).
2. Confira ou edite os valores no card **Conferência da Oferta Reconhecida**.
3. Toque em **"Calcular no Compensa Rodar?"** para abrir o navegador no simulador oficial com banner verde **OCR conferido**, veredito calculado e histórico preservado sem gravação automática.

---

## 4. Resultados Reais das Validações Executadas

- **Build CSS offline (`npx tailwindcss@3 ... --minify`):** concluído sem erros (`Done in 1376ms`).
- **Sintaxe JavaScript (`node --check`):** `SYNTAX_OK (16 files)`.
- **Testes PWA (`node --test --test-reporter=tap tests/*.test.js`):** **52 testes em 6 suítes: 52 aprovados, 0 falhos, 0 ignorados**.
- **Testes E2E Chrome/Playwright (`python -B tests/e2e_browser.py`):** **aprovado** (`E2E_BROWSER_OK`, mobile `390×844` e desktop `1280×800`, offline v3 e deep link `?oferta=`, `0` erros de console e `0` exceções de página).
- **Testes Unitários Android (`.\gradlew.bat testDebugUnitTest`):** **12 testes JUnit aprovados, 0 falhos, 0 ignorados** (`OfferTextParserTest`: 8, `OfferDeduplicatorTest`: 2, `PwaDeepLinkBuilderTest`: 2).
- **Compilação APK (`.\gradlew.bat assembleDebug`):** `BUILD SUCCESSFUL` — `app-debug.apk` (`47,12 MB`).

---

## 5. Limitações Conhecidas e Itens Não Validados em Hardware

1. **Captura real sobre Uber/99/InDrive não validada em aparelho físico:** consentimento do sistema, rotação, perda de foco e legibilidade OCR em telas reais de múltiplos fabricantes dependem de teste presencial em smartphone Android.
2. **Cobertura de layouts OCR:** o `OfferTextParser` foi validado sobre 8 cenários textuais simulados representativos; variações tipográficas reais ou temas escuros podem exigir calibração adicional.
3. **Alvo padrão do deep link:** `PwaDeepLinkBuilder.DEFAULT_BASE_URL` aponta para `https://doc-akylis.github.io/compensa-rodar/`; a URL pública só exibirá o banner OCR e o Dashboard da Etapa 2 após autorização explícita de push/publicação no GitHub Pages.
4. **Persistência local do PWA:** sem sincronização em nuvem; os dados permanecem no dispositivo e exigem exportação manual de backup JSON para migração entre aparelhos.
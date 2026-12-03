# Compensa Rodar? Companion — Leitor Local de Ofertas (Android MVP)

Aplicativo complementar nativo Android em Kotlin criado como prova de conceito para a Etapa 3 do **Compensa Rodar?**, eliminando a digitação manual de ofertas de corrida sem duplicar o motor financeiro do PWA.

---

## 1. Papel do Companion vs. PWA Principal

- **Android Companion (`android-companion/`):**
  1. Solicita autorização explícita do motorista via **MediaProjection**.
  2. Mantém um Foreground Service (`foregroundServiceType="mediaProjection"`) com notificação persistente e botão **Parar captura**.
  3. Executa **OCR 100% local** no aparelho com Google ML Kit Text Recognition.
  4. Extrai valor, distância (km/m) e tempo (min/h) com parsers tolerantes a múltiplos layouts e sinaliza campos ausentes ou ambíguos para conferência manual.
  5. Evita reprocessamento de tela estática e repetição da mesma oferta (`OfferDeduplicator`).
  6. Somente após confirmação do motorista, abre o simulador oficial do PWA via deep link (`?oferta=...`).
- **PWA Principal (`calculator.js`, `app.js`, `auth.js`, `index.html`):**
  - Valida o parâmetro `?oferta=`, preenche o simulador existente, exibe aviso de que os valores vieram do OCR conferido e calcula o veredito usando exclusivamente o motor financeiro oficial (`calcularViabilidadeCorrida`).
  - Nenhuma corrida é salva ou concluída automaticamente.

---

## 2. Privacidade e Políticas Google Play

- **Permissões declaradas no `AndroidManifest.xml`:**
  - `FOREGROUND_SERVICE`
  - `FOREGROUND_SERVICE_MEDIA_PROJECTION`
  - `POST_NOTIFICATIONS`
- **O que NÃO é declarado nem utilizado:**
  - **Não utiliza `INTERNET`**: nenhuma imagem ou texto reconhecido sai do dispositivo.
  - **Não utiliza `BIND_ACCESSIBILITY_SERVICE`**: evita o risco crítico de rejeição/suspensão no Google Play por uso indevido da API de acessibilidade como atalho de leitura de tela.
  - **Não utiliza armazenamento externo** nem salva histórico de screenshots.
  - **Não registra texto da tela em logs** (`Log.*`), não armazena credenciais Uber/99/InDrive e não automatiza cliques de aceitação/recusa.
  - **Respeito a `FLAG_SECURE`:** conteúdos protegidos por aplicativos de terceiros permanecem protegidos pelo sistema operacional.

Para distribuição eventual na Google Play, o uso de `FOREGROUND_SERVICE_MEDIA_PROJECTION` exige declaração específica na Console demonstrando: consentimento explícito em tela antes do diálogo do sistema, notificação contínua visível e botão funcional de encerramento imediato.

---

## 3. Como Compilar e Testar Localmente

Pré-requisitos: JDK 17+ (`JAVA_HOME`) e Android SDK (`ANDROID_HOME` com API 35 / build-tools 35.0.0).

```powershell
cd android-companion
.\gradlew.bat testDebugUnitTest assembleDebug --no-daemon
```

- APK gerado em: `android-companion/app/build/outputs/apk/debug/app-debug.apk`
- Instalar em dispositivo/emulador conectado:
  ```powershell
  adb install -r app/build/outputs/apk/debug/app-debug.apk
  ```

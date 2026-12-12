# Compensa Rodar? Leitor — Android Companion v1.0.0

Aplicativo complementar nativo Android em Kotlin responsável pela **leitura contínua local de ofertas** exibidas na tela de aplicativos de transporte (Uber, 99, InDrive e similares), encaminhando os dados reconhecidos ao simulador oficial do PWA **Compensa Rodar?** sem duplicar o motor financeiro.

---

## 1. Fluxo de Leitura Contínua em Tempo Real

1. O motorista abre o **Compensa Rodar? Leitor** e toca em **Iniciar leitura da tela**.
2. O Android solicita autorização oficial via **MediaProjection** (e permissão de notificação no Android 13+).
3. O `ScreenCaptureService` (`foregroundServiceType="mediaProjection"`) inicia a captura contínua com notificação persistente contendo os botões **Abrir no Simulador** (quando há oferta detectada) e **Parar captura**.
4. O `ImageReader` drena frames antigos (`acquireLatestImage()`) e o `ContinuousCaptureProcessor`:
   - Impede sobreposição de tarefas OCR via `AtomicBoolean` (descarta frames excedentes enquanto o OCR processa);
   - Respeita o intervalo configurável (`1,5s`, `2,0s` ou `4,0s`) para economizar bateria;
   - Ignora telas inalteradas (`FrameChangeDetector`, grade 16×16 de luminância);
   - Detecta frames completamente pretos (típicos de telas protegidas com `FLAG_SECURE`) sem falhas fatais.
5. O **ML Kit Text Recognition** executa OCR **100% local no aparelho** (nenhuma imagem ou texto vai para a internet).
6. O `OfferTextParser`:
   - Reconhece valor, plataforma, distância/tempo de embarque, distância/tempo da viagem, distância total e horário da captura;
   - Separa rigorosamente distância até o passageiro de distância total (nunca soma ou mistura os dois);
   - Atribui níveis de confiança (`HIGH`, `MEDIUM`, `LOW`, `MISSING`) e nunca inventa campos ausentes.
7. O `OfferDeduplicator` evita notificações repetidas para a mesma oferta e exibe **7 estados visíveis claros**:
   - *Aguardando autorização*, *Captura ativa*, *Oferta identificada*, *Oferta repetida*, *Dados incompletos*, *Erro de leitura* e *Captura interrompida*.
8. O motorista confere (ou corrige) e abre o simulador oficial do PWA via deep link (`?oferta=...`). Nenhuma corrida é aceita, recusada ou concluída automaticamente.

---

## 2. Privacidade e Políticas Google Play

- **Permissões declaradas no `AndroidManifest.xml`:**
  - `FOREGROUND_SERVICE`
  - `FOREGROUND_SERVICE_MEDIA_PROJECTION`
  - `POST_NOTIFICATIONS`
- **Permissões explicitamente removidas (`tools:node="remove"`):**
  - `INTERNET` e `ACCESS_NETWORK_STATE` (garantia de operação 100% local sem tráfego de rede).
- **Proibições respeitadas:**
  - Não usa `BIND_ACCESSIBILITY_SERVICE`;
  - Não salva screenshots no aparelho nem registra texto capturado em logs;
  - Não contorna `FLAG_SECURE` e não automatiza cliques em aplicativos de terceiros;
  - Compatível com Android 14/15 (`startForeground` antes de `getMediaProjection` + callback `onCapturedContentResize`).

---

## 3. Compilação, Testes e Instalação em Aparelho Físico

Pré-requisitos: **JDK 17** (`JAVA_HOME`) e **Android SDK** (`ANDROID_HOME`, API 35 / build-tools `35.0.0`).

```powershell
cd android-companion
.\gradlew.bat testDebugUnitTest assembleDebug --no-daemon
```

- **APK gerado:** `android-companion/app/build/outputs/apk/debug/app-debug.apk`
- **Instalação via ADB (com Depuração USB ativa no aparelho):**
  ```powershell
  adb devices
  adb install -r app/build/outputs/apk/debug/app-debug.apk
  ```

> **Transparência de validação:** os testes unitários JVM (parser, deduplicação, pipeline contínuo sem sobreposição de OCR, descarte de frames, detecção de `FLAG_SECURE`, 7 estados e deep link) e a compilação do APK foram executados e aprovados neste ambiente. A validação prática sobre telas reais de Uber/99 em aparelho físico Android depende de hardware conectado por ADB.

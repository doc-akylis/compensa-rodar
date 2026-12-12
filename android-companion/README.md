# Compensa Rodar? Leitor — Android Companion (`v1.0.0`)

Aplicativo complementar nativo Android em **Kotlin** responsável pela leitura local de ofertas exibidas na tela de aplicativos de transporte (como Uber, 99 e InDrive) durante sessão explicitamente autorizada pelo motorista, encaminhando os campos conferidos ao simulador oficial do PWA **Compensa Rodar?** sem duplicar o motor financeiro.

> **Estado de maturidade:** compilado e validado com 23 testes unitários JVM e auditoria de manifesto; **ainda não validado em aparelho Android físico** nem pronto para publicação na Google Play Store.

---

## 1. Pré-requisitos

- **JDK 17** (`JAVA_HOME` apontando para JDK 17; o Gradle 8.13 deste projeto exige Java 17)
- **Android SDK** (`ANDROID_HOME`) com **API 35** e **Build Tools `35.0.0`**
- **ADB** (`platform-tools`) para instalação em aparelho físico com Depuração USB habilitada

Configuração do projeto (`app/build.gradle.kts`):
- `applicationId`: `com.compensarodar.companion`
- `minSdk`: `26` (Android 8.0) | `compileSdk` / `targetSdk`: `35` (Android 15)
- `versionName`: `1.0.0` | `versionCode`: `2`

---

## 2. Compilação, Testes e Localização do APK

### Executar testes unitários (JVM / JUnit)

- **Windows (PowerShell):**
  ```powershell
  cd android-companion
  .\gradlew.bat testDebugUnitTest --no-daemon
  ```
- **Linux / macOS:**
  ```bash
  cd android-companion
  ./gradlew testDebugUnitTest --no-daemon
  ```

### Compilar APK de demonstração/validação (`debug`)

- **Windows (PowerShell):**
  ```powershell
  cd android-companion
  .\gradlew.bat assembleDebug --no-daemon
  ```
- **Linux / macOS:**
  ```bash
  cd android-companion
  ./gradlew assembleDebug --no-daemon
  ```

### Localização do APK

- **Build local:** `android-companion/app/build/outputs/apk/debug/app-debug.apk` *(ignorado pelo `.gitignore`; APKs nunca são versionados no código-fonte)*.
- **GitHub Actions CI:** cada execução da workflow [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) compila e disponibiliza `app-debug.apk` como artefato de build para download.

### Instalação via ADB

Com a **Depuração USB** ativada no smartphone Android:

```powershell
adb devices
adb install -r android-companion/app/build/outputs/apk/debug/app-debug.apk
```

---

## 3. Como Funciona a Captura (`MediaProjection`)

1. O motorista abre o **Compensa Rodar? Leitor** e toca em **Iniciar leitura da tela**.
2. O sistema solicita autorização oficial do Android via **MediaProjection** (e permissão de notificação em Android 13+).
3. O `ScreenCaptureService` (`foregroundServiceType="mediaProjection"`) mantém uma notificação persistente com as ações **Abrir no Simulador** (quando uma oferta é identificada) e **Parar captura**.
4. O `ImageReader` descarta frames antigos (`acquireLatestImage()`) e o `ContinuousCaptureProcessor`:
   - Impede sobreposição de OCR usando `AtomicBoolean`;
   - Respeita o intervalo configurável (`1,5s`, `2,0s` ou `4,0s`) para reduzir consumo de bateria;
   - Ignora frames sem alteração visual (`FrameChangeDetector`, grade 16×16 de luminância);
   - Interrompe automaticamente quando a tela apaga/bloqueia ou quando a permissão é revogada.
5. O **ML Kit Text Recognition** (`com.google.mlkit:text-recognition:16.0.1`) executa OCR **100% local no dispositivo**.
6. O `OfferTextParser` extrai valor, plataforma, distância/tempo até embarque, distância/tempo da viagem, distância total e horário da captura, atribuindo nível de confiança (`HIGH`, `MEDIUM`, `LOW`, `MISSING`) sem inventar valores ausentes.
7. O `OfferDeduplicator` suprime repetições da mesma oferta e expõe 7 estados visíveis (*Aguardando autorização*, *Captura ativa*, *Oferta identificada*, *Oferta repetida*, *Dados incompletos*, *Erro de leitura*, *Captura interrompida*).
8. O motorista confere/edita os dados e toca para abrir o simulador oficial do PWA via deep link (`?oferta=...`). Nenhuma corrida é aceita, recusada ou concluída automaticamente.

---

## 4. Permissões, Privacidade e Telas Protegidas (`FLAG_SECURE`)

- **Permissões declaradas (`AndroidManifest.xml`):**
  - `android.permission.FOREGROUND_SERVICE`
  - `android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION`
  - `android.permission.POST_NOTIFICATIONS`
- **Permissões explicitamente removidas (`tools:node="remove"`):**
  - `android.permission.INTERNET`
  - `android.permission.ACCESS_NETWORK_STATE`
- **Processamento 100% local:**
  - Nenhuma imagem ou texto reconhecido é transmitido para a internet;
  - Nenhuma screenshot é salva permanentemente no aparelho;
  - Conteúdo capturado da tela não é gravado em logs;
  - `android:allowBackup="false"`.
- **Telas protegidas (`FLAG_SECURE`) e conformidade:**
  - Quando outro aplicativo protege sua tela com `FLAG_SECURE`, o sistema entrega frames pretos; o `ContinuousCaptureProcessor` detecta esse cenário de forma segura e informa o usuário sem tentar contornar a proteção.
  - O aplicativo **não usa `AccessibilityService`**, não injeta toques, não automatiza ações em contas de terceiros e não coleta credenciais de aplicativos de transporte.

---

## 5. Limitações Conhecidas

- **Validação física pendente:** os 23 testes unitários JVM, a compilação do APK e a auditoria do manifesto mesclado foram executados, mas a captura real sobre telas vivas de Uber, 99 e InDrive em aparelho físico ainda precisa ser testada.
- **Compatibilidade visual não universal:** alterações de layout, fonte, idioma ou contraste nos aplicativos de transporte podem gerar leituras parciais; nesses casos o parser sinaliza revisão manual em vez de inventar dados.
- **Distribuição:** o APK atual é `debug`, voltado à validação técnica e demonstração controlada — **não está pronto para produção nem para publicação na Google Play Store** sem validação em campo, assinatura de release e revisão formal de políticas de `MediaProjection`.

Para o estado geral do produto, consulte [`docs/STATUS_FINAL_PRODUTO.md`](../docs/STATUS_FINAL_PRODUTO.md).

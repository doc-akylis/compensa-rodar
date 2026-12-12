# Etapa 3 — Captura Inteligente de Ofertas no Android (MVP para Pitch)

> **Documento histórico (arquivado):** registro preservado do MVP inicial da Etapa 3. Para a documentação operacional atual do Android Companion (**v1.0.0**), consulte [`android-companion/README.md`](../../android-companion/README.md) e [`docs/STATUS_FINAL_PRODUTO.md`](../STATUS_FINAL_PRODUTO.md).

Este documento descreve a arquitetura técnica, os contratos de parser/deep link, as garantias de privacidade, a análise de políticas do Google Play e o roteiro de demonstração do MVP Android + PWA do **Compensa Rodar?**.

---

## 1. Fluxo Ponta a Ponta

1. **Início voluntário:** O motorista abre o app Android (`Compensa Rodar? Leitor`) e toca em **"Iniciar leitura da tela"**.
2. **Consentimento oficial do sistema:** Em Android 13+, solicita `POST_NOTIFICATIONS` para manter a notificação visível; em seguida dispara `MediaProjectionManager.createScreenCaptureIntent()`.
3. **Foreground Service (`ScreenCaptureService`):**
   - Promove o serviço com `FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION` antes de inicializar o `MediaProjection` (requisito Android 14/15).
   - Exibe notificação contínua com ação **"Parar captura"**.
   - Pausa automaticamente a leitura quando a tela apaga, bloqueia (`KeyguardManager`) ou `MediaProjection.Callback.onCapturedContentVisibilityChanged(false)`.
   - Redimensiona o frame capturado (máx. 1080px), descarta `Image`/`Bitmap` imediatamente após cada ciclo e usa `FrameChangeDetector` para pular frames estáticos.
4. **OCR local + Parser tolerante:**
   - `LocalOcrEngine` usa ML Kit Text Recognition (`com.google.mlkit:text-recognition:16.0.1`) on-device.
   - `OfferTextParser` interpreta moeda PT-BR (`R$ 28,50` e `R$ 28.50`), filtra taxas unitárias (`R$/km`, `R$/h`) e bônus `+ R$`, converte metros em km (`450 m` $\rightarrow$ `0,45 km`) e horas em minutos (`1 h 15 min` $\rightarrow$ `75 min`) antes da análise de distância.
   - Nunca inventa distância ou tempo ausentes: marca explicitamente campos faltantes ou ambíguos em `fieldsNeedingReview`.
   - `OfferDeduplicator` suprime duplicidades da mesma oferta (cooldown de 25s) e ofertas ignoradas pelo motorista (60s).
5. **Conferência humana:** `MainActivity` exibe o card editável com alertas âmbar para campos incertos e só encaminha após o toque em **"Calcular no Compensa Rodar?"**.
6. **Integração PWA (`calculator.js`, `app.js`, `auth.js`, `index.html`):**
   - `PwaDeepLinkBuilder` gera `https://doc-akylis.github.io/compensa-rodar/?oferta=<URLEncodedJSON>`.
   - `interpretarParametrosOfertaURL()` valida tipos, limites e plataforma no navegador.
   - `aplicarOfertaRecebidaNoSimulador()` preenche `#sim-valor`, `#sim-km-embarque`, `#sim-km-viagem`, `#sim-tempo-embarque` e `#sim-tempo-viagem`, dispara `atualizarSimulacao()` no motor oficial da Etapa 1 e limpa a query string sem registrar corrida alguma como concluída.

---

## 2. Política Google Play, Privacidade e Segurança

- Sem permissão `INTERNET` no `AndroidManifest.xml`: impossibilidade estrutural de exfiltração de imagens ou textos pelo Companion.
- Sem `AccessibilityService` (`BIND_ACCESSIBILITY_SERVICE`), mantendo conformidade estrita com restrições de privacidade do Google Play.
- Sem armazenamento de screenshots e sem gravação do texto OCR em logs do sistema.
- Respeito integral a janelas com `FLAG_SECURE` (o Android retorna conteúdo protegido vazio/bloqueado sem tentativas de contorno).
- Nenhuma interação automática com Uber, 99 ou InDrive.

---

## 3. Roteiro Rápido de Demonstração no Pitch (60 segundos)

1. Mostrar o app **Compensa Rodar? Leitor** e tocar em **"Iniciar leitura da tela"** (ou, em ambiente sem corrida real no momento, usar **"Testar oferta simulada (Demo Pitch)"**, que executa o mesmo `OfferTextParser` + `OfferDeduplicator` reais).
2. Exibir a notificação persistente **"Compensa Rodar? • Captura ativa"** e o botão **"Parar captura"** funcionando imediatamente.
3. No card **Conferência da Oferta Reconhecida**, mostrar valor, distâncias, tempos, observações e alertas de campos que requerem atenção — ajustar manualmente um valor para demonstrar controle humano.
4. Tocar em **"Calcular no Compensa Rodar?"** para abrir o PWA já preenchido com o banner verde **OCR conferido** e o veredito oficial (`COMPENSA RODAR!`, lucro líquido, R$/km e R$/h) em tempo real.
5. Mostrar a aba **Fechamento** confirmando que o saldo realizado não foi alterado nem duplicado antes da decisão consciente do motorista.

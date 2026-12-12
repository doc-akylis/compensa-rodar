# ADR-004: Privacidade em Mapas/IA, Transparência de Plataformas e Android Companion

- **Status:** Parcialmente supersedido pelo [ADR-005](./ADR-005-remocao-assistente-financeiro.md) — **somente a decisão 2 (Assistente Financeiro / IA)** foi supersedida e removida; as decisões **1 (Mapas)**, **3 (Integrações de Plataformas)** e **4 (Android Companion)** permanecem aceitas e vigentes.
- **Data:** 2026-12-04
- **Contexto:** Funcionalidades de localização, inteligência artificial, integração com Uber/99/InDrive e captura de ofertas no Android envolvem restrições legais, técnicas e de privacidade.
- **Decisão:**
  1. **Mapas (`src/domain/maps.js`):** Adotar provedor vetorial offline SVG padrão com interface substituível (`registrarProvedorMapa`). Coordenadas GPS só podem ser capturadas/salvas mediante consentimento explícito (`consentimentoGeolocalizacao`). Análises regionais operam exclusivamente sobre registros salvos pelo motorista, sem inventar demanda de terceiros.
  2. **Assistente Financeiro (`src/domain/assistant.js`):** Implementar analisador determinístico local 100% offline como padrão e contrato substituível (`registrarProvedorIA`) que bloqueia envio externo sem `consentimentoIAExterna` e remove PII (`usuario`, `email`) antes de qualquer chamada externa.
  3. **Integrações de Plataformas (`src/infrastructure/platform-adapters.js`):** Não usar scraping, engenharia reversa ou captura de credenciais. Uber, 99 e InDrive são declarados honestamente como `BLOQUEADO_DEPENDENCIA_EXTERNA` para API oficial pública de motorista, oferecendo canais legítimos ativos: entrada manual, Android Companion OCR + deep link e importação CSV idempotente.
  4. **Android Companion (`android-companion/`):** Manter captura 100% local on-device via `MediaProjection` + ML Kit OCR, sem `INTERNET`, `ACCESS_NETWORK_STATE` ou `BIND_ACCESSIBILITY_SERVICE` no manifesto final mesclado, evoluindo com histórico efêmero de sessão em memória (até 15 itens), reabertura segura e tratamento sanitizado de erros.
- **Consequências:**
  - *Positivas:* Conformidade rigorosa com privacidade (LGPD/minimização de dados), zero violação de termos de plataformas e funcionamento completo offline.
  - *Limitação documentada:* Validação em dispositivo Android físico (OEM real com `MediaProjection` e apps Uber/99 ao vivo) permanece pendente de execução em hardware físico.

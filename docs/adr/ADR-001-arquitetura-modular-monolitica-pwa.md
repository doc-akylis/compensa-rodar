# ADR-001: Arquitetura Modular Monolítica em Camadas sobre PWA Estático

- **Status:** Aceito e implementado
- **Data:** 2026-12-04
- **Contexto:** O *Compensa Rodar?* já possuía uma base validada (Etapas 1–3) hospedada estaticamente no GitHub Pages (`index.html`, `storage.js`, `auth.js`, `expenses.js`, `calculator.js`, `analytics.js`, `dashboard.js`, `app.js`, `sw.js`, `assets/tailwind.css`, `assets/icons.js`) sem etapa obrigatória de bundler em runtime e 100% funcional offline.
- **Decisão:** Adotar um **monólito modular em camadas** sob `src/` (`src/domain/`, `src/infrastructure/`, `src/application/`, `src/presentation/`) compatível simultaneamente com `<script>` no navegador (GitHub Pages + Service Worker `compensa-rodar-cache-v4`) e `module.exports` no Node.js (`node:test`), preservando integralmente os módulos validados na raiz sem reescrita desnecessária.
- **Consequências:**
  - *Positivas:* Zero quebra de regressão nas 52 validações anteriores; zero dependência de CDN ou bundler em produção; regras de negócio puras isoladas da UI; carregamento rápido offline.
  - *Trade-offs:* Ordem de carregamento dos `<script>` em `index.html` e `tests/helpers.js` deve permanecer sincronizada; exposição global controlada (evitando colisões de nomes como `exportarRelatorioCSV` vs. `gerarCSVRelatorioConsolidado`, validado por testes automatizados).

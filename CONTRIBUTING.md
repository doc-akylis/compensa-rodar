# Guia de Contribuição — Compensa Rodar?

Obrigado pelo interesse em contribuir com o **Compensa Rodar?**. Este guia resume as regras técnicas, o fluxo de desenvolvimento e as validações obrigatórias do repositório.

> **Nota sobre licenciamento:** o repositório ainda não possui arquivo `LICENSE` definido ([`docs/legal/REGISTRO_INPI.md`](./docs/legal/REGISTRO_INPI.md)). Antes de redistribuir código ou enviar contribuições externas, alinhe os termos com o mantenedor.

---

## 1. Princípios Técnicos do Projeto

1. **Local-first e offline por padrão:** o PWA deve funcionar integralmente em HTML, CSS e JavaScript puro no GitHub Pages, sem depender de frameworks, CDNs externas ou conta em nuvem obrigatória.
2. **Fonte única da verdade financeira:** todas as operações monetárias devem usar aritmética em centavos inteiros (`HALF_UP`) definida em `src/domain/money.js` e reutilizar o motor oficial (`calculator.js`, `analytics.js`, `src/domain/financial-engine.js`) — nunca crie fórmulas paralelas na interface.
3. **Sem dupla contagem:** corridas concluídas, abastecimentos e manutenções respeitam origem contábil única (`docs/adr/ADR-002-precisao-monetaria-e-fonte-unica-contabil.md`).
4. **Privacidade e integridade:** nunca versione credenciais (`.env`), chaves privadas (`service_role`), dados pessoais de usuários, screenshots sensíveis ou APKs compilados.
5. **Android Companion ético e local:** mantenha OCR 100% no dispositivo sem permissão `INTERNET`, sem `AccessibilityService` e sem contorno de `FLAG_SECURE`.

---

## 2. Fluxo de Branches e Commits

- Não faça alterações diretamente na branch `main`.
- Crie uma branch descritiva a partir da `main` atualizada (ex.: `fix/...`, `feat/...`, `docs/...`, `chore/...`).
- Utilize mensagens de commit objetivas no padrão *Conventional Commits* (ex.: `fix: ...`, `docs: ...`, `ci: ...`, `chore: ...`).
- Abra um Pull Request para `main` e aguarde todos os jobs obrigatórios da CI (`.github/workflows/ci.yml`) passarem.

---

## 3. Ambiente Local e Execução de Testes

### PWA (JavaScript / Node.js 18+)

```bash
# Servir localmente
python -m http.server 4173

# Verificar sintaxe e rodar todas as suítes Node
node --test tests/*.test.js
```

### E2E em Navegador (Python 3.11+ e Playwright)

```bash
pip install -r tests/requirements-e2e.txt
python -m playwright install chromium
python -B tests/e2e_browser.py
```

### Android Companion (JDK 17 e Android SDK API 35)

```bash
cd android-companion
./gradlew testDebugUnitTest assembleDebug --no-daemon
```
*(No Windows PowerShell, use `.\gradlew.bat testDebugUnitTest assembleDebug --no-daemon`).*

---

## 4. Checklist Antes de Abrir um Pull Request

- [ ] Os testes Node (`node --test tests/*.test.js`) passam sem falhas e sem alterar expectativas válidas para esconder bugs.
- [ ] O teste E2E (`python -B tests/e2e_browser.py`) passa com zero erros de console/página.
- [ ] Alterações no Android Companion compilam e passam em `testDebugUnitTest` sem reintroduzir `INTERNET` ou `AccessibilityService`.
- [ ] Alterações em arquivos carregados pelo PWA foram refletidas no precache de `sw.js` e mantêm caminhos relativos compatíveis com GitHub Pages.
- [ ] Não há segredos, arquivos `.env`, `backend/data/` ou `.apk` no `git status`.
- [ ] A documentação impactada (especialmente `docs/STATUS_FINAL_PRODUTO.md` e `docs/README.md`) permanece consistente com o código.

# ADR-005: Remoção Definitiva do Assistente Financeiro

- **Status:** Aceito e implementado
- **Data:** 2026-12-12
- **Relação com ADR-004:** Substitui (supersede) **exclusivamente a decisão 2** do [ADR-004](./ADR-004-privacidade-mapas-ia-plataformas-e-android.md) (*Assistente Financeiro / provedor substituível de IA*). As decisões **1** (*Mapas e geolocalização*), **3** (*Integrações com plataformas*) e **4** (*Android Companion e privacidade*) do ADR-004 permanecem integralmente válidas e inalteradas.

---

## Contexto

Na evolução inicial da plataforma v3 ([ADR-004](./ADR-004-privacidade-mapas-ia-plataformas-e-android.md), decisão 2), foi adicionado um módulo de **Assistente Financeiro** (`src/domain/assistant.js`) composto por um analisador determinístico local, um fluxo de perguntas e respostas na interface (`#tela-assistente`) e um contrato para provedores externos substituíveis de IA (`registrarProvedorIA`, `consentimentoIAExterna`).

Na prática do produto, a funcionalidade não está sendo utilizada e não apresenta utilidade operacional suficiente para justificar o custo contínuo de manutenção: todos os indicadores que ela resumia já estão disponíveis diretamente e de forma mais transparente no **Simulador**, **Resumo Financeiro (Dashboard)**, **Relatórios**, **Metas** e **Mapas**.

---

## Decisão

Remover definitivamente a funcionalidade **Assistente Financeiro** e todos os seus componentes exclusivos do **Compensa Rodar?**:

1. Remover integralmente o módulo `src/domain/assistant.js` (`gerarDiagnosticoFinanceiroLocal`, `AssistenteDeterministicoLocal`, `registrarProvedorIA`, `obterProvedorIAAtivo`, `consultarAssistenteFinanceiro`).
2. Remover a tela `#tela-assistente`, o atalho de navegação `Assistente`, o ícone exclusivo `bot`, os bindings em `app.js`, as funções exclusivas de UI em `src/presentation/platform-ui.js` (`renderizarAssistenteUI`, `enviarPerguntaAssistenteUI`, `aplicarPerguntaRapidaAssistente`) e a entrada no precache do Service Worker (`sw.js`).
3. Remover os campos exclusivos de configuração `consentimentoIAExterna` e `provedorIAAtivo` em `src/infrastructure/storage-v3.js` (com limpeza defensiva de registros antigos armazenados localmente) e deixar de enviar `external_ai_consent` em `src/infrastructure/supabase-migration.js` (preservando compatibilidade com a migração SQL histórica que define `DEFAULT FALSE`).
4. Remover os testes exclusivos do assistente preservando integralmente os testes de Mapas, Relatórios, Metas, Dashboard, Motor Financeiro, Backup, Supabase opcional, PWA offline e Android Companion.

---

## Consequências

### Positivas
- Menor complexidade de domínio, interface e configuração.
- Redução de código-fonte, superfície de testes e esforço contínuo de manutenção.
- Interface mais enxuta e focada nos indicadores diretos de gestão financeira e operacional do motorista (barra complementar reduzida de 6 para 5 ferramentas).
- Eliminação completa da superfície de consentimento/contrato de IA externa sem afetar nenhuma outra funcionalidade.

### Negativas
- O usuário deixa de contar com a tela de perguntas e respostas do assistente e com suas sugestões textuais automatizadas de metas e alertas agrupados, passando a consultar esses dados diretamente nas telas especializadas (**Resumo**, **Relatórios**, **Metas**, **Veículo/Manutenção** e **Mapas**).

# Índice da Documentação — Compensa Rodar?

Este é o ponto central de navegação da documentação do **Compensa Rodar?**.  
Para o estado consolidado e oficial do produto (**v1.0.0**), consulte sempre **[`STATUS_FINAL_PRODUTO.md`](./STATUS_FINAL_PRODUTO.md)**.

---

## Mapa por Categoria

| Categoria | Documento | Descrição |
| :--- | :--- | :--- |
| **Produto** | [`STATUS_FINAL_PRODUTO.md`](./STATUS_FINAL_PRODUTO.md) | **Fonte oficial** do estado atual (implementado, testado, validado em produção, pendências físicas/externas, descontinuado e planejado), instalação e backup |
| **Produto** | [`CHANGELOG.md`](../CHANGELOG.md) | Histórico cronológico comprovado de evolução do projeto por commit/marco |
| **Arquitetura** | [`architecture/MODULOS_RAIZ.md`](./architecture/MODULOS_RAIZ.md) | Auditoria técnica dos módulos JavaScript da raiz, acoplamentos e integração com `src/` |
| **Arquitetura** | [`adr/ADR-001-arquitetura-modular-monolitica-pwa.md`](./adr/ADR-001-arquitetura-modular-monolitica-pwa.md) | Monólito modular em camadas sobre PWA estático sem bundler obrigatório |
| **Arquitetura** | [`adr/ADR-002-precisao-monetaria-e-fonte-unica-contabil.md`](./adr/ADR-002-precisao-monetaria-e-fonte-unica-contabil.md) | Precisão monetária em centavos inteiros (`HALF_UP`) e origem contábil única |
| **Arquitetura** | [`adr/ADR-003-persistencia-v3-migracoes-e-sync-opcional.md`](./adr/ADR-003-persistencia-v3-migracoes-e-sync-opcional.md) | Persistência local Schema v3, migrações idempotentes e sincronização opcional |
| **Arquitetura** | [`adr/ADR-004-privacidade-mapas-ia-plataformas-e-android.md`](./adr/ADR-004-privacidade-mapas-ia-plataformas-e-android.md) | Privacidade em mapas, transparência de plataformas e Android Companion *(decisão 2 sobre Assistente/IA supersedida pelo ADR-005)* |
| **Arquitetura** | [`adr/ADR-005-remocao-assistente-financeiro.md`](./adr/ADR-005-remocao-assistente-financeiro.md) | Remoção definitiva do Assistente Financeiro e supersessão parcial do ADR-004 |
| **Regras Financeiras** | [`REGRAS_CALCULO_E_ESTADOS.md`](./REGRAS_CALCULO_E_ESTADOS.md) | Fórmulas do simulador, rateios, estados das corridas, Dashboard e migração base |
| **Regras Financeiras** | [`AUDITORIA_FINANCEIRA.md`](./AUDITORIA_FINANCEIRA.md) | Auditoria matemática independente em `BigInt`, catálogo de achados e provas contra dupla contagem |
| **Segurança** | [`SECURITY.md`](../SECURITY.md) | Política de segurança, privacidade local-first, permissões Android e reporte de vulnerabilidades |
| **Segurança** | [`SEGURANCA_RLS.md`](./SEGURANCA_RLS.md) | Defesa em profundidade, `FORCE ROW LEVEL SECURITY` e matriz de políticas por tabela |
| **Android** | [`android-companion/README.md`](../android-companion/README.md) | Pré-requisitos, build, testes JUnit, instalação ADB, `MediaProjection`, `FLAG_SECURE` e limitações |
| **Supabase & Backend** | [`ARQUITETURA_SUPABASE.md`](./ARQUITETURA_SUPABASE.md) | Camada opcional Supabase (SDK local sem CDN, PostgreSQL, fila offline-first e guia de configuração) |
| **Supabase & Backend** | [`MIGRACAO_DADOS_SUPABASE.md`](./MIGRACAO_DADOS_SUPABASE.md) | Migração controlada e idempotente de dados locais (`v1/v2/v3`) para Supabase |
| **Supabase & Backend** | [`backend/README.md`](../backend/README.md) | Backend próprio Node.js (classificado como legado/opcional de transição) |
| **Testes & Contribuição** | [`CONTRIBUTING.md`](../CONTRIBUTING.md) | Fluxo de branches, execução de testes (Node, E2E, Android), padrões financeiros e checklist de PR |
| **Publicação & Jurídico** | [`legal/REGISTRO_INPI.md`](./legal/REGISTRO_INPI.md) | Ficha modelo para registro INPI, geração de hash SHA-512 e estado pendente da licença (`LICENSE`) |
| **Governança** | [`STATUS_ORGANIZACAO_REPOSITORIO.md`](./STATUS_ORGANIZACAO_REPOSITORIO.md) | Relatório técnico da etapa de organização, limpeza, CI e profissionalização do repositório |
| **Governança** | [`STATUS_REMOVAL_ASSISTENTE.md`](./STATUS_REMOVAL_ASSISTENTE.md) | Relatório técnico da remoção definitiva do Assistente Financeiro (`ADR-005`) |
| **Histórico (Arquivado)** | [`archive/STATUS_VERSAO_PITCH.md`](./archive/STATUS_VERSAO_PITCH.md) | Registro histórico da versão de pitch (Etapas 1–3) |
| **Histórico (Arquivado)** | [`archive/STATUS_INTEGRACAO_COMPLETA.md`](./archive/STATUS_INTEGRACAO_COMPLETA.md) | Registro histórico do marco da integração arquitetural v3 |
| **Histórico (Arquivado)** | [`archive/ETAPA3_CAPTURA_ANDROID.md`](./archive/ETAPA3_CAPTURA_ANDROID.md) | Registro histórico do MVP inicial da Etapa 3 (Android OCR) |
| **Histórico (Arquivado)** | [`archive/GUIA_ALUNO_TEMPLATE_IFAP.md`](./archive/GUIA_ALUNO_TEMPLATE_IFAP.md) | Material pedagógico herdado do template inicial (`pwa-template-ifap`) |

/* ==========================================================================
   STORAGE.JS — CAMADA DE PERSISTÊNCIA (localStorage) — COMPENSA RODAR?
   ========================================================================== */

const CHAVE_SESSAO_ATUAL = 'compensa_rodar_usuario_logado';
const CHAVE_CONFIG_VEICULO = 'compensa_rodar_config_veiculo';
const CHAVE_HISTORICO_CORRIDAS = 'compensa_rodar_historico_corridas';
const CHAVE_DESPESAS_FIXAS = 'compensa_rodar_despesas_fixas';
const CHAVE_DIAS_TRABALHADOS = 'compensa_rodar_dias_trabalhados';

/**
 * Retorna o ID do usuário atualmente autenticado na sessão local.
 * @returns {string | null}
 */
function obterIdUsuarioAtivo() {
  try {
    const sessao = localStorage.getItem(CHAVE_SESSAO_ATUAL);
    if (!sessao) return null;
    const usuario = JSON.parse(sessao);
    return usuario && usuario.id ? String(usuario.id) : null;
  } catch (erro) {
    return null;
  }
}

/**
 * Gera a chave de localStorage isolada para o usuário ativo.
 * @param {string} chaveBase
 * @returns {string}
 */
function obterChavePorUsuario(chaveBase) {
  const userId = obterIdUsuarioAtivo();
  return userId ? `${chaveBase}__${userId}` : `${chaveBase}__anon`;
}

const CONFIG_VEICULO_PADRAO = {
  modelo: 'Chevrolet Onix 1.0',
  precoCombustivel: 5.89,
  consumoMedio: 11.5,
  custoFixoDiario: 85.0,
  metaKmDiaria: 200,
  reservaManutencaoKm: 0.25,
  metaLucroKm: 1.5,
  metaLucroHora: 35.0
};

const DESPESAS_FIXAS_PADRAO = [
  {
    id: 'desp_padrao_1',
    titulo: 'Parcela / Aluguel do Carro',
    valorMensal: 1650.0,
    categoria: 'Veículo'
  },
  {
    id: 'desp_padrao_2',
    titulo: 'Seguro / Proteção Veicular',
    valorMensal: 260.0,
    categoria: 'Seguro'
  },
  {
    id: 'desp_padrao_3',
    titulo: 'IPVA e Licenciamento (mês)',
    valorMensal: 140.0,
    categoria: 'Impostos'
  },
  {
    id: 'desp_padrao_4',
    titulo: 'Plano de Internet Móvel',
    valorMensal: 79.9,
    categoria: 'Operacional'
  }
];

const DIAS_TRABALHADOS_PADRAO = 25;

/* ==========================================================================
   UTILITÁRIOS DE FORMATAÇÃO E SEGURANÇA
   ========================================================================== */

/**
 * Formata um número para moeda brasileira (R$ 0,00).
 * @param {number} valor
 * @returns {string}
 */
function formatarMoeda(valor) {
  const num = Number(valor);
  const seguro = Number.isFinite(num) ? num : 0;
  return seguro.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });
}

/**
 * Formata um número decimal no padrão PT-BR.
 * @param {number} valor
 * @param {number} [casas=1]
 * @returns {string}
 */
function formatarNumero(valor, casas = 1) {
  const num = Number(valor);
  const seguro = Number.isFinite(num) ? num : 0;
  return seguro.toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas
  });
}

/**
 * Sanitiza/escapa caracteres especiais de HTML para evitar XSS.
 * @param {string} texto
 * @returns {string}
 */
function escaparHTML(texto) {
  if (typeof texto !== 'string') return '';
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Gera um identificador único simples.
 * @param {string} [prefixo='reg']
 * @returns {string}
 */
function gerarId(prefixo = 'reg') {
  return `${prefixo}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/* ==========================================================================
   CONFIGURAÇÕES DO VEÍCULO E METAS
   ========================================================================== */

/**
 * Carrega as configurações do veículo e metas do localStorage.
 * @returns {Object}
 */
function carregarConfigVeiculo() {
  try {
    const chave = obterChavePorUsuario(CHAVE_CONFIG_VEICULO);
    const salvo = localStorage.getItem(chave);
    if (salvo === null) {
      if (obterIdUsuarioAtivo()) {
        salvarConfigVeiculo(CONFIG_VEICULO_PADRAO);
      }
      return { ...CONFIG_VEICULO_PADRAO };
    }
    const parsed = JSON.parse(salvo);
    return {
      ...CONFIG_VEICULO_PADRAO,
      ...(parsed && typeof parsed === 'object' ? parsed : {})
    };
  } catch (erro) {
    console.warn('Erro ao ler configurações do veículo:', erro);
    return { ...CONFIG_VEICULO_PADRAO };
  }
}

/**
 * Salva as configurações do veículo e metas no localStorage.
 * @param {Object} config
 */
function salvarConfigVeiculo(config) {
  try {
    localStorage.setItem(
      obterChavePorUsuario(CHAVE_CONFIG_VEICULO),
      JSON.stringify(config)
    );
  } catch (erro) {
    console.error('Erro ao salvar configurações do veículo:', erro);
  }
}

/* ==========================================================================
   HISTÓRICO DE CORRIDAS SIMULADAS
   ========================================================================== */

/**
 * Carrega a lista de corridas simuladas do localStorage.
 * @returns {Array<Object>}
 */
function carregarCorridas() {
  try {
    const salvo = localStorage.getItem(
      obterChavePorUsuario(CHAVE_HISTORICO_CORRIDAS)
    );
    if (salvo === null) {
      return [];
    }
    const lista = JSON.parse(salvo);
    return Array.isArray(lista) ? lista : [];
  } catch (erro) {
    console.warn('Erro ao ler histórico de corridas:', erro);
    return [];
  }
}

/**
 * Salva o array de corridas no localStorage.
 * @param {Array<Object>} lista
 */
function salvarCorridas(lista) {
  try {
    localStorage.setItem(
      obterChavePorUsuario(CHAVE_HISTORICO_CORRIDAS),
      JSON.stringify(lista)
    );
  } catch (erro) {
    console.error('Erro ao salvar histórico de corridas:', erro);
  }
}

/**
 * Adiciona uma nova corrida no início do histórico.
 * @param {Object} corrida
 * @returns {Array<Object>}
 */
function adicionarCorrida(corrida) {
  const lista = carregarCorridas();
  lista.unshift(corrida);
  salvarCorridas(lista);
  return lista;
}

/**
 * Remove uma corrida do histórico pelo ID.
 * @param {string} id
 * @returns {Array<Object>}
 */
function excluirCorridaStorage(id) {
  const lista = carregarCorridas().filter((c) => c.id !== id);
  salvarCorridas(lista);
  return lista;
}

/* ==========================================================================
   DESPESAS FIXAS MENSAIS E DIAS TRABALHADOS
   ========================================================================== */

/**
 * Carrega as despesas fixas mensais do localStorage.
 * @returns {Array<Object>}
 */
function carregarDespesasFixas() {
  try {
    const salvo = localStorage.getItem(
      obterChavePorUsuario(CHAVE_DESPESAS_FIXAS)
    );
    if (salvo === null) {
      if (obterIdUsuarioAtivo()) {
        salvarDespesasFixas(DESPESAS_FIXAS_PADRAO);
      }
      return DESPESAS_FIXAS_PADRAO.map((d) => ({ ...d }));
    }
    const lista = JSON.parse(salvo);
    return Array.isArray(lista) ? lista : [];
  } catch (erro) {
    console.warn('Erro ao ler despesas fixas:', erro);
    return DESPESAS_FIXAS_PADRAO.map((d) => ({ ...d }));
  }
}

/**
 * Salva as despesas fixas mensais no localStorage.
 * @param {Array<Object>} lista
 */
function salvarDespesasFixas(lista) {
  try {
    localStorage.setItem(
      obterChavePorUsuario(CHAVE_DESPESAS_FIXAS),
      JSON.stringify(lista)
    );
  } catch (erro) {
    console.error('Erro ao salvar despesas fixas:', erro);
  }
}

/**
 * Adiciona uma nova despesa fixa mensal.
 * @param {Object} despesa
 * @returns {Array<Object>}
 */
function adicionarDespesaFixa(despesa) {
  const lista = carregarDespesasFixas();
  lista.unshift(despesa);
  salvarDespesasFixas(lista);
  return lista;
}

/**
 * Exclui uma despesa fixa mensal pelo ID.
 * @param {string} id
 * @returns {Array<Object>}
 */
function excluirDespesaFixaStorage(id) {
  const lista = carregarDespesasFixas().filter((d) => d.id !== id);
  salvarDespesasFixas(lista);
  return lista;
}

/**
 * Carrega a quantidade de dias trabalhados no mês (15 a 30).
 * @returns {number}
 */
function carregarDiasTrabalhados() {
  try {
    const salvo = localStorage.getItem(
      obterChavePorUsuario(CHAVE_DIAS_TRABALHADOS)
    );
    if (salvo === null) return DIAS_TRABALHADOS_PADRAO;
    const dias = parseInt(salvo, 10);
    if (Number.isFinite(dias) && dias >= 15 && dias <= 30) {
      return dias;
    }
    return DIAS_TRABALHADOS_PADRAO;
  } catch (erro) {
    return DIAS_TRABALHADOS_PADRAO;
  }
}

/**
 * Salva os dias trabalhados no mês no localStorage.
 * @param {number} dias
 */
function salvarDiasTrabalhados(dias) {
  try {
    localStorage.setItem(
      obterChavePorUsuario(CHAVE_DIAS_TRABALHADOS),
      String(dias)
    );
  } catch (erro) {
    console.error('Erro ao salvar dias trabalhados:', erro);
  }
}

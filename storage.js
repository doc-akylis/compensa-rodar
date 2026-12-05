/* ==========================================================================
   STORAGE.JS — PERSISTÊNCIA v2, MIGRAÇÃO, BACKUP E INTEGRIDADE (localStorage)
   ========================================================================== */

const VERSAO_SCHEMA_ATUAL = 2;
const VERSAO_BACKUP_ATUAL = 2;

const PLATAFORMAS_SUPORTADAS = ['Uber', '99', 'InDrive', 'Particular'];

const MODELOS_RATEIO = {
  DIARIO: 'diario',
  POR_KM: 'por_km',
  POR_HORA: 'por_hora'
};

const STATUS_CORRIDA = {
  RECUSADA: 'recusada',
  ACEITA: 'aceita',
  CONCLUIDA: 'concluida',
  CANCELADA: 'cancelada'
};

const CHAVE_SESSAO_ATUAL = 'compensa_rodar_usuario_logado';
const CHAVE_SCHEMA_VERSAO = 'compensa_rodar_schema_versao';
const CHAVE_CONFIG_VEICULO = 'compensa_rodar_config_veiculo';
const CHAVE_CONFIG_PLATAFORMAS = 'compensa_rodar_config_plataformas';
const CHAVE_CONFIG_RATEIO = 'compensa_rodar_config_rateio';
const CHAVE_HISTORICO_CORRIDAS = 'compensa_rodar_historico_corridas';
const CHAVE_DESPESAS_FIXAS = 'compensa_rodar_despesas_fixas';
const CHAVE_DIAS_TRABALHADOS = 'compensa_rodar_dias_trabalhados';
const CHAVE_PREFERENCIAS = 'compensa_rodar_preferencias';
const CHAVE_METAS_FINANCEIRAS = 'compensa_rodar_metas_financeiras';
const CHAVE_LEGADO_GLOBAL_MIGRADO = 'compensa_rodar_legado_global_migrado';

const CONFIG_VEICULO_PADRAO = {
  versaoSchema: VERSAO_SCHEMA_ATUAL,
  modelo: 'Chevrolet Onix 1.0',
  precoCombustivel: 5.89,
  consumoMedio: 11.5,
  metaKmDiaria: 200,
  reservaManutencaoKm: 0.18,
  reservaPneusKm: 0.07,
  metaLucroKm: 1.5,
  metaLucroHora: 35.0
};

const CONFIG_PLATAFORMAS_PADRAO = {
  Uber: { modoValor: 'liquido', taxaPercentual: 0, taxaFixa: 0 },
  99: { modoValor: 'liquido', taxaPercentual: 0, taxaFixa: 0 },
  InDrive: { modoValor: 'liquido', taxaPercentual: 0, taxaFixa: 0 },
  Particular: { modoValor: 'liquido', taxaPercentual: 0, taxaFixa: 0 }
};

const CONFIG_RATEIO_PADRAO = {
  versaoSchema: VERSAO_SCHEMA_ATUAL,
  modelo: MODELOS_RATEIO.DIARIO,
  diasTrabalhadosMes: 25,
  kmMensalEstimado: 5000,
  horasMensaisEstimadas: 200
};

const PREFERENCIAS_PADRAO = {
  versaoSchema: VERSAO_SCHEMA_ATUAL,
  plataformaPadrao: 'Uber',
  ultimoBackupISO: null
};

const METAS_FINANCEIRAS_PADRAO = {
  versaoSchema: VERSAO_SCHEMA_ATUAL,
  metaDiariaFaturamento: { ativa: true, valor: 250.0 },
  metaDiariaLucro: { ativa: true, valor: 150.0 }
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

let ultimoErroPersistencia = null;
const observadoresPersistencia = [];

/* ==========================================================================
   OBSERVAÇÃO E ESTADO DE PERSISTÊNCIA
   ========================================================================== */

/**
 * Registra um ouvinte chamado quando ocorre falha de gravação ou recuperação.
 * @param {Function} callback
 */
function registrarObservadorPersistencia(callback) {
  if (typeof callback === 'function' && !observadoresPersistencia.includes(callback)) {
    observadoresPersistencia.push(callback);
  }
}

/**
 * Notifica ouvintes sobre falhas de persistência ou recuperação de dados.
 * @param {{ ok: boolean, tipo: string, codigo?: string, erro: string }} evento
 */
function notificarEventoPersistencia(evento) {
  ultimoErroPersistencia = evento;
  observadoresPersistencia.forEach((fn) => {
    try {
      fn(evento);
    } catch (_) {
      // Evita que erro em listener quebre a persistência
    }
  });
}

/**
 * Retorna o último erro/aviso de persistência ocorrido.
 * @returns {Object | null}
 */
function obterUltimoErroPersistencia() {
  return ultimoErroPersistencia;
}

/**
 * Limpa o registro do último erro de persistência.
 */
function limparUltimoErroPersistencia() {
  ultimoErroPersistencia = null;
}

/* ==========================================================================
   UTILITÁRIOS DE FORMATAÇÃO, SEGURANÇA E PARSING PT-BR
   ========================================================================== */

/**
 * Clona profundamente objetos simples JSON-safe.
 * @template T
 * @param {T} obj
 * @returns {T}
 */
function clonarDados(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  return JSON.parse(JSON.stringify(obj));
}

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

const LIMITE_NUMERICO_SEGURO = 1e12;

/**
 * Faz parsing estrito de números no padrão brasileiro ou internacional.
 * Nunca converte valores negativos ou inválidos silenciosamente para zero.
 * Rejeita valores astronomicamente inseguros (> 1e12).
 * @param {number | string | null | undefined} valor
 * @returns {{ valido: boolean, vazio: boolean, valor: number | null }}
 */
function parseNumeroBR(valor) {
  if (typeof valor === 'number') {
    if (Number.isFinite(valor) && Math.abs(valor) <= LIMITE_NUMERICO_SEGURO) {
      return { valido: true, vazio: false, valor };
    }
    return { valido: false, vazio: false, valor: null };
  }

  if (valor === null || valor === undefined) {
    return { valido: true, vazio: true, valor: null };
  }

  if (typeof valor !== 'string') {
    return { valido: false, vazio: false, valor: null };
  }

  const limpo = valor.trim().replace(/\s+/g, '');
  if (limpo === '') {
    return { valido: true, vazio: true, valor: null };
  }

  let normalizado = limpo;
  const temVirgula = limpo.includes(',');
  const temPonto = limpo.includes('.');

  if (temVirgula && temPonto) {
    if (/^[+-]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(limpo)) {
      normalizado = limpo.replace(/\./g, '').replace(',', '.');
    } else if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(limpo)) {
      normalizado = limpo.replace(/,/g, '');
    } else {
      return { valido: false, vazio: false, valor: null };
    }
  } else if (temVirgula) {
    if (/^[+-]?\d{1,3}(,\d{3}){2,}$/.test(limpo)) {
      normalizado = limpo.replace(/,/g, '');
    } else if (/^[+-]?\d+(,\d+)?$/.test(limpo)) {
      normalizado = limpo.replace(',', '.');
    } else {
      return { valido: false, vazio: false, valor: null };
    }
  } else {
    if (/^[+-]?\d{1,3}(\.\d{3}){2,}$/.test(limpo)) {
      normalizado = limpo.replace(/\./g, '');
    } else if (!/^[+-]?\d+(\.\d+)?$/.test(limpo)) {
      return { valido: false, vazio: false, valor: null };
    }
  }

  const num = Number(normalizado);
  if (!Number.isFinite(num) || Math.abs(num) > LIMITE_NUMERICO_SEGURO) {
    return { valido: false, vazio: false, valor: null };
  }

  return { valido: true, vazio: false, valor: num };
}

/* ==========================================================================
   IDENTIDADE DE USUÁRIO E CAMADA SEGURA DE LOCALSTORAGE
   ========================================================================== */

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
 * Gera a chave de localStorage isolada para o usuário ativo (ou informado).
 * @param {string} chaveBase
 * @param {string | null} [userIdExplicito]
 * @returns {string}
 */
function obterChavePorUsuario(chaveBase, userIdExplicito) {
  const userId =
    userIdExplicito !== undefined ? userIdExplicito : obterIdUsuarioAtivo();
  return userId ? `${chaveBase}__${userId}` : `${chaveBase}__anon`;
}

/**
 * Grava um valor JSON no localStorage retornando status explícito de sucesso/erro.
 * @param {string} chave
 * @param {*} valor
 * @returns {{ ok: boolean, codigo?: string, erro?: string }}
 */
function gravarStorageSeguro(chave, valor) {
  try {
    const serializado = JSON.stringify(valor);
    localStorage.setItem(chave, serializado);
    return { ok: true };
  } catch (erro) {
    const isQuota =
      erro &&
      (erro.name === 'QuotaExceededError' ||
        erro.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        erro.code === 22);
    const resultado = {
      ok: false,
      codigo: isQuota ? 'QUOTA_EXCEEDED' : 'STORAGE_ERROR',
      erro: isQuota
        ? 'Espaço de armazenamento local esgotado. Exporte um backup e libere espaço.'
        : 'Não foi possível salvar os dados no armazenamento local do navegador.'
    };
    notificarEventoPersistencia({
      ok: false,
      tipo: 'write',
      codigo: resultado.codigo,
      erro: resultado.erro
    });
    return resultado;
  }
}

/**
 * Lê e valida JSON do localStorage, recuperando dados corrompidos com segurança.
 * @template T
 * @param {string} chave
 * @param {T} valorPadrao
 * @returns {{ ok: boolean, encontrado: boolean, corrompido: boolean, dados: T, erro?: string }}
 */
function lerStorageSeguro(chave, valorPadrao) {
  let bruto = null;
  try {
    bruto = localStorage.getItem(chave);
  } catch (erro) {
    const msg = 'Não foi possível acessar o armazenamento local do navegador.';
    notificarEventoPersistencia({ ok: false, tipo: 'read', codigo: 'READ_ERROR', erro: msg });
    return {
      ok: false,
      encontrado: false,
      corrompido: false,
      dados: clonarDados(valorPadrao),
      erro: msg
    };
  }

  if (bruto === null) {
    return {
      ok: true,
      encontrado: false,
      corrompido: false,
      dados: clonarDados(valorPadrao)
    };
  }

  try {
    const parsed = JSON.parse(bruto);
    if (parsed === null || parsed === undefined) {
      return {
        ok: true,
        encontrado: true,
        corrompido: false,
        dados: clonarDados(valorPadrao)
      };
    }
    return {
      ok: true,
      encontrado: true,
      corrompido: false,
      dados: parsed
    };
  } catch (erro) {
    try {
      localStorage.setItem(`${chave}__corrompido_${Date.now()}`, bruto);
    } catch (_) {
      // Melhor esforço para preservar dado bruto corrompido
    }
    const msg =
      'Dados locais corrompidos foram detectados e isolados. Valores padrão seguros foram carregados.';
    notificarEventoPersistencia({
      ok: false,
      tipo: 'corrupted',
      codigo: 'CORRUPTED_JSON',
      erro: msg
    });
    return {
      ok: false,
      encontrado: true,
      corrompido: true,
      dados: clonarDados(valorPadrao),
      erro: msg
    };
  }
}

/* ==========================================================================
   NORMALIZADORES E MIGRAÇÃO DE SCHEMA (v1 -> v2)
   ========================================================================== */

/**
 * Normaliza configurações do veículo preservando dados válidos e migrando v1 -> v2.
 * @param {*} raw
 * @param {boolean} [deLegado=false]
 * @returns {Object}
 */
function normalizarConfigVeiculo(raw, deLegado = false) {
  const base = clonarDados(CONFIG_VEICULO_PADRAO);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }

  const temPneusExplicito =
    raw.reservaPneusKm !== undefined &&
    raw.reservaPneusKm !== null &&
    Number.isFinite(Number(raw.reservaPneusKm));

  const resultado = {
    versaoSchema: VERSAO_SCHEMA_ATUAL,
    modelo:
      typeof raw.modelo === 'string' && raw.modelo.trim()
        ? raw.modelo.trim()
        : base.modelo,
    precoCombustivel:
      Number.isFinite(Number(raw.precoCombustivel)) && Number(raw.precoCombustivel) >= 0
        ? Number(raw.precoCombustivel)
        : base.precoCombustivel,
    consumoMedio:
      Number.isFinite(Number(raw.consumoMedio)) && Number(raw.consumoMedio) > 0
        ? Number(raw.consumoMedio)
        : base.consumoMedio,
    metaKmDiaria:
      Number.isFinite(Number(raw.metaKmDiaria)) && Number(raw.metaKmDiaria) > 0
        ? Number(raw.metaKmDiaria)
        : base.metaKmDiaria,
    reservaManutencaoKm:
      Number.isFinite(Number(raw.reservaManutencaoKm)) && Number(raw.reservaManutencaoKm) >= 0
        ? Number(raw.reservaManutencaoKm)
        : base.reservaManutencaoKm,
    // Na migração v1 -> v2, evita somar reserva de pneus se a reserva antiga já unificava ambos
    reservaPneusKm: temPneusExplicito
      ? Math.max(0, Number(raw.reservaPneusKm))
      : deLegado || (!raw.versaoSchema && raw.reservaManutencaoKm !== undefined)
      ? 0
      : base.reservaPneusKm,
    depreciacaoKm:
      Number.isFinite(Number(raw.depreciacaoKm)) && Number(raw.depreciacaoKm) >= 0
        ? Number(raw.depreciacaoKm)
        : 0,
    hodometroAtualKm:
      Number.isFinite(Number(raw.hodometroAtualKm)) && Number(raw.hodometroAtualKm) >= 0
        ? Number(raw.hodometroAtualKm)
        : 0,
    metaLucroKm:
      Number.isFinite(Number(raw.metaLucroKm)) && Number(raw.metaLucroKm) > 0
        ? Number(raw.metaLucroKm)
        : base.metaLucroKm,
    metaLucroHora:
      Number.isFinite(Number(raw.metaLucroHora)) && Number(raw.metaLucroHora) > 0
        ? Number(raw.metaLucroHora)
        : base.metaLucroHora
  };

  return resultado;
}

/**
 * Normaliza configurações independentes das 4 plataformas.
 * @param {*} raw
 * @returns {Object}
 */
function normalizarConfigPlataformas(raw) {
  const base = clonarDados(CONFIG_PLATAFORMAS_PADRAO);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }

  PLATAFORMAS_SUPORTADAS.forEach((plat) => {
    const item = raw[plat];
    if (item && typeof item === 'object') {
      const modo = item.modoValor === 'bruto' ? 'bruto' : 'liquido';
      const pct = Number(item.taxaPercentual);
      const fixa = Number(item.taxaFixa);
      base[plat] = {
        modoValor: modo,
        taxaPercentual: Number.isFinite(pct) && pct >= 0 && pct < 100 ? Number(pct.toFixed(2)) : 0,
        taxaFixa: Number.isFinite(fixa) && fixa >= 0 ? Number(fixa.toFixed(2)) : 0
      };
    }
  });

  return base;
}

/**
 * Normaliza configurações do modelo de rateio de custos fixos.
 * @param {*} raw
 * @returns {Object}
 */
function normalizarConfigRateio(raw) {
  const base = clonarDados(CONFIG_RATEIO_PADRAO);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }

  const modelosValidos = Object.values(MODELOS_RATEIO);
  const modelo = modelosValidos.includes(raw.modelo) ? raw.modelo : base.modelo;
  const dias = parseInt(raw.diasTrabalhadosMes, 10);
  const kmMes = Number(raw.kmMensalEstimado);
  const horasMes = Number(raw.horasMensaisEstimadas);

  return {
    versaoSchema: VERSAO_SCHEMA_ATUAL,
    modelo,
    diasTrabalhadosMes:
      Number.isFinite(dias) && dias >= 1 && dias <= 31 ? dias : base.diasTrabalhadosMes,
    kmMensalEstimado:
      Number.isFinite(kmMes) && kmMes > 0 ? Number(kmMes.toFixed(1)) : base.kmMensalEstimado,
    horasMensaisEstimadas:
      Number.isFinite(horasMes) && horasMes > 0
        ? Number(horasMes.toFixed(1))
        : base.horasMensaisEstimadas
  };
}

/**
 * Normaliza lista de despesas fixas mensais.
 * @param {*} raw
 * @returns {Array<Object>}
 */
function normalizarDespesasFixas(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((d) => d && typeof d === 'object')
    .map((d) => ({
      id: typeof d.id === 'string' && d.id ? d.id : gerarId('desp'),
      titulo:
        typeof d.titulo === 'string' && d.titulo.trim()
          ? d.titulo.trim()
          : 'Despesa sem título',
      valorMensal:
        Number.isFinite(Number(d.valorMensal)) && Number(d.valorMensal) >= 0
          ? Number(Number(d.valorMensal).toFixed(2))
          : 0,
      categoria:
        typeof d.categoria === 'string' && d.categoria.trim()
          ? d.categoria.trim()
          : 'Outros'
    }));
}

/**
 * Normaliza preferências do aplicativo.
 * @param {*} raw
 * @returns {Object}
 */
function normalizarPreferencias(raw) {
  const base = clonarDados(PREFERENCIAS_PADRAO);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }
  return {
    versaoSchema: VERSAO_SCHEMA_ATUAL,
    plataformaPadrao: PLATAFORMAS_SUPORTADAS.includes(raw.plataformaPadrao)
      ? raw.plataformaPadrao
      : base.plataformaPadrao,
    ultimoBackupISO:
      typeof raw.ultimoBackupISO === 'string' && raw.ultimoBackupISO
        ? raw.ultimoBackupISO
        : null
  };
}

/**
 * Normaliza configurações de metas financeiras diárias (faturamento e lucro).
 * Preserva explicitamente valor 0 quando configurado pelo motorista.
 * @param {*} raw
 * @returns {Object}
 */
function normalizarMetasFinanceiras(raw) {
  const base = clonarDados(METAS_FINANCEIRAS_PADRAO);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }

  const normItem = (item, padrao) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ...padrao };
    }
    const val = Number(item.valor);
    return {
      ativa: item.ativa !== undefined ? Boolean(item.ativa) : padrao.ativa,
      valor: Number.isFinite(val) && val >= 0 ? Number(val.toFixed(2)) : padrao.valor
    };
  };

  return {
    versaoSchema: VERSAO_SCHEMA_ATUAL,
    metaDiariaFaturamento: normItem(raw.metaDiariaFaturamento, base.metaDiariaFaturamento),
    metaDiariaLucro: normItem(raw.metaDiariaLucro, base.metaDiariaLucro)
  };
}

/**
 * Migra um registro de corrida antigo (v1) ou normaliza um registro v2.
 * Registros v1 com status 'aceita' passam para estado pendente de confirmação,
 * preservando os dados originais em `legadoOriginal` sem inventar conclusão.
 * @param {Object} registro
 * @returns {Object}
 */
function migrarRegistroCorridaLegado(registro) {
  if (!registro || typeof registro !== 'object') {
    return null;
  }

  if (registro.versaoSchema >= VERSAO_SCHEMA_ATUAL && registro.estimativa) {
    const statusValido = Object.values(STATUS_CORRIDA).includes(registro.status)
      ? registro.status
      : STATUS_CORRIDA.ACEITA;
    return {
      ...registro,
      versaoSchema: VERSAO_SCHEMA_ATUAL,
      id: typeof registro.id === 'string' && registro.id ? registro.id : gerarId('ride'),
      plataforma: registro.plataforma || 'Uber',
      status: statusValido,
      migradoDeLegado: Boolean(registro.migradoDeLegado),
      pendenteConfirmacao: Boolean(registro.pendenteConfirmacao),
      realizado: statusValido === STATUS_CORRIDA.CONCLUIDA ? registro.realizado || null : null,
      cancelamento:
        statusValido === STATUS_CORRIDA.CANCELADA ? registro.cancelamento || null : null
    };
  }

  const valorInformado = Number(registro.valorBruto ?? registro.valorInformado) || 0;
  const kmEmbarque = Number(registro.kmEmbarque) || 0;
  const kmViagem = Number(registro.kmViagem) || 0;
  const distanciaTotal =
    Number(registro.distanciaTotal) || Number((kmEmbarque + kmViagem).toFixed(2));
  const tempoMin = Number(registro.tempoMin) || 0;
  const custoCombustivel = Number(registro.custoCombustivel) || 0;
  const custoManutencao = Number(registro.custoManutencao) || 0;
  const rateioCustoFixo = Number(registro.rateioCustoFixo) || 0;
  const custoTotal =
    Number(registro.custoTotal) ||
    Number((custoCombustivel + custoManutencao + rateioCustoFixo).toFixed(2));
  const lucroLiquido =
    registro.lucroLiquido !== undefined
      ? Number(registro.lucroLiquido) || 0
      : Number((valorInformado - custoTotal).toFixed(2));
  const liquidoKm =
    registro.liquidoKm !== undefined
      ? Number(registro.liquidoKm) || 0
      : distanciaTotal > 0
      ? Number((lucroLiquido / distanciaTotal).toFixed(2))
      : 0;
  const ganhoHora =
    registro.ganhoHora !== undefined
      ? Number(registro.ganhoHora) || 0
      : tempoMin > 0
      ? Number(((lucroLiquido / tempoMin) * 60).toFixed(2))
      : 0;

  let status = STATUS_CORRIDA.ACEITA;
  let pendenteConfirmacao = true;
  if (registro.status === STATUS_CORRIDA.RECUSADA) {
    status = STATUS_CORRIDA.RECUSADA;
    pendenteConfirmacao = false;
  } else if (registro.status === STATUS_CORRIDA.CANCELADA) {
    status = STATUS_CORRIDA.CANCELADA;
    pendenteConfirmacao = false;
  } else if (registro.status === STATUS_CORRIDA.CONCLUIDA && registro.realizado) {
    status = STATUS_CORRIDA.CONCLUIDA;
    pendenteConfirmacao = false;
  }

  const dataISO =
    typeof registro.dataHoraISO === 'string' && registro.dataHoraISO
      ? registro.dataHoraISO
      : new Date().toISOString();

  return {
    versaoSchema: VERSAO_SCHEMA_ATUAL,
    id: typeof registro.id === 'string' && registro.id ? registro.id : gerarId('ride'),
    dataHoraISO: dataISO,
    atualizadoEmISO: dataISO,
    plataforma: registro.plataforma || 'Uber',
    status,
    migradoDeLegado: true,
    pendenteConfirmacao,
    estimativa: {
      modoValor: 'liquido',
      valorInformado,
      taxaPercentual: 0,
      taxaFixa: 0,
      valorTaxa: 0,
      receitaConsiderada: valorInformado,
      kmEmbarque,
      kmViagem,
      kmAdicional: 0,
      distanciaTotal,
      tempoEmbarqueMin: 0,
      tempoViagemMin: tempoMin,
      tempoAdicionalMin: 0,
      tempoTotalMin: tempoMin,
      custoCombustivel,
      custoManutencao,
      custoPneus: 0,
      rateioCustoFixo,
      modeloRateio: MODELOS_RATEIO.DIARIO,
      custoTotal,
      lucroLiquido,
      liquidoKm,
      ganhoHora
    },
    realizado: status === STATUS_CORRIDA.CONCLUIDA ? registro.realizado : null,
    cancelamento: status === STATUS_CORRIDA.CANCELADA ? registro.cancelamento || null : null,
    legadoOriginal: clonarDados(registro)
  };
}

/* ==========================================================================
   MIGRAÇÃO COMPLETA POR USUÁRIO (IDEMPOTENTE)
   ========================================================================== */

/**
 * Executa migrações de v1 (global ou por usuário) para schema v2 de forma idempotente.
 * @param {string | null} [userIdExplicito]
 * @returns {{ ok: boolean, migrado: boolean, erro?: string }}
 */
function executarMigracoesUsuario(userIdExplicito) {
  const userId =
    userIdExplicito !== undefined ? userIdExplicito : obterIdUsuarioAtivo();
  if (!userId) {
    return { ok: true, migrado: false };
  }

  const chaveVersao = obterChavePorUsuario(CHAVE_SCHEMA_VERSAO, userId);
  const versaoLida = lerStorageSeguro(chaveVersao, 0);
  if (versaoLida.ok && Number(versaoLida.dados) >= VERSAO_SCHEMA_ATUAL) {
    return { ok: true, migrado: false };
  }

  const chaveVeiculo = obterChavePorUsuario(CHAVE_CONFIG_VEICULO, userId);
  const chavePlataformas = obterChavePorUsuario(CHAVE_CONFIG_PLATAFORMAS, userId);
  const chaveRateio = obterChavePorUsuario(CHAVE_CONFIG_RATEIO, userId);
  const chaveCorridas = obterChavePorUsuario(CHAVE_HISTORICO_CORRIDAS, userId);
  const chaveDespesas = obterChavePorUsuario(CHAVE_DESPESAS_FIXAS, userId);
  const chaveDias = obterChavePorUsuario(CHAVE_DIAS_TRABALHADOS, userId);
  const chavePrefs = obterChavePorUsuario(CHAVE_PREFERENCIAS, userId);
  const chaveMetas = obterChavePorUsuario(CHAVE_METAS_FINANCEIRAS, userId);

  let veiculoRes = lerStorageSeguro(chaveVeiculo, null);
  let corridasRes = lerStorageSeguro(chaveCorridas, null);
  let despesasRes = lerStorageSeguro(chaveDespesas, null);
  let diasRes = lerStorageSeguro(chaveDias, null);
  const plataformasRes = lerStorageSeguro(chavePlataformas, null);
  const rateioRes = lerStorageSeguro(chaveRateio, null);
  const prefsRes = lerStorageSeguro(chavePrefs, null);
  const metasRes = lerStorageSeguro(chaveMetas, null);

  // Migra chaves globais legadas (antes do isolamento por usuário) no máximo uma única vez
  const jaMigrouGlobal = localStorage.getItem(CHAVE_LEGADO_GLOBAL_MIGRADO) === '1';
  const usuarioSemDados =
    !veiculoRes.encontrado && !corridasRes.encontrado && !despesasRes.encontrado;

  let usouLegadoGlobal = false;
  if (!jaMigrouGlobal && usuarioSemDados) {
    const globalVeiculo = lerStorageSeguro(CHAVE_CONFIG_VEICULO, null);
    const globalCorridas = lerStorageSeguro(CHAVE_HISTORICO_CORRIDAS, null);
    const globalDespesas = lerStorageSeguro(CHAVE_DESPESAS_FIXAS, null);
    const globalDias = lerStorageSeguro(CHAVE_DIAS_TRABALHADOS, null);

    if (
      globalVeiculo.encontrado ||
      globalCorridas.encontrado ||
      globalDespesas.encontrado ||
      globalDias.encontrado
    ) {
      if (globalVeiculo.encontrado) veiculoRes = globalVeiculo;
      if (globalCorridas.encontrado) corridasRes = globalCorridas;
      if (globalDespesas.encontrado) despesasRes = globalDespesas;
      if (globalDias.encontrado) diasRes = globalDias;
      usouLegadoGlobal = true;
    }
  }

  const veiculoBruto = veiculoRes.encontrado ? veiculoRes.dados : null;
  const deLegado = Boolean(
    veiculoBruto && (!veiculoBruto.versaoSchema || veiculoBruto.versaoSchema < 2)
  );
  const veiculoNormalizado = normalizarConfigVeiculo(veiculoBruto, deLegado);

  const diasLegados =
    diasRes.encontrado && Number.isFinite(Number(diasRes.dados))
      ? Math.min(31, Math.max(1, parseInt(diasRes.dados, 10)))
      : DIAS_TRABALHADOS_PADRAO;

  let rateioNormalizado = rateioRes.encontrado
    ? normalizarConfigRateio(rateioRes.dados)
    : normalizarConfigRateio({
        ...CONFIG_RATEIO_PADRAO,
        diasTrabalhadosMes: diasLegados
      });

  if (!rateioRes.encontrado && diasRes.encontrado) {
    rateioNormalizado.diasTrabalhadosMes = diasLegados;
  }

  let despesasNormalizadas;
  if (despesasRes.encontrado && Array.isArray(despesasRes.dados)) {
    despesasNormalizadas = normalizarDespesasFixas(despesasRes.dados);
  } else if (
    veiculoBruto &&
    Number.isFinite(Number(veiculoBruto.custoFixoDiario)) &&
    Number(veiculoBruto.custoFixoDiario) > 0
  ) {
    // Se havia custo fixo diário no veículo legado sem lista de despesas, preserva em 1 item
    const valorMensalMigrado = Number(
      (Number(veiculoBruto.custoFixoDiario) * rateioNormalizado.diasTrabalhadosMes).toFixed(2)
    );
    despesasNormalizadas = [
      {
        id: 'desp_migrada_v1',
        titulo: 'Custo fixo diário migrado',
        valorMensal: valorMensalMigrado,
        categoria: 'Veículo'
      }
    ];
  } else {
    despesasNormalizadas = clonarDados(DESPESAS_FIXAS_PADRAO);
  }

  const corridasBrutas =
    corridasRes.encontrado && Array.isArray(corridasRes.dados) ? corridasRes.dados : [];
  const corridasMigradas = corridasBrutas
    .map((c) => migrarRegistroCorridaLegado(c))
    .filter(Boolean);

  const plataformasNormalizadas = normalizarConfigPlataformas(
    plataformasRes.encontrado ? plataformasRes.dados : null
  );
  const prefsNormalizadas = normalizarPreferencias(
    prefsRes.encontrado ? prefsRes.dados : null
  );
  const metasNormalizadas = normalizarMetasFinanceiras(
    metasRes.encontrado ? metasRes.dados : null
  );

  const gravacoes = [
    gravarStorageSeguro(chaveVeiculo, veiculoNormalizado),
    gravarStorageSeguro(chavePlataformas, plataformasNormalizadas),
    gravarStorageSeguro(chaveRateio, rateioNormalizado),
    gravarStorageSeguro(chaveDespesas, despesasNormalizadas),
    gravarStorageSeguro(chaveCorridas, corridasMigradas),
    gravarStorageSeguro(chavePrefs, prefsNormalizadas),
    gravarStorageSeguro(chaveMetas, metasNormalizadas)
  ];

  const falha = gravacoes.find((r) => !r.ok);
  if (falha) {
    return { ok: false, migrado: false, erro: falha.erro };
  }

  const versaoSalva = gravarStorageSeguro(chaveVersao, VERSAO_SCHEMA_ATUAL);
  if (!versaoSalva.ok) {
    return { ok: false, migrado: false, erro: versaoSalva.erro };
  }

  if (usouLegadoGlobal) {
    try {
      localStorage.setItem(CHAVE_LEGADO_GLOBAL_MIGRADO, '1');
    } catch (_) {
      // Não bloqueia conclusão da migração
    }
  }

  return { ok: true, migrado: true };
}

/* ==========================================================================
   CONFIGURAÇÕES DO VEÍCULO, METAS E PLATAFORMAS
   ========================================================================== */

/**
 * Carrega as configurações do veículo e metas do usuário ativo.
 * @returns {Object}
 */
function carregarConfigVeiculo() {
  const userId = obterIdUsuarioAtivo();
  const chave = obterChavePorUsuario(CHAVE_CONFIG_VEICULO, userId);
  const leitura = lerStorageSeguro(chave, CONFIG_VEICULO_PADRAO);

  if (!leitura.encontrado) {
    if (userId) {
      gravarStorageSeguro(chave, CONFIG_VEICULO_PADRAO);
    }
    return clonarDados(CONFIG_VEICULO_PADRAO);
  }

  return normalizarConfigVeiculo(
    leitura.dados,
    Boolean(leitura.dados && !leitura.dados.versaoSchema)
  );
}

/**
 * Salva as configurações do veículo e metas no localStorage.
 * @param {Object} config
 * @returns {{ ok: boolean, codigo?: string, erro?: string }}
 */
function salvarConfigVeiculo(config) {
  const normalizada = normalizarConfigVeiculo(config, false);
  return gravarStorageSeguro(obterChavePorUsuario(CHAVE_CONFIG_VEICULO), normalizada);
}

/**
 * Carrega configurações independentes das plataformas (Uber, 99, InDrive, Particular).
 * @returns {Object}
 */
function carregarConfigPlataformas() {
  const userId = obterIdUsuarioAtivo();
  const chave = obterChavePorUsuario(CHAVE_CONFIG_PLATAFORMAS, userId);
  const leitura = lerStorageSeguro(chave, CONFIG_PLATAFORMAS_PADRAO);

  if (!leitura.encontrado) {
    if (userId) {
      gravarStorageSeguro(chave, CONFIG_PLATAFORMAS_PADRAO);
    }
    return clonarDados(CONFIG_PLATAFORMAS_PADRAO);
  }

  return normalizarConfigPlataformas(leitura.dados);
}

/**
 * Salva configurações independentes das plataformas no localStorage.
 * @param {Object} configPlataformas
 * @returns {{ ok: boolean, codigo?: string, erro?: string }}
 */
function salvarConfigPlataformas(configPlataformas) {
  const normalizada = normalizarConfigPlataformas(configPlataformas);
  return gravarStorageSeguro(obterChavePorUsuario(CHAVE_CONFIG_PLATAFORMAS), normalizada);
}

/* ==========================================================================
   HISTÓRICO DE CORRIDAS (v2 COM CICLO DE VIDA)
   ========================================================================== */

/**
 * Carrega e normaliza a lista de corridas do usuário ativo.
 * @returns {Array<Object>}
 */
function carregarCorridas() {
  const chave = obterChavePorUsuario(CHAVE_HISTORICO_CORRIDAS);
  const leitura = lerStorageSeguro(chave, []);
  if (!Array.isArray(leitura.dados)) return [];
  return leitura.dados.map((c) => migrarRegistroCorridaLegado(c)).filter(Boolean);
}

/**
 * Salva o array de corridas no localStorage.
 * @param {Array<Object>} lista
 * @returns {{ ok: boolean, codigo?: string, erro?: string }}
 */
function salvarCorridas(lista) {
  const normalizada = Array.isArray(lista)
    ? lista.map((c) => migrarRegistroCorridaLegado(c)).filter(Boolean)
    : [];
  return gravarStorageSeguro(obterChavePorUsuario(CHAVE_HISTORICO_CORRIDAS), normalizada);
}

/**
 * Adiciona uma nova corrida no início do histórico.
 * @param {Object} corrida
 * @returns {{ ok: boolean, lista: Array<Object>, codigo?: string, erro?: string }}
 */
function adicionarCorrida(corrida) {
  const lista = carregarCorridas();
  const migrada = migrarRegistroCorridaLegado(corrida);
  if (!migrada) {
    return { ok: false, lista, erro: 'Registro de corrida inválido.' };
  }
  lista.unshift(migrada);
  const res = salvarCorridas(lista);
  return { ...res, lista: res.ok ? lista : carregarCorridas() };
}

/**
 * Atualiza uma corrida existente pelo ID.
 * @param {string} id
 * @param {Function} transformador
 * @returns {{ ok: boolean, lista: Array<Object>, corrida?: Object, erro?: string }}
 */
function atualizarCorridaStorage(id, transformador) {
  const lista = carregarCorridas();
  const idx = lista.findIndex((c) => c.id === id);
  if (idx === -1) {
    return { ok: false, lista, erro: 'Corrida não encontrada no histórico.' };
  }
  const atualizada = transformador(clonarDados(lista[idx]));
  if (!atualizada) {
    return { ok: false, lista, erro: 'Não foi possível atualizar os dados da corrida.' };
  }
  lista[idx] = migrarRegistroCorridaLegado(atualizada);
  const res = salvarCorridas(lista);
  return {
    ...res,
    corrida: lista[idx],
    lista: res.ok ? lista : carregarCorridas()
  };
}

/**
 * Remove uma corrida do histórico pelo ID.
 * @param {string} id
 * @returns {{ ok: boolean, lista: Array<Object>, codigo?: string, erro?: string }}
 */
function excluirCorridaStorage(id) {
  const lista = carregarCorridas().filter((c) => c.id !== id);
  const res = salvarCorridas(lista);
  return { ...res, lista: res.ok ? lista : carregarCorridas() };
}

/* ==========================================================================
   DESPESAS FIXAS MENSAIS, RATEIO E PREFERÊNCIAS
   ========================================================================== */

/**
 * Carrega as despesas fixas mensais do usuário ativo.
 * @returns {Array<Object>}
 */
function carregarDespesasFixas() {
  const userId = obterIdUsuarioAtivo();
  const chave = obterChavePorUsuario(CHAVE_DESPESAS_FIXAS, userId);
  const leitura = lerStorageSeguro(chave, DESPESAS_FIXAS_PADRAO);

  if (!leitura.encontrado) {
    if (userId) {
      gravarStorageSeguro(chave, DESPESAS_FIXAS_PADRAO);
    }
    return clonarDados(DESPESAS_FIXAS_PADRAO);
  }

  return normalizarDespesasFixas(leitura.dados);
}

/**
 * Salva as despesas fixas mensais no localStorage.
 * @param {Array<Object>} lista
 * @returns {{ ok: boolean, codigo?: string, erro?: string }}
 */
function salvarDespesasFixas(lista) {
  const normalizada = normalizarDespesasFixas(lista);
  return gravarStorageSeguro(obterChavePorUsuario(CHAVE_DESPESAS_FIXAS), normalizada);
}

/**
 * Adiciona uma nova despesa fixa mensal.
 * @param {Object} despesa
 * @returns {{ ok: boolean, lista: Array<Object>, codigo?: string, erro?: string }}
 */
function adicionarDespesaFixa(despesa) {
  const lista = carregarDespesasFixas();
  lista.unshift(despesa);
  const res = salvarDespesasFixas(lista);
  return { ...res, lista: res.ok ? lista : carregarDespesasFixas() };
}

/**
 * Exclui uma despesa fixa mensal pelo ID.
 * @param {string} id
 * @returns {{ ok: boolean, lista: Array<Object>, codigo?: string, erro?: string }}
 */
function excluirDespesaFixaStorage(id) {
  const lista = carregarDespesasFixas().filter((d) => d.id !== id);
  const res = salvarDespesasFixas(lista);
  return { ...res, lista: res.ok ? lista : carregarDespesasFixas() };
}

/**
 * Carrega a configuração do modelo de rateio de custos fixos.
 * @returns {Object}
 */
function carregarConfigRateio() {
  const userId = obterIdUsuarioAtivo();
  const chave = obterChavePorUsuario(CHAVE_CONFIG_RATEIO, userId);
  const leitura = lerStorageSeguro(chave, CONFIG_RATEIO_PADRAO);

  if (!leitura.encontrado) {
    // Tenta aproveitar chave legada de dias trabalhados se existir
    const diasLegado = lerStorageSeguro(
      obterChavePorUsuario(CHAVE_DIAS_TRABALHADOS, userId),
      DIAS_TRABALHADOS_PADRAO
    );
    const inicial = clonarDados(CONFIG_RATEIO_PADRAO);
    if (diasLegado.encontrado && Number.isFinite(Number(diasLegado.dados))) {
      const dias = parseInt(diasLegado.dados, 10);
      if (dias >= 1 && dias <= 31) inicial.diasTrabalhadosMes = dias;
    }
    if (userId) {
      gravarStorageSeguro(chave, inicial);
    }
    return inicial;
  }

  return normalizarConfigRateio(leitura.dados);
}

/**
 * Salva a configuração do modelo de rateio no localStorage.
 * @param {Object} configRateio
 * @returns {{ ok: boolean, codigo?: string, erro?: string }}
 */
function salvarConfigRateio(configRateio) {
  const normalizada = normalizarConfigRateio(configRateio);
  return gravarStorageSeguro(obterChavePorUsuario(CHAVE_CONFIG_RATEIO), normalizada);
}

/**
 * Mantido por compatibilidade: retorna dias trabalhados do rateio ativo.
 * @returns {number}
 */
function carregarDiasTrabalhados() {
  return carregarConfigRateio().diasTrabalhadosMes;
}

/**
 * Mantido por compatibilidade: atualiza dias trabalhados dentro do rateio ativo.
 * @param {number} dias
 * @returns {{ ok: boolean, codigo?: string, erro?: string }}
 */
function salvarDiasTrabalhados(dias) {
  const rateio = carregarConfigRateio();
  const parsed = parseInt(dias, 10);
  rateio.diasTrabalhadosMes =
    Number.isFinite(parsed) && parsed >= 1 && parsed <= 31 ? parsed : DIAS_TRABALHADOS_PADRAO;
  return salvarConfigRateio(rateio);
}

/**
 * Carrega as preferências do aplicativo para o usuário ativo.
 * @returns {Object}
 */
function carregarPreferencias() {
  const userId = obterIdUsuarioAtivo();
  const chave = obterChavePorUsuario(CHAVE_PREFERENCIAS, userId);
  const leitura = lerStorageSeguro(chave, PREFERENCIAS_PADRAO);

  if (!leitura.encontrado) {
    if (userId) {
      gravarStorageSeguro(chave, PREFERENCIAS_PADRAO);
    }
    return clonarDados(PREFERENCIAS_PADRAO);
  }

  return normalizarPreferencias(leitura.dados);
}

/**
 * Salva as preferências do aplicativo.
 * @param {Object} preferencias
 * @returns {{ ok: boolean, codigo?: string, erro?: string }}
 */
function salvarPreferencias(preferencias) {
  const normalizadas = normalizarPreferencias(preferencias);
  return gravarStorageSeguro(obterChavePorUsuario(CHAVE_PREFERENCIAS), normalizadas);
}

/**
 * Carrega as metas financeiras diárias do usuário ativo.
 * @returns {Object}
 */
function carregarMetasFinanceiras() {
  const userId = obterIdUsuarioAtivo();
  const chave = obterChavePorUsuario(CHAVE_METAS_FINANCEIRAS, userId);
  const leitura = lerStorageSeguro(chave, METAS_FINANCEIRAS_PADRAO);

  if (!leitura.encontrado) {
    if (userId) {
      gravarStorageSeguro(chave, METAS_FINANCEIRAS_PADRAO);
    }
    return clonarDados(METAS_FINANCEIRAS_PADRAO);
  }

  return normalizarMetasFinanceiras(leitura.dados);
}

/**
 * Salva as metas financeiras diárias do usuário ativo.
 * @param {Object} metas
 * @returns {{ ok: boolean, codigo?: string, erro?: string }}
 */
function salvarMetasFinanceiras(metas) {
  const normalizadas = normalizarMetasFinanceiras(metas);
  return gravarStorageSeguro(obterChavePorUsuario(CHAVE_METAS_FINANCEIRAS), normalizadas);
}

/* ==========================================================================
   BACKUP COMPLETO EM JSON, CHECKSUM E RESTAURAÇÃO COM ROLLBACK
   ========================================================================== */

/**
 * Serializa objeto com chaves ordenadas recursivamente para cálculo determinístico.
 * @param {*} valor
 * @returns {string}
 */
function serializarCanonico(valor) {
  if (valor === null || typeof valor !== 'object') {
    return JSON.stringify(valor);
  }
  if (Array.isArray(valor)) {
    return '[' + valor.map((item) => serializarCanonico(item)).join(',') + ']';
  }
  const chaves = Object.keys(valor).sort();
  return (
    '{' +
    chaves
      .map((k) => `${JSON.stringify(k)}:${serializarCanonico(valor[k])}`)
      .join(',') +
    '}'
  );
}

/**
 * Calcula checksum FNV-1a (32 bits hex) para detectar corrupção acidental ou
 * truncamento do arquivo de backup. Não garante autenticidade criptográfica.
 * @param {Object} dadosObjeto
 * @returns {string}
 */
function calcularChecksumSimples(dadosObjeto) {
  const texto = serializarCanonico(dadosObjeto);
  let hash = 0x811c9dc5;
  for (let i = 0; i < texto.length; i += 1) {
    hash ^= texto.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Gera o pacote completo de backup JSON do usuário ativo (sem senhas).
 * @param {Object | null} [perfilUsuario]
 * @returns {Object}
 */
function gerarBackupUsuario(perfilUsuario) {
  const dados = {
    configVeiculo: carregarConfigVeiculo(),
    configPlataformas: carregarConfigPlataformas(),
    configRateio: carregarConfigRateio(),
    despesasFixas: carregarDespesasFixas(),
    corridas: carregarCorridas(),
    preferencias: carregarPreferencias(),
    metasFinanceiras: carregarMetasFinanceiras()
  };

  let perfilSanitizado = null;
  if (perfilUsuario && typeof perfilUsuario === 'object') {
    const copiaPerfil = { ...perfilUsuario };
    delete copiaPerfil.senha;
    perfilSanitizado = copiaPerfil;
  }

  return {
    app: 'compensa-rodar',
    versaoBackup: VERSAO_BACKUP_ATUAL,
    versaoSchema: VERSAO_SCHEMA_ATUAL,
    exportadoEmISO: new Date().toISOString(),
    perfil: perfilSanitizado,
    dados,
    integridade: {
      totalCorridas: dados.corridas.length,
      totalDespesas: dados.despesasFixas.length,
      checksum: calcularChecksumSimples(dados)
    }
  };
}

/**
 * Valida e normaliza um arquivo/objeto de backup (suporta v2 e formatos antigos v1).
 * @param {string | Object} conteudo
 * @returns {{ valido: boolean, versaoOrigem?: number, avisos?: Array<string>, erros?: Array<string>, resumo?: Object, backupNormalizado?: Object }}
 */
function validarBackup(conteudo) {
  let obj = conteudo;
  if (typeof conteudo === 'string') {
    try {
      obj = JSON.parse(conteudo);
    } catch (_) {
      return {
        valido: false,
        erros: ['O arquivo selecionado não contém um JSON válido.']
      };
    }
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return {
      valido: false,
      erros: ['Estrutura de backup inválida: o conteúdo raiz deve ser um objeto JSON.']
    };
  }

  if (obj.app && obj.app !== 'compensa-rodar') {
    return {
      valido: false,
      erros: ['Este arquivo pertence a outro aplicativo e não é compatível com o Compensa Rodar?.']
    };
  }

  const avisos = [];
  const versaoOrigem = Number(obj.versaoBackup || obj.versaoSchema || 1);

  // Aceita tanto formato v2 (obj.dados) quanto exportações antigas achatadas (v1)
  const bruto = obj.dados && typeof obj.dados === 'object' ? obj.dados : obj;

  const temSecaoReconhecida = Boolean(
    bruto.configVeiculo ||
      bruto.config_veiculo ||
      bruto.corridas ||
      bruto.historico ||
      bruto.despesasFixas ||
      bruto.despesas
  );

  if (!temSecaoReconhecida) {
    return {
      valido: false,
      erros: ['Backup vazio ou incompatível: nenhuma seção conhecida do aplicativo foi encontrada.']
    };
  }

  if (
    versaoOrigem >= 2 &&
    obj.integridade &&
    typeof obj.integridade.checksum === 'string' &&
    obj.dados
  ) {
    const esperado = calcularChecksumSimples(obj.dados);
    if (esperado !== obj.integridade.checksum) {
      return {
        valido: false,
        erros: ['Falha na detecção de corrupção (checksum FNV-1a divergente). O arquivo pode estar corrompido ou alterado.']
      };
    }
  } else if (versaoOrigem >= 2 && obj.dados) {
    avisos.push('Backup v2 sem checksum FNV-1a para detecção de corrupção acidental.');
  } else if (versaoOrigem < 2) {
    avisos.push('Backup em formato antigo (v1): os dados serão migrados automaticamente para o formato v2.');
  }

  if (bruto.corridas !== undefined && !Array.isArray(bruto.corridas)) {
    return {
      valido: false,
      erros: ['Seção de histórico/corridas inválida: esperada uma lista.']
    };
  }
  if (bruto.historico !== undefined && !Array.isArray(bruto.historico)) {
    return {
      valido: false,
      erros: ['Seção de histórico/corridas inválida: esperada uma lista.']
    };
  }
  if (bruto.despesasFixas !== undefined && !Array.isArray(bruto.despesasFixas)) {
    return {
      valido: false,
      erros: ['Seção de despesas fixas inválida: esperada uma lista.']
    };
  }
  if (bruto.despesas !== undefined && !Array.isArray(bruto.despesas)) {
    return {
      valido: false,
      erros: ['Seção de despesas fixas inválida: esperada uma lista.']
    };
  }

  const configVeiculoBruta = bruto.configVeiculo || bruto.config_veiculo || null;
  if (
    configVeiculoBruta !== null &&
    (typeof configVeiculoBruta !== 'object' || Array.isArray(configVeiculoBruta))
  ) {
    return {
      valido: false,
      erros: ['Seção de configuração do veículo inválida.']
    };
  }

  const corridasBrutas = Array.isArray(bruto.corridas)
    ? bruto.corridas
    : Array.isArray(bruto.historico)
    ? bruto.historico
    : [];
  const despesasBrutas = Array.isArray(bruto.despesasFixas)
    ? bruto.despesasFixas
    : Array.isArray(bruto.despesas)
    ? bruto.despesas
    : [];

  const configVeiculo = normalizarConfigVeiculo(configVeiculoBruta, versaoOrigem < 2);
  const configPlataformas = normalizarConfigPlataformas(bruto.configPlataformas || null);
  const configRateio = normalizarConfigRateio(
    bruto.configRateio ||
      (bruto.diasTrabalhados !== undefined
        ? { ...CONFIG_RATEIO_PADRAO, diasTrabalhadosMes: bruto.diasTrabalhados }
        : null)
  );
  const despesasFixas = normalizarDespesasFixas(despesasBrutas);
  const corridas = corridasBrutas.map((c) => migrarRegistroCorridaLegado(c)).filter(Boolean);
  const preferencias = normalizarPreferencias(bruto.preferencias || null);
  const metasFinanceiras = normalizarMetasFinanceiras(bruto.metasFinanceiras || null);

  if (corridasBrutas.length !== corridas.length) {
    avisos.push('Alguns registros de corrida inválidos no backup foram ignorados durante a validação.');
  }

  const perfilOrigem =
    obj.perfil && typeof obj.perfil === 'object'
      ? {
          nome: typeof obj.perfil.nome === 'string' ? obj.perfil.nome : '',
          email: typeof obj.perfil.email === 'string' ? obj.perfil.email : ''
        }
      : null;

  try {
    const sessaoRaw = localStorage.getItem(CHAVE_SESSAO_ATUAL);
    const perfilAtivo = sessaoRaw ? JSON.parse(sessaoRaw) : null;
    if (
      perfilOrigem &&
      perfilOrigem.email &&
      perfilAtivo &&
      perfilAtivo.email &&
      perfilOrigem.email.toLowerCase() !== String(perfilAtivo.email).toLowerCase()
    ) {
      avisos.push(
        `Este backup foi exportado pelo perfil "${perfilOrigem.nome || perfilOrigem.email}" (${perfilOrigem.email}) e será importado no perfil ativo.`
      );
    }
  } catch (_) {
    // Ignora falha ao ler perfil ativo durante prévia
  }

  const dadosNormalizados = {
    configVeiculo,
    configPlataformas,
    configRateio,
    despesasFixas,
    corridas,
    preferencias,
    metasFinanceiras
  };

  return {
    valido: true,
    versaoOrigem,
    avisos,
    resumo: {
      modeloVeiculo: configVeiculo.modelo,
      totalCorridas: corridas.length,
      totalDespesas: despesasFixas.length,
      modeloRateio: configRateio.modelo,
      exportadoEmISO: obj.exportadoEmISO || null,
      perfilOrigem
    },
    backupNormalizado: {
      app: 'compensa-rodar',
      versaoBackup: VERSAO_BACKUP_ATUAL,
      versaoSchema: VERSAO_SCHEMA_ATUAL,
      exportadoEmISO: obj.exportadoEmISO || new Date().toISOString(),
      dados: dadosNormalizados
    }
  };
}

/**
 * Restaura um backup validado para o usuário ativo com rollback atômico em caso de erro.
 * @param {string | Object} conteudoOuValidacao
 * @returns {{ ok: boolean, restaurado: boolean, erro?: string, avisos?: Array<string>, resumo?: Object }}
 */
function restaurarBackup(conteudoOuValidacao) {
  const validacao =
    conteudoOuValidacao && conteudoOuValidacao.backupNormalizado
      ? conteudoOuValidacao
      : validarBackup(conteudoOuValidacao);

  if (!validacao || !validacao.valido || !validacao.backupNormalizado) {
    return {
      ok: false,
      restaurado: false,
      erro: (validacao && validacao.erros && validacao.erros[0]) || 'Backup inválido.'
    };
  }

  const userId = obterIdUsuarioAtivo();
  const chavesSnapshot = [
    obterChavePorUsuario(CHAVE_CONFIG_VEICULO, userId),
    obterChavePorUsuario(CHAVE_CONFIG_PLATAFORMAS, userId),
    obterChavePorUsuario(CHAVE_CONFIG_RATEIO, userId),
    obterChavePorUsuario(CHAVE_DESPESAS_FIXAS, userId),
    obterChavePorUsuario(CHAVE_HISTORICO_CORRIDAS, userId),
    obterChavePorUsuario(CHAVE_PREFERENCIAS, userId),
    obterChavePorUsuario(CHAVE_METAS_FINANCEIRAS, userId),
    obterChavePorUsuario(CHAVE_SCHEMA_VERSAO, userId)
  ];

  // Snapshot prévio para rollback se qualquer gravação falhar
  const snapshot = {};
  chavesSnapshot.forEach((chave) => {
    try {
      snapshot[chave] = localStorage.getItem(chave);
    } catch (_) {
      snapshot[chave] = null;
    }
  });

  const { dados } = validacao.backupNormalizado;
  const etapasGravacao = [
    [chavesSnapshot[0], dados.configVeiculo],
    [chavesSnapshot[1], dados.configPlataformas],
    [chavesSnapshot[2], dados.configRateio],
    [chavesSnapshot[3], dados.despesasFixas],
    [chavesSnapshot[4], dados.corridas],
    [chavesSnapshot[5], dados.preferencias],
    [chavesSnapshot[6], dados.metasFinanceiras || clonarDados(METAS_FINANCEIRAS_PADRAO)],
    [chavesSnapshot[7], VERSAO_SCHEMA_ATUAL]
  ];

  let falha = null;
  let indiceFalha = -1;
  for (let i = 0; i < etapasGravacao.length; i += 1) {
    const [chave, valor] = etapasGravacao[i];
    const res = gravarStorageSeguro(chave, valor);
    if (!res.ok) {
      falha = res;
      indiceFalha = i;
      break;
    }
  }
  if (falha) {
    // Rollback apenas das chaves efetivamente tocadas até o ponto da falha
    for (let i = 0; i < indiceFalha; i += 1) {
      const chave = chavesSnapshot[i];
      try {
        if (snapshot[chave] === null) {
          localStorage.removeItem(chave);
        } else {
          localStorage.setItem(chave, snapshot[chave]);
        }
      } catch (_) {
        // Melhor esforço no rollback
      }
    }
    return {
      ok: false,
      restaurado: false,
      erro: falha.erro || 'Falha ao gravar dados restaurados. Estado anterior preservado.'
    };
  }

  return {
    ok: true,
    restaurado: true,
    avisos: validacao.avisos || [],
    resumo: validacao.resumo
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    VERSAO_SCHEMA_ATUAL,
    VERSAO_BACKUP_ATUAL,
    PLATAFORMAS_SUPORTADAS,
    MODELOS_RATEIO,
    STATUS_CORRIDA,
    CHAVE_SESSAO_ATUAL,
    CHAVE_SCHEMA_VERSAO,
    CHAVE_CONFIG_VEICULO,
    CHAVE_CONFIG_PLATAFORMAS,
    CHAVE_CONFIG_RATEIO,
    CHAVE_HISTORICO_CORRIDAS,
    CHAVE_DESPESAS_FIXAS,
    CHAVE_DIAS_TRABALHADOS,
    CHAVE_PREFERENCIAS,
    CHAVE_METAS_FINANCEIRAS,
    CHAVE_LEGADO_GLOBAL_MIGRADO,
    CONFIG_VEICULO_PADRAO,
    CONFIG_PLATAFORMAS_PADRAO,
    CONFIG_RATEIO_PADRAO,
    PREFERENCIAS_PADRAO,
    METAS_FINANCEIRAS_PADRAO,
    DESPESAS_FIXAS_PADRAO,
    DIAS_TRABALHADOS_PADRAO,
    registrarObservadorPersistencia,
    obterUltimoErroPersistencia,
    limparUltimoErroPersistencia,
    formatarMoeda,
    formatarNumero,
    escaparHTML,
    gerarId,
    parseNumeroBR,
    obterIdUsuarioAtivo,
    obterChavePorUsuario,
    gravarStorageSeguro,
    lerStorageSeguro,
    normalizarConfigVeiculo,
    normalizarConfigPlataformas,
    normalizarConfigRateio,
    normalizarDespesasFixas,
    normalizarPreferencias,
    normalizarMetasFinanceiras,
    migrarRegistroCorridaLegado,
    executarMigracoesUsuario,
    carregarConfigVeiculo,
    salvarConfigVeiculo,
    carregarConfigPlataformas,
    salvarConfigPlataformas,
    carregarCorridas,
    salvarCorridas,
    adicionarCorrida,
    atualizarCorridaStorage,
    excluirCorridaStorage,
    carregarDespesasFixas,
    salvarDespesasFixas,
    adicionarDespesaFixa,
    excluirDespesaFixaStorage,
    carregarConfigRateio,
    salvarConfigRateio,
    carregarDiasTrabalhados,
    salvarDiasTrabalhados,
    carregarPreferencias,
    salvarPreferencias,
    carregarMetasFinanceiras,
    salvarMetasFinanceiras,
    calcularChecksumSimples,
    gerarBackupUsuario,
    validarBackup,
    restaurarBackup
  };
}

/* ==========================================================================
   SRC/DOMAIN/ENTITIES.JS — MODELO DE DOMÍNIO CENTRALIZADO E POLÍTICAS v3
   ========================================================================== */

(function (root) {
  const DOMINIO_POLITICAS = {
    versaoDominio: 3,
    moeda: 'BRL',
    precisaoMonetaria: 2,
    unidadeMonetariaMinima: 'centavo_BRL',
    politicaArredondamento: 'HALF_UP',
    fusoHorario: 'local_dispositivo',
    formatoDataChave: 'YYYY-MM-DD',
    unidadeDistancia: 'km',
    unidadeTempo: 'min',
    origensDados: [
      'manual',
      'ocr_android',
      'deep_link',
      'importacao_csv',
      'importacao_json',
      'migracao_legada',
      'sincronizacao'
    ]
  };

  const STATUS_CORRIDA_V3 = {
    OFERTADA: 'ofertada',
    ACEITA: 'aceita',
    RECUSADA: 'recusada',
    CONCLUIDA: 'concluida',
    CANCELADA: 'cancelada'
  };

  const TRANSICOES_CORRIDA_VALIDAS = {
    ofertada: ['aceita', 'recusada'],
    aceita: ['concluida', 'cancelada'],
    recusada: [],
    concluida: [],
    cancelada: []
  };

  const CATEGORIAS_MANUTENCAO = [
    { id: 'oleo_filtros', rotulo: 'Óleo e filtros' },
    { id: 'pneus', rotulo: 'Pneus' },
    { id: 'freios', rotulo: 'Freios' },
    { id: 'suspensao', rotulo: 'Suspensão' },
    { id: 'alinhamento', rotulo: 'Alinhamento' },
    { id: 'bateria', rotulo: 'Bateria' },
    { id: 'revisoes', rotulo: 'Revisões' },
    { id: 'documentacao', rotulo: 'Documentação' },
    { id: 'seguro', rotulo: 'Seguro' },
    { id: 'outros', rotulo: 'Outros serviços' }
  ];

  const TIPOS_COMBUSTIVEL = ['Gasolina', 'Etanol', 'GNV', 'Diesel', 'Elétrico'];

  const CATEGORIAS_DESPESA_PADRAO = [
    { id: 'combustivel', rotulo: 'Combustível', escopo: 'operacional' },
    { id: 'manutencao', rotulo: 'Manutenção', escopo: 'operacional' },
    { id: 'lavagem', rotulo: 'Lavagem / Higienização', escopo: 'operacional' },
    { id: 'pedagio_estacionamento', rotulo: 'Pedágio / Estacionamento', escopo: 'operacional' },
    { id: 'alimentacao_rua', rotulo: 'Alimentação na rua', escopo: 'operacional' },
    { id: 'internet_celular', rotulo: 'Internet / Celular', escopo: 'operacional' },
    { id: 'aluguel_parcela', rotulo: 'Parcela / Aluguel', escopo: 'operacional' },
    { id: 'seguro_ipva', rotulo: 'Seguro / IPVA', escopo: 'operacional' },
    { id: 'moradia', rotulo: 'Moradia / Contas', escopo: 'pessoal' },
    { id: 'mercado_familia', rotulo: 'Mercado / Família', escopo: 'pessoal' },
    { id: 'saude_lazer', rotulo: 'Saúde / Lazer', escopo: 'pessoal' },
    { id: 'outros_pessoal', rotulo: 'Outros Pessoais', escopo: 'pessoal' }
  ];

  const RECORRENCIAS_VALIDAS = ['unica', 'diaria', 'semanal', 'mensal', 'anual'];

  const ORIGENS_CONTABEIS = {
    MANUAL: 'manual',
    CORRIDA: 'corrida',
    ABASTECIMENTO: 'abastecimento',
    MANUTENCAO: 'manutencao',
    DESPESA_FIXA: 'despesa_fixa'
  };

  function gerarIdDominio(prefixo) {
    if (typeof gerarId === 'function') return gerarId(prefixo);
    return `${prefixo}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function dataHojeLocalYYYYMMDD(ref = new Date()) {
    const d = ref instanceof Date && !Number.isNaN(ref.getTime()) ? ref : new Date();
    const ano = d.getFullYear();
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
  }

  function validarDataYYYYMMDD(str) {
    if (typeof str !== 'string') return false;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!m) return false;
    const ano = Number(m[1]);
    const mes = Number(m[2]);
    const dia = Number(m[3]);
    const dt = new Date(ano, mes - 1, dia);
    return dt.getFullYear() === ano && dt.getMonth() === mes - 1 && dt.getDate() === dia;
  }

  function lerNumeroDominio(raw) {
    if (typeof parseNumeroBR === 'function') return parseNumeroBR(raw);
    if (typeof raw === 'number') {
      return Number.isFinite(raw)
        ? { valido: true, vazio: false, valor: raw }
        : { valido: false, vazio: false, valor: null };
    }
    if (raw === null || raw === undefined || String(raw).trim() === '') {
      return { valido: true, vazio: true, valor: null };
    }
    const limpo = String(raw).trim().replace(',', '.');
    const n = Number(limpo);
    return Number.isFinite(n)
      ? { valido: true, vazio: false, valor: n }
      : { valido: false, vazio: false, valor: null };
  }

  /**
   * Valida transição na máquina de estados de corrida/oferta.
   * @param {string} statusAtual
   * @param {string} novoStatus
   * @returns {{ ok: boolean, erro?: string }}
   */
  function validarTransicaoStatusCorrida(statusAtual, novoStatus) {
    const atual = String(statusAtual || '').trim();
    const proximo = String(novoStatus || '').trim();
    const permitidos = TRANSICOES_CORRIDA_VALIDAS[atual];
    if (!permitidos) {
      return { ok: false, erro: `Estado atual inválido: "${atual}".` };
    }
    if (!permitidos.includes(proximo)) {
      return {
        ok: false,
        erro: `Transição inválida de "${atual}" para "${proximo}". Permitidas: ${permitidos.join(', ') || 'nenhuma (estado terminal)'}.`
      };
    }
    return { ok: true };
  }

  /**
   * Cria e valida entidade Veículo (com suporte a depreciação/km e hodômetro atual).
   */
  function criarVeiculoEntidade(dados = {}) {
    const erros = [];
    const modelo = String(dados.modelo || '').trim().slice(0, 80);
    if (!modelo) erros.push('Informe o modelo do veículo.');

    const placa = String(dados.placa || '').trim().toUpperCase().slice(0, 12);
    const ano = dados.ano ? Number(dados.ano) : null;
    if (ano !== null && (!Number.isInteger(ano) || ano < 1970 || ano > 2035)) {
      erros.push('Ano do veículo fora da faixa válida.');
    }

    const pComb = lerNumeroDominio(dados.precoCombustivel ?? 5.89);
    const pCons = lerNumeroDominio(dados.consumoMedio ?? 11.5);
    const pManut = lerNumeroDominio(dados.reservaManutencaoKm ?? 0.18);
    const pPneus = lerNumeroDominio(dados.reservaPneusKm ?? 0.07);
    const pDeprec = lerNumeroDominio(dados.depreciacaoKm ?? 0);
    const pMetaKm = lerNumeroDominio(dados.metaKmDiaria ?? 200);
    const pMetaLucroKm = lerNumeroDominio(dados.metaLucroKm ?? 1.5);
    const pMetaLucroHora = lerNumeroDominio(dados.metaLucroHora ?? 35);
    const pHodo = lerNumeroDominio(dados.hodometroAtualKm ?? 0);

    if (!pComb.valido || pComb.vazio || pComb.valor < 0) erros.push('Preço de combustível inválido.');
    if (!pCons.valido || pCons.vazio || pCons.valor <= 0) erros.push('Consumo médio deve ser maior que zero.');
    if (!pManut.valido || pManut.vazio || pManut.valor < 0) erros.push('Reserva de manutenção inválida.');
    if (!pPneus.valido || pPneus.vazio || pPneus.valor < 0) erros.push('Reserva de pneus inválida.');
    if (!pDeprec.valido || pDeprec.vazio || pDeprec.valor < 0) erros.push('Depreciação por km não pode ser negativa.');
    if (!pMetaKm.valido || pMetaKm.vazio || pMetaKm.valor <= 0) erros.push('Meta diária de km deve ser maior que zero.');
    if (!pMetaLucroKm.valido || pMetaLucroKm.vazio || pMetaLucroKm.valor <= 0) erros.push('Meta de R$/km deve ser maior que zero.');
    if (!pMetaLucroHora.valido || pMetaLucroHora.vazio || pMetaLucroHora.valor <= 0) erros.push('Meta de R$/hora deve ser maior que zero.');
    if (!pHodo.valido || pHodo.vazio || pHodo.valor < 0) erros.push('Hodômetro atual não pode ser negativo.');

    if (erros.length > 0) return { ok: false, erros };

    const agora = new Date().toISOString();
    return {
      ok: true,
      dados: {
        id: dados.id || gerarIdDominio('veh'),
        modelo,
        placa,
        ano,
        combustivelPadrao: TIPOS_COMBUSTIVEL.includes(dados.combustivelPadrao)
          ? dados.combustivelPadrao
          : 'Gasolina',
        precoCombustivel: Number(pComb.valor.toFixed(2)),
        consumoMedio: Number(pCons.valor.toFixed(2)),
        reservaManutencaoKm: Number(pManut.valor.toFixed(2)),
        reservaPneusKm: Number(pPneus.valor.toFixed(2)),
        depreciacaoKm: Number(pDeprec.valor.toFixed(2)),
        metaKmDiaria: Number(pMetaKm.valor.toFixed(1)),
        metaLucroKm: Number(pMetaLucroKm.valor.toFixed(2)),
        metaLucroHora: Number(pMetaLucroHora.valor.toFixed(2)),
        hodometroAtualKm: Number(pHodo.valor.toFixed(1)),
        ativo: dados.ativo !== false,
        criadoEmISO: dados.criadoEmISO || agora,
        atualizadoEmISO: agora
      }
    };
  }

  /**
   * Cria entidade Oferta rastreável (manual, OCR Android, deep link, etc.).
   */
  function criarOfertaEntidade(dados = {}) {
    const erros = [];
    const plataforma = ['Uber', '99', 'InDrive', 'Particular'].includes(dados.plataforma)
      ? dados.plataforma
      : 'Uber';
    const pValor = lerNumeroDominio(dados.valorInformado);
    if (!pValor.valido || pValor.vazio || pValor.valor <= 0) {
      erros.push('Valor da oferta deve ser maior que zero.');
    }

    const pDist = lerNumeroDominio(dados.distanciaTotalKm ?? 0);
    const pTempo = lerNumeroDominio(dados.tempoTotalMin ?? 0);
    if (!pDist.valido || (!pDist.vazio && pDist.valor < 0)) erros.push('Distância da oferta inválida.');
    if (!pTempo.valido || (!pTempo.vazio && pTempo.valor < 0)) erros.push('Tempo da oferta inválido.');

    if (erros.length > 0) return { ok: false, erros };

    const origem = DOMINIO_POLITICAS.origensDados.includes(dados.origem)
      ? dados.origem
      : 'manual';
    const status = Object.values(STATUS_CORRIDA_V3).includes(dados.status)
      ? dados.status
      : STATUS_CORRIDA_V3.OFERTADA;

    const agora = new Date().toISOString();
    const valorCentavos =
      typeof paraCentavos === 'function'
        ? paraCentavos(pValor.valor)
        : Math.round(pValor.valor * 100);

    return {
      ok: true,
      dados: {
        id: dados.id || gerarIdDominio('ofr'),
        corridaId: dados.corridaId || null,
        veiculoId: dados.veiculoId || 'veh_principal',
        plataforma,
        origem,
        status,
        valorInformado: Number(pValor.valor.toFixed(2)),
        valorCentavos,
        distanciaTotalKm: pDist.vazio ? 0 : Number(pDist.valor.toFixed(2)),
        tempoTotalMin: pTempo.vazio ? 0 : Math.round(pTempo.valor),
        veredito: dados.veredito || 'aguardando',
        lucroEstimado: Number(Number(dados.lucroEstimado || 0).toFixed(2)),
        regiaoOrigem: String(dados.regiaoOrigem || '').trim().slice(0, 80),
        regiaoDestino: String(dados.regiaoDestino || '').trim().slice(0, 80),
        observacoes: String(dados.observacoes || '').trim().slice(0, 140),
        criadoEmISO: dados.criadoEmISO || agora,
        atualizadoEmISO: agora
      }
    };
  }

  /**
   * Cria registro imutável de auditoria de alterações financeiras.
   */
  function criarRegistroAuditoria({
    entidade,
    entidadeId,
    acao,
    origem = 'manual',
    resumo = '',
    antes = null,
    depois = null
  }) {
    return {
      id: gerarIdDominio('aud'),
      timestampISO: new Date().toISOString(),
      entidade: String(entidade || 'sistema'),
      entidadeId: String(entidadeId || ''),
      acao: String(acao || 'atualizar'),
      origem: DOMINIO_POLITICAS.origensDados.includes(origem) ? origem : 'manual',
      resumo: String(resumo || '').slice(0, 160),
      antes,
      depois
    };
  }

  const EntitiesDomain = {
    DOMINIO_POLITICAS,
    STATUS_CORRIDA_V3,
    TRANSICOES_CORRIDA_VALIDAS,
    CATEGORIAS_MANUTENCAO,
    TIPOS_COMBUSTIVEL,
    CATEGORIAS_DESPESA_PADRAO,
    RECORRENCIAS_VALIDAS,
    ORIGENS_CONTABEIS,
    gerarIdDominio,
    dataHojeLocalYYYYMMDD,
    validarDataYYYYMMDD,
    lerNumeroDominio,
    validarTransicaoStatusCorrida,
    criarVeiculoEntidade,
    criarOfertaEntidade,
    criarRegistroAuditoria
  };

  if (root) {
    root.EntitiesDomain = EntitiesDomain;
    Object.assign(root, EntitiesDomain);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = EntitiesDomain;
  }
})(typeof window !== 'undefined' ? window : globalThis);

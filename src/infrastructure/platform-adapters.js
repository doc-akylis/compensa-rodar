/* ==========================================================================
   SRC/INFRASTRUCTURE/PLATFORM-ADAPTERS.JS — REGISTRO HONESTO DE PLATAFORMAS
   ========================================================================== */

(function (root) {
  /**
   * Catálogo transparente de integrações com plataformas de transporte.
   * Não utiliza scraping, engenharia reversa, captura de credenciais ou automação indevida.
   */
  const CATALOGO_INTEGRACOES_PLATAFORMAS = [
    {
      id: 'uber',
      nome: 'Uber',
      apiOficialPublicaMotorista: false,
      statusIntegracao: 'BLOQUEADO_DEPENDENCIA_EXTERNA',
      motivoTecnico:
        'A API Uber para parceiros é restrita a frotas/empresas aprovadas sob contrato; não existe endpoint público self-service para leitura de ofertas individuais de motoristas.',
      canaisAutorizadosAtivos: ['Entrada manual', 'Android Companion (OCR local + deep link)', 'Importação CSV/JSON']
    },
    {
      id: '99',
      nome: '99',
      apiOficialPublicaMotorista: false,
      statusIntegracao: 'BLOQUEADO_DEPENDENCIA_EXTERNA',
      motivoTecnico:
        'A 99 não disponibiliza API pública aberta para aplicativos de terceiros lerem ofertas ou ganhos de motoristas individuais.',
      canaisAutorizadosAtivos: ['Entrada manual', 'Android Companion (OCR local + deep link)', 'Importação CSV/JSON']
    },
    {
      id: 'indrive',
      nome: 'InDrive',
      apiOficialPublicaMotorista: false,
      statusIntegracao: 'BLOQUEADO_DEPENDENCIA_EXTERNA',
      motivoTecnico:
        'O InDrive não oferece API oficial pública com OAuth para consulta de propostas ou histórico de corridas de motoristas.',
      canaisAutorizadosAtivos: ['Entrada manual', 'Android Companion (OCR local + deep link)', 'Importação CSV/JSON']
    },
    {
      id: 'particular',
      nome: 'Particular',
      apiOficialPublicaMotorista: false,
      statusIntegracao: 'NAO_APLICAVEL',
      motivoTecnico: 'Corridas particulares negociadas diretamente pelo motorista.',
      canaisAutorizadosAtivos: ['Entrada manual', 'Importação CSV/JSON']
    }
  ];

  const adaptadoresAutorizados = new Map();

  /**
   * Registra um adaptador oficial somente se possuir documentação e credenciais legítimas.
   */
  function registrarAdaptadorPlataformaAutorizado(adaptador) {
    if (
      !adaptador ||
      !adaptador.id ||
      typeof adaptador.buscarCorridasAutorizadas !== 'function' ||
      !adaptador.possuiAutorizacaoOficial
    ) {
      return {
        ok: false,
        erro: 'Adaptador rejeitado: exige autorização oficial documentada e método buscarCorridasAutorizadas().'
      };
    }
    adaptadoresAutorizados.set(adaptador.id, adaptador);
    return { ok: true, id: adaptador.id };
  }

  /**
   * Parser de importação CSV segura de corridas concluídas (alternativa legítima à API).
   * Formato esperado (separador ; ou ,): data;plataforma;valorRecebido;taxa;distanciaKm;tempoMin
   * @param {string} textoCSV
   * @returns {{ ok: boolean, registros: Array<Object>, erros: Array<string> }}
   */
  function importarCorridasDeCSV(textoCSV) {
    if (typeof textoCSV !== 'string' || !textoCSV.trim()) {
      return { ok: false, registros: [], erros: ['Arquivo CSV vazio.'] };
    }
    const linhas = textoCSV
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (linhas.length < 2) {
      return { ok: false, registros: [], erros: ['CSV deve conter cabeçalho e ao menos uma linha de dados.'] };
    }

    const sep = linhas[0].includes(';') ? ';' : ',';
    const registros = [];
    const erros = [];

    for (let i = 1; i < linhas.length; i += 1) {
      const cols = linhas[i].split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
      if (cols.length < 6) {
        erros.push(`Linha ${i + 1}: colunas insuficientes (esperado 6).`);
        continue;
      }
      const [dataStr, platRaw, valStr, taxaStr, distStr, tempoStr] = cols;
      const plataforma = ['Uber', '99', 'InDrive', 'Particular'].find(
        (p) => p.toLowerCase() === platRaw.toLowerCase()
      ) || 'Uber';

      const ler = (s) => {
        const n = Number(String(s || '').replace(',', '.'));
        return Number.isFinite(n) ? n : null;
      };
      const valorRecebido = ler(valStr);
      const taxaDescontada = ler(taxaStr || '0');
      const distanciaPercorrida = ler(distStr);
      const tempoUtilizadoMin = ler(tempoStr);

      const dataChave = dataStr.slice(0, 10);
      const dataValida =
        typeof validarDataYYYYMMDD === 'function'
          ? validarDataYYYYMMDD(dataChave)
          : (() => {
              const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataChave);
              if (!m) return false;
              const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
              return (
                dt.getFullYear() === Number(m[1]) &&
                dt.getMonth() === Number(m[2]) - 1 &&
                dt.getDate() === Number(m[3])
              );
            })();

      if (
        !dataValida ||
        valorRecebido === null ||
        valorRecebido < 0 ||
        taxaDescontada === null ||
        taxaDescontada < 0 ||
        taxaDescontada > valorRecebido ||
        distanciaPercorrida === null ||
        distanciaPercorrida <= 0 ||
        tempoUtilizadoMin === null ||
        tempoUtilizadoMin <= 0
      ) {
        erros.push(`Linha ${i + 1}: valores ou data inválidos ignorados.`);
        continue;
      }

      registros.push({
        idExterno: `csv_${dataStr}_${plataforma}_${valorRecebido}_${distanciaPercorrida}_${tempoUtilizadoMin}`,
        data: dataStr.slice(0, 10),
        plataforma,
        valorRecebido,
        taxaDescontada,
        distanciaPercorrida,
        tempoUtilizadoMin: Math.round(tempoUtilizadoMin)
      });
    }

    return { ok: registros.length > 0, registros, erros };
  }

  function listarStatusIntegracoesPlataformas() {
    return CATALOGO_INTEGRACOES_PLATAFORMAS.map((item) => ({
      ...item,
      adaptadorCustomizadoAtivo: adaptadoresAutorizados.has(item.id)
    }));
  }

  const PlatformAdapters = {
    CATALOGO_INTEGRACOES_PLATAFORMAS,
    registrarAdaptadorPlataformaAutorizado,
    importarCorridasDeCSV,
    listarStatusIntegracoesPlataformas
  };

  if (root) {
    root.PlatformAdapters = PlatformAdapters;
    Object.assign(root, PlatformAdapters);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PlatformAdapters;
  }
})(typeof window !== 'undefined' ? window : globalThis);

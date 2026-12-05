/* ==========================================================================
   SRC/DOMAIN/FUEL.JS — ABASTECIMENTO, CONSUMO REAL E CUSTO POR KM
   ========================================================================== */

(function (root) {
  function lerNum(v) {
    if (typeof lerNumeroDominio === 'function') return lerNumeroDominio(v);
    const n = Number(String(v ?? '').replace(',', '.'));
    return Number.isFinite(n) ? { valido: true, vazio: v === '' || v === null || v === undefined, valor: n } : { valido: false, vazio: false, valor: null };
  }

  function dataCalendarioValida(str) {
    if (typeof validarDataYYYYMMDD === 'function') return validarDataYYYYMMDD(str);
    if (typeof str !== 'string') return false;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!m) return false;
    const a = Number(m[1]), mes = Number(m[2]), d = Number(m[3]);
    const dt = new Date(a, mes - 1, d);
    return dt.getFullYear() === a && dt.getMonth() === mes - 1 && dt.getDate() === d;
  }

  /**
   * Valida e cria uma entidade de Abastecimento com precisão em centavos.
   * @param {Object} entrada
   * @returns {{ ok: boolean, dados?: Object, erros?: Array<string> }}
   */
  function validarECriarAbastecimento(entrada = {}) {
    const erros = [];
    const dataBruta =
      entrada.data !== undefined && entrada.data !== null ? String(entrada.data).trim() : '';
    let data;
    if (!dataBruta) {
      data =
        typeof dataHojeLocalYYYYMMDD === 'function'
          ? dataHojeLocalYYYYMMDD()
          : new Date().toISOString().slice(0, 10);
    } else if (!dataCalendarioValida(dataBruta)) {
      erros.push('Data do abastecimento inválida no calendário (use AAAA-MM-DD real).');
      data = dataBruta;
    } else {
      data = dataBruta;
    }

    const posto = String(entrada.posto || '').trim().slice(0, 80) || 'Posto não informado';
    const combustivel =
      typeof TIPOS_COMBUSTIVEL !== 'undefined' && TIPOS_COMBUSTIVEL.includes(entrada.combustivel)
        ? entrada.combustivel
        : 'Gasolina';

    const pLitros = lerNum(entrada.litros);
    const pPreco = lerNum(entrada.precoPorLitro);
    const pTotal = lerNum(entrada.valorTotal);
    const pHodo = lerNum(entrada.hodometroKm);

    if (!pLitros.valido || pLitros.vazio || pLitros.valor <= 0 || pLitros.valor > 500) {
      erros.push('Informe a quantidade de litros válida (entre 0,01 e 500 L).');
    }
    if (!pPreco.valido || pPreco.vazio || pPreco.valor <= 0 || pPreco.valor > 100) {
      erros.push('Informe um preço por litro válido (> 0).');
    }
    if (!pHodo.valido || pHodo.vazio || pHodo.valor < 0 || pHodo.valor > 3000000) {
      erros.push('Informe o hodômetro válido (>= 0 km).');
    }

    let valorTotalCentavos = null;
    if (pLitros.valido && !pLitros.vazio && pPreco.valido && !pPreco.vazio) {
      const calculadoCents =
        typeof paraCentavos === 'function'
          ? paraCentavos(pLitros.valor * pPreco.valor)
          : Math.round(pLitros.valor * pPreco.valor * 100);

      if (!pTotal.vazio) {
        if (!pTotal.valido || pTotal.valor <= 0) {
          erros.push('Valor total do abastecimento inválido.');
        } else {
          const informadoCents =
            typeof paraCentavos === 'function'
              ? paraCentavos(pTotal.valor)
              : Math.round(pTotal.valor * 100);
          // Permite pequena diferença de arredondamento da bomba (até R$ 0,50)
          if (Math.abs(informadoCents - calculadoCents) > 50) {
            erros.push('Valor total diverge mais de R$ 0,50 de (litros × preço/litro). Confira os dados.');
          }
          valorTotalCentavos = informadoCents;
        }
      } else {
        valorTotalCentavos = calculadoCents;
      }
    }

    if (erros.length > 0) return { ok: false, erros };

    const valorTotal =
      typeof deCentavos === 'function' ? deCentavos(valorTotalCentavos) : valorTotalCentavos / 100;
    const agora = new Date().toISOString();

    return {
      ok: true,
      dados: {
        id:
          entrada.id ||
          (typeof gerarIdDominio === 'function' ? gerarIdDominio('fuel') : `fuel_${Date.now()}`),
        veiculoId: entrada.veiculoId || 'veh_principal',
        data,
        posto,
        combustivel,
        litros: Number(pLitros.valor.toFixed(3)),
        precoPorLitro: Number(pPreco.valor.toFixed(3)),
        valorTotal,
        valorTotalCentavos,
        hodometroKm: Number(pHodo.valor.toFixed(1)),
        tanqueCheio: Boolean(entrada.tanqueCheio),
        observacoes: String(entrada.observacoes || '').trim().slice(0, 140),
        criadoEmISO: entrada.criadoEmISO || agora,
        atualizadoEmISO: agora
      }
    };
  }

  /**
   * Calcula consumo médio real (km/L), custo real/km e evolução mensal tratando
   * abastecimentos parciais (acumulados até o próximo tanque cheio) e descartando
   * leituras inconsistentes de hodômetro sem distorcer a média.
   * @param {Array<Object>} abastecimentos
   * @param {Object} [opcoes]
   * @returns {Object}
   */
  function calcularEstatisticasAbastecimento(abastecimentos, opcoes = {}) {
    const listaBruta = Array.isArray(abastecimentos) ? abastecimentos : [];
    const filtrados = opcoes.veiculoId
      ? listaBruta.filter((a) => a && a.veiculoId === opcoes.veiculoId)
      : listaBruta.filter(Boolean);

    const ordenados = [...filtrados].sort((a, b) => {
      const cmpData = String(a.data || '').localeCompare(String(b.data || ''));
      if (cmpData !== 0) return cmpData;
      const cmpHodo = (Number(a.hodometroKm) || 0) - (Number(b.hodometroKm) || 0);
      if (cmpHodo !== 0) return cmpHodo;
      return String(a.criadoEmISO || '').localeCompare(String(b.criadoEmISO || ''));
    });

    let totalGastoCentavos = 0;
    let totalLitros = 0;
    const evolucaoMapa = new Map();

    // Variáveis do algoritmo de consumo entre tanques cheios
    let ancoraTanqueCheio = null;
    let litrosAcumulados = 0;
    let gastoAcumuladoCentavos = 0;
    let ultimoHodometroGlobal = null;
    let kmValidosTotal = 0;
    let litrosValidosTotal = 0;
    let gastoValidoCentavos = 0;
    const segmentosValidos = [];
    const inconsistencias = [];

    for (const item of ordenados) {
      const litros = Number(item.litros) || 0;
      const cents =
        item.valorTotalCentavos !== undefined
          ? Math.round(Number(item.valorTotalCentavos) || 0)
          : typeof paraCentavosSeguro === 'function'
          ? paraCentavosSeguro(item.valorTotal, 0)
          : Math.round((Number(item.valorTotal) || 0) * 100);
      const hodo = Number(item.hodometroKm);

      totalGastoCentavos += cents;
      totalLitros += litros;

      const ym = String(item.data || '').slice(0, 7) || 'sem-data';
      if (!evolucaoMapa.has(ym)) {
        evolucaoMapa.set(ym, { mes: ym, gastoCentavos: 0, litros: 0, abastecimentos: 0 });
      }
      const bucket = evolucaoMapa.get(ym);
      bucket.gastoCentavos += cents;
      bucket.litros += litros;
      bucket.abastecimentos += 1;

      // Validação de regressão de hodômetro (nunca baixa o marco máximo válido nem ancora em leitura corrompida)
      if (ultimoHodometroGlobal !== null && Number.isFinite(hodo) && hodo < ultimoHodometroGlobal) {
        inconsistencias.push({
          abastecimentoId: item.id,
          data: item.data,
          motivo: `Hodômetro (${hodo} km) menor que registro anterior (${ultimoHodometroGlobal} km). Ciclo interrompido sem contaminar a média.`
        });
        // Descarta o ciclo em andamento sem usar o registro inconsistente como âncora
        ancoraTanqueCheio = null;
        litrosAcumulados = 0;
        gastoAcumuladoCentavos = 0;
        continue;
      }

      if (Number.isFinite(hodo)) {
        ultimoHodometroGlobal = hodo;
      }

      if (!ancoraTanqueCheio) {
        if (item.tanqueCheio) {
          ancoraTanqueCheio = item;
          litrosAcumulados = 0;
          gastoAcumuladoCentavos = 0;
        }
        continue;
      }

      litrosAcumulados += litros;
      gastoAcumuladoCentavos += cents;

      if (item.tanqueCheio) {
        const kmRodados = hodo - Number(ancoraTanqueCheio.hodometroKm);
        if (kmRodados <= 0 || litrosAcumulados <= 0) {
          inconsistencias.push({
            abastecimentoId: item.id,
            data: item.data,
            motivo: 'Distância percorrida igual a zero entre tanques cheios; segmento desconsiderado.'
          });
        } else {
          const consumoSegmento = kmRodados / litrosAcumulados;
          if (consumoSegmento < 2 || consumoSegmento > 45) {
            inconsistencias.push({
              abastecimentoId: item.id,
              data: item.data,
              motivo: `Consumo atípico (${consumoSegmento.toFixed(1)} km/L) descartado por provável erro de digitação.`
            });
          } else {
            kmValidosTotal += kmRodados;
            litrosValidosTotal += litrosAcumulados;
            gastoValidoCentavos += gastoAcumuladoCentavos;
            segmentosValidos.push({
              deId: ancoraTanqueCheio.id,
              ateId: item.id,
              dataFim: item.data,
              kmRodados: Number(kmRodados.toFixed(1)),
              litrosConsumidos: Number(litrosAcumulados.toFixed(2)),
              consumoKmL: Number(consumoSegmento.toFixed(2)),
              custoPorKm: Number(((gastoAcumuladoCentavos / 100) / kmRodados).toFixed(3))
            });
          }
        }
        ancoraTanqueCheio = item;
        litrosAcumulados = 0;
        gastoAcumuladoCentavos = 0;
      }
    }

    const totalGasto =
      typeof deCentavos === 'function' ? deCentavos(totalGastoCentavos) : totalGastoCentavos / 100;
    const precoMedioLitro = totalLitros > 0 ? Number((totalGasto / totalLitros).toFixed(3)) : null;
    const consumoMedioRealKmL =
      kmValidosTotal > 0 && litrosValidosTotal > 0
        ? Number((kmValidosTotal / litrosValidosTotal).toFixed(2))
        : null;
    const custoCombustivelRealPorKm =
      kmValidosTotal > 0 && gastoValidoCentavos > 0
        ? Number(((gastoValidoCentavos / 100) / kmValidosTotal).toFixed(3))
        : null;

    const ultimoPrecoLitro =
      ordenados.length > 0 ? Number(ordenados[ordenados.length - 1].precoPorLitro) || null : null;

    const evolucaoMensal = Array.from(evolucaoMapa.values())
      .sort((a, b) => a.mes.localeCompare(b.mes))
      .map((b) => ({
        mes: b.mes,
        totalGasto: typeof deCentavos === 'function' ? deCentavos(b.gastoCentavos) : b.gastoCentavos / 100,
        litros: Number(b.litros.toFixed(2)),
        abastecimentos: b.abastecimentos
      }));

    return {
      totalAbastecimentos: ordenados.length,
      totalLitros: Number(totalLitros.toFixed(2)),
      totalGastoCentavos,
      totalGasto,
      precoMedioLitro,
      ultimoPrecoLitro,
      consumoMedioRealKmL,
      custoCombustivelRealPorKm,
      kmMonitorados: Number(kmValidosTotal.toFixed(1)),
      segmentosValidos,
      inconsistencias,
      evolucaoMensal
    };
  }

  const FuelDomain = {
    validarECriarAbastecimento,
    calcularEstatisticasAbastecimento
  };

  if (root) {
    root.FuelDomain = FuelDomain;
    Object.assign(root, FuelDomain);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = FuelDomain;
  }
})(typeof window !== 'undefined' ? window : globalThis);

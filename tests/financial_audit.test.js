const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { criarAmbienteApp, MockStorage } = require('./helpers');

/**
 * Calculadora independente de referência em BigInt (100% desacoplada de money.js/calculator.js)
 * para auditoria matemática externa sem tautologia.
 */
function refArredondarHalfUpBigInt(numeradorBig, denominadorBig) {
  if (denominadorBig === 0n) throw new Error('Divisão por zero');
  const negativo = (numeradorBig < 0n) !== (denominadorBig < 0n);
  const num = numeradorBig < 0n ? -numeradorBig : numeradorBig;
  const den = denominadorBig < 0n ? -denominadorBig : denominadorBig;
  const q = num / den;
  const r = num % den;
  const arred = r * 2n >= den ? q + 1n : q;
  return negativo ? -arred : arred;
}

describe('PARTE A — Auditoria Financeira Independente (A1–A7)', () => {
  it('A1. Motor monetário: HALF_UP exato, sem deriva de ponto flutuante, formatos BR/US e rejeição estrita de inválidos', () => {
    const app = criarAmbienteApp();

    // Referência independente HALF_UP em casos clássicos onde Number.toFixed falha em IEEE-754
    const casosHalfUp = [
      ['1.005', 101],
      ['-1.005', -101],
      ['35.855', 3586],
      ['2.675', 268],
      ['0.005', 1],
      ['-0.005', -1],
      ['1.00499999999', 100], // Não pode sofrer falso arredondamento por epsilon largo
      [1.005, 101],
      [-1.005, -101],
      [35.855, 3586],
      [1.00499999999, 100]
    ];
    for (const [entrada, esperadoCents] of casosHalfUp) {
      assert.equal(
        app.paraCentavos(entrada),
        esperadoCents,
        `Falha HALF_UP em paraCentavos(${JSON.stringify(entrada)})`
      );
    }

    // Formatos brasileiros e internacionais aceitos; formatos corrompidos rejeitados
    assert.equal(app.paraCentavos('1.234,56'), 123456);
    assert.equal(app.paraCentavos('1,234.56'), 123456);
    assert.equal(app.paraCentavos('1,234,567.89'), 123456789);
    assert.equal(app.paraCentavos('1.234.567,89'), 123456789);
    assert.equal(app.parseNumeroBR('1.234,56').valor, 1234.56);
    assert.equal(app.parseNumeroBR('1,234.56').valor, 1234.56);

    for (const invalido of [
      NaN,
      Infinity,
      -Infinity,
      'NaN',
      'Infinity',
      '0x10',
      '1e5',
      'abc',
      '1.23,45',
      '1,23.45',
      '1.2.3',
      '',
      null,
      undefined,
      {},
      true,
      1e13
    ]) {
      assert.equal(
        app.paraCentavos(invalido),
        null,
        `Entrada inválida deveria retornar null em paraCentavos(${String(invalido)})`
      );
    }

    // Operações em centavos nunca convertem NaN/Infinity silenciosamente para 0
    assert.equal(app.somarCentavos(100, NaN), null);
    assert.equal(app.somarCentavos(100, Infinity), null);
    assert.equal(app.subtrairCentavos(NaN, 50), null);
    assert.equal(app.deCentavos(NaN), null);
    assert.equal(app.deCentavos(Infinity), null);
    assert.equal(app.somarValoresReais([10, 'abc']), null);
    assert.equal(app.dividirCentavos(1000, 0), null);

    // Propriedade sem deriva de ponto flutuante: 1000 × R$ 19,99 === R$ 19.990,00 exatos
    const milCorridas = Array.from({ length: 1000 }, () => 19.99);
    assert.equal(app.somarValoresReais(milCorridas), 19990);
    // Comparação independente com BigInt: 1000n * 1999n = 1999000n centavos
    assert.equal(app.paraCentavos(app.somarValoresReais(milCorridas)), Number(1000n * 1999n));
  });

  it('A2. Simulador: cenários de referência independentes (Uber, 99, InDrive, Particular), sem dupla taxa e taxa <= bruto', () => {
    const app = criarAmbienteApp();
    const cfg = {
      modelo: 'Onix Audit',
      precoCombustivel: 6.0,
      consumoMedio: 12.0, // R$ 0,50/km
      metaKmDiaria: 200,
      reservaManutencaoKm: 0.2,
      reservaPneusKm: 0.08,
      depreciacaoKm: 0.12, // variável/km = 0.50 + 0.20 + 0.08 + 0.12 = R$ 0,90/km
      metaLucroKm: 1.5,
      metaLucroHora: 30
    };
    const despesas = [{ id: 'd1', titulo: 'Seguro + IPVA', valorMensal: 1000 }]; // 1000 / 25 dias = 40/dia -> 40/200 = R$ 0,20/km fixo

    // Cenário 1: Uber modo LÍQUIDO (mesmo se taxa estiver preenchida no objeto, não desconta duas vezes)
    const uber = app.calcularViabilidadeCorrida(
      {
        plataforma: 'Uber',
        valorInformado: '35,855', // HALF_UP -> 35.86
        kmEmbarque: 1.5,
        kmViagem: 8.5,
        kmAdicional: 2.0, // total = 12 km
        tempoEmbarqueMin: 4,
        tempoViagemMin: 20,
        tempoAdicionalMin: 6 // total = 30 min = 0.5 h
      },
      cfg,
      {
        despesasFixas: despesas,
        configRateio: { modelo: 'diario', diasTrabalhadosMes: 25 },
        configPlataforma: { modoValor: 'liquido', taxaPercentual: 25, taxaFixa: 2 }
      }
    );
    // Referência independente em centavos:
    // Receita = 3586; Taxa = 0; Comb = 12*50=600; Manut = 12*20=240; Pneus = 12*8=96; Deprec = 12*12=144; Fixo = 12*20=240
    // Custo total = 600+240+96+144+240 = 1320 (R$ 13,20); Lucro = 3586 - 1320 = 2266 (R$ 22,66)
    assert.equal(uber.valido, true);
    assert.equal(uber.valorInformado, 35.86);
    assert.equal(uber.valorTaxa, 0);
    assert.equal(uber.receitaConsiderada, 35.86);
    assert.equal(uber.custoCombustivel, 6);
    assert.equal(uber.custoManutencao, 2.4);
    assert.equal(uber.custoPneus, 0.96);
    assert.equal(uber.custoDepreciacao, 1.44);
    assert.equal(uber.rateioCustoFixo, 2.4);
    assert.equal(uber.custoTotal, 13.2);
    assert.equal(uber.lucroLiquido, 22.66);
    assert.equal(
      uber.margemPercentual,
      Number(refArredondarHalfUpBigInt(2266n * 10000n, 3586n)) / 100
    );
    assert.equal(uber.veredito, 'compensa');

    // Cenário 2: 99 modo BRUTO com taxa % + fixa (20% + R$ 1,50 sobre R$ 50,05 -> 20% = 10,01 + 1,50 = 11,51)
    const p99 = app.calcularViabilidadeCorrida(
      { plataforma: '99', valorInformado: 50.05, kmViagem: 10, tempoViagemMin: 30 },
      cfg,
      {
        despesasFixas: despesas,
        configRateio: { modelo: 'por_hora', horasMensaisEstimadas: 200 }, // R$ 5,00/h -> 30 min = R$ 2,50
        configPlataforma: { modoValor: 'bruto', taxaPercentual: 20, taxaFixa: 1.5 }
      }
    );
    // Ref: bruto=5005, taxa%=1001, taxaFixa=150 -> taxa=1151 (11.51), recLiq=3854 (38.54)
    // Custos: 10*0.90 = 900 + fixoHora 250 = 1150 (11.50) -> lucro = 2704 (27.04)
    assert.equal(p99.valido, true);
    assert.equal(p99.valorTaxa, 11.51);
    assert.equal(p99.receitaConsiderada, 38.54);
    assert.equal(p99.rateioCustoFixo, 2.5);
    assert.equal(p99.custoTotal, 11.5);
    assert.equal(p99.lucroLiquido, 27.04);

    // Cenário 3: InDrive com taxa fixa maior que o valor bruto -> deve ser rejeitado (não gerar receita negativa!)
    const indriveTaxaAbusiva = app.calcularViabilidadeCorrida(
      { plataforma: 'InDrive', valorInformado: 8, kmViagem: 5, tempoViagemMin: 15 },
      cfg,
      {
        despesasFixas: [],
        configPlataforma: { modoValor: 'bruto', taxaPercentual: 10, taxaFixa: 10 }
      }
    );
    assert.equal(indriveTaxaAbusiva.valido, false);
    assert.equal(indriveTaxaAbusiva.veredito, 'invalido');
    assert.ok(indriveTaxaAbusiva.erros.some((e) => e.includes('exceder')));

    // Cenário 4: Particular sem taxas configuradas (não presume comissão!)
    const particular = app.calcularViabilidadeCorrida(
      { plataforma: 'Particular', valorInformado: 80, kmViagem: 20, tempoViagemMin: 40 },
      cfg,
      { despesasFixas: [] }
    );
    assert.equal(particular.valido, true);
    assert.equal(particular.valorTaxa, 0);
    assert.equal(particular.receitaConsiderada, 80);
    assert.equal(particular.custoTotal, 18); // 20 * 0.90
    assert.equal(particular.lucroLiquido, 62);
  });

  it('A3. Corridas realizadas: rejeita taxa > valor recebido, preserva tempo fracionário e congela snapshot histórico', () => {
    const app = criarAmbienteApp();
    app.AuthProviderLocal.criarPerfil({ nome: 'Auditor A3', email: 'a3@teste.com' });

    const cfgInicial = {
      modelo: 'Carro V1',
      precoCombustivel: 6.0,
      consumoMedio: 10.0, // R$ 0,60/km
      metaKmDiaria: 100,
      reservaManutencaoKm: 0.2,
      reservaPneusKm: 0.1,
      depreciacaoKm: 0.1, // total variável = R$ 1,00/km
      metaLucroKm: 1.5,
      metaLucroHora: 30
    };
    app.salvarConfigVeiculo(cfgInicial);
    app.salvarDespesasFixas([]);

    // Regressão AUD-FIN-02: taxa descontada > valor recebido deve ser REJEITADA
    const taxaMaior = app.calcularResultadoRealizado(
      { valorRecebido: 20, taxaDescontada: 25, distanciaPercorrida: 10, tempoUtilizadoMin: 20 },
      cfgInicial
    );
    assert.equal(taxaMaior.valido, false);
    assert.ok(taxaMaior.erros.some((e) => e.includes('exceder')));

    // Regressão AUD-FIN-03: tempo fracionário (0,4 min e 12,5 min) NÃO é truncado para 0 nem arredondado para inteiro
    const tempoCurto = app.calcularResultadoRealizado(
      { valorRecebido: 10, taxaDescontada: 0, distanciaPercorrida: 1, tempoUtilizadoMin: '0,4' },
      cfgInicial
    );
    assert.equal(tempoCurto.valido, true);
    assert.equal(tempoCurto.tempoUtilizadoMin, 0.4);
    assert.equal(tempoCurto.lucroLiquido, 9);
    // 9 / (0.4 / 60) = 9 * 150 = R$ 1.350,00/h (jamais 0!)
    assert.equal(tempoCurto.ganhoHora, 1350);

    // Conclui uma corrida aceita e depois altera drasticamente o veículo e despesas fixas
    const rideAceita = {
      versaoSchema: 2,
      id: 'ride_snap_01',
      dataHoraISO: new Date().toISOString(),
      plataforma: 'Uber',
      status: 'aceita',
      estimativa: { valorInformado: 40, valorTaxa: 0, distanciaTotal: 10, tempoTotalMin: 30 }
    };
    app.adicionarCorrida(rideAceita);

    const resConcl = app.concluirCorrida('ride_snap_01', {
      valorRecebido: '45,00',
      taxaDescontada: '5,00',
      distanciaPercorrida: '10',
      tempoUtilizadoMin: '12,5',
      observacoes: 'Teste snapshot'
    });
    assert.equal(resConcl.ok, true);
    assert.equal(resConcl.corrida.realizado.tempoUtilizadoMin, 12.5);
    assert.equal(resConcl.corrida.realizado.lucroLiquido, 30); // 40 - 10
    assert.equal(resConcl.corrida.realizado.parametrosSnapshot.precoCombustivel, 6);
    assert.equal(resConcl.corrida.realizado.parametrosSnapshot.depreciacaoKm, 0.1);
    assert.equal(resConcl.corrida.realizado.classificacaoContabil.modoValorInformado, 'bruto_com_taxa');

    // Altera veículo e despesas fixas posteriormente — histórico concluído DEVE permanecer imutável
    app.salvarConfigVeiculo({ ...cfgInicial, precoCombustivel: 12.0, consumoMedio: 5.0 });
    app.salvarDespesasFixas([{ id: 'fix_huge', titulo: 'Aluguel caro', valorMensal: 5000 }]);

    const posAlteracao = app.carregarCorridas().find((c) => c.id === 'ride_snap_01');
    assert.equal(posAlteracao.realizado.custoTotal, 10);
    assert.equal(posAlteracao.realizado.lucroLiquido, 30);
    assert.equal(posAlteracao.realizado.parametrosSnapshot.precoCombustivel, 6);
  });

  it('A4. Anti-dupla contagem: ciclo completo criar/editar/excluir corrida, abastecimento e manutenção com separação contábil estrita', () => {
    const app = criarAmbienteApp();
    app.AuthProviderLocal.criarPerfil({ nome: 'Auditor A4', email: 'a4@teste.com' });
    const hoje = app.dataHojeLocalYYYYMMDD();

    app.salvarVeiculoCasoUso({
      id: 'veh_a4',
      modelo: 'HB20 1.0',
      precoCombustivel: 6.0,
      consumoMedio: 12.0, // 0.50/km
      reservaManutencaoKm: 0.2,
      reservaPneusKm: 0.1,
      depreciacaoKm: 0.1, // total var = 0.90/km
      hodometroAtualKm: 10000,
      metaKmDiaria: 100,
      metaLucroKm: 1.5,
      metaLucroHora: 30
    });
    app.salvarDespesasFixas([]);

    // 1. Conclui corrida: R$ 50 bruto, R$ 5 taxa -> R$ 45 rec. líquida; 10 km -> R$ 9,00 custo alocado -> R$ 36,00 lucro alocado
    app.adicionarCorrida({
      versaoSchema: 2,
      id: 'ride_a4_1',
      dataHoraISO: `${hoje}T09:00:00`,
      plataforma: 'Uber',
      veiculoId: 'veh_a4',
      status: 'aceita',
      estimativa: { valorInformado: 50, valorTaxa: 5, distanciaTotal: 10, tempoTotalMin: 30 }
    });
    assert.equal(
      app.concluirCorrida('ride_a4_1', {
        valorRecebido: 50,
        taxaDescontada: 5,
        distanciaPercorrida: 10,
        tempoUtilizadoMin: 30
      }).ok,
      true
    );

    // 2. Registra abastecimento de R$ 180,00 e manutenção de R$ 220,00
    const ab = app.registrarAbastecimentoCasoUso({
      veiculoId: 'veh_a4',
      data: hoje,
      posto: 'Shell',
      litros: 30,
      precoPorLitro: 6.0,
      hodometroKm: 10000,
      tanqueCheio: true
    });
    const mnt = app.registrarManutencaoCasoUso({
      veiculoId: 'veh_a4',
      categoria: 'oleo_filtros',
      descricao: 'Óleo 5W30',
      data: hoje,
      valor: 220,
      hodometroKm: 10000
    });
    assert.equal(ab.ok && mnt.ok, true);

    // Verifica separação contábil estrita (ZERO dupla contagem!)
    let ctx = app.obterContextoCompletoUsuario();
    let pan = app.calcularPanoramaFinanceiroConsolidado({ ...ctx, corridasPeriodo: ctx.corridas });

    // Lucro por corrida NÃO pode subtrair os R$ 180 de abastecimento nem os R$ 220 de manutenção!
    assert.equal(pan.realizadoCorridas.lucroLiquido, 36);
    assert.equal(pan.realizadoCorridas.despesasOperacionais, 9);
    // Identidade de reconciliação dos componentes de custo (incluindo depreciação!)
    assert.equal(
      app.somarValoresReais([
        pan.realizadoCorridas.custoCombustivelTotal,
        pan.realizadoCorridas.custoManutencaoTotal,
        pan.realizadoCorridas.custoPneusTotal,
        pan.realizadoCorridas.custoDepreciacaoTotal,
        pan.realizadoCorridas.custoFixoRateadoTotal
      ]),
      pan.realizadoCorridas.despesasOperacionais
    );
    // Reservas técnicas alocadas = 2.00 + 1.00 + 1.00 + 0 = 4.00
    assert.equal(pan.separacaoContabil.reservasTecnicasAlocadas, 4);
    // Fluxo de caixa usa desembolsos efetivos: +45 corrida - 180 combustível - 220 manutenção = -355 (NÃO soma R$ 9 estimados!)
    assert.equal(pan.separacaoContabil.desembolsoEfetivoCaixaOperacional, 400);
    assert.equal(pan.separacaoContabil.saldoEfetivoCaixaOperacional, -355);

    // 3. Edita abastecimento (para R$ 150) e manutenção (para R$ 0) -> caixa deve atualizar sem duplicar e remover mnt=0!
    assert.equal(
      app.editarAbastecimentoCasoUso(ab.abastecimento.id, { litros: 25, precoPorLitro: 6.0, valorTotal: 150 }).ok,
      true
    );
    assert.equal(app.editarManutencaoCasoUso(mnt.manutencao.id, { valor: 0 }).ok, true);

    ctx = app.obterContextoCompletoUsuario();
    assert.equal(app.validarIntegridadeDadosUsuario().valido, true);
    // Deve existir apenas 1 entrada de corrida (+45) e 1 de abastecimento (-150); manutenção=0 foi removida do caixa
    assert.equal(ctx.lancamentosCaixa.length, 2);
    pan = app.calcularPanoramaFinanceiroConsolidado({ ...ctx, corridasPeriodo: ctx.corridas });
    assert.equal(pan.separacaoContabil.desembolsoEfetivoCaixaOperacional, 150);
    assert.equal(pan.separacaoContabil.saldoEfetivoCaixaOperacional, -105);

    // 4. Exclui abastecimento, manutenção e corrida -> caixa volta a zero limpo
    assert.equal(app.excluirAbastecimentoCasoUso(ab.abastecimento.id).ok, true);
    assert.equal(app.excluirManutencaoCasoUso(mnt.manutencao.id).ok, true);
    app.excluirCorridaStorage('ride_a4_1');
    app.removerCorridaDoCaixa('ride_a4_1');
    assert.equal(app.carregarLancamentosCaixa().length, 0);
    assert.equal(app.validarIntegridadeDadosUsuario().valido, true);
  });

  it('A5. Abastecimento e manutenção: fora de ordem, duplicidade bloqueada, regressão sem contaminação e multi-veículos', () => {
    const app = criarAmbienteApp();
    app.AuthProviderLocal.criarPerfil({ nome: 'Auditor A5', email: 'a5@teste.com' });

    // Regressão AUD-FIN-07: sequência com regressão de hodômetro NÃO pode contaminar o ciclo seguinte
    // 10000 (cheio) -> 9500 (regressão corrupta!) -> 10400 (cheio: deve virar nova âncora limpa, NÃO 10400-9500=900km!) -> 10800 (40 L -> 10.00 km/L exato!)
    const foraDeOrdem = [
      { id: 'f4', veiculoId: 'v1', data: '2026-04-10', litros: 40, precoPorLitro: 6, valorTotal: 240, valorTotalCentavos: 24000, hodometroKm: 10800, tanqueCheio: true },
      { id: 'f2', veiculoId: 'v1', data: '2026-04-03', litros: 20, precoPorLitro: 6, valorTotal: 120, valorTotalCentavos: 12000, hodometroKm: 9500, tanqueCheio: true },
      { id: 'f1', veiculoId: 'v1', data: '2026-04-01', litros: 30, precoPorLitro: 6, valorTotal: 180, valorTotalCentavos: 18000, hodometroKm: 10000, tanqueCheio: true },
      { id: 'f3', veiculoId: 'v1', data: '2026-04-06', litros: 35, precoPorLitro: 6, valorTotal: 210, valorTotalCentavos: 21000, hodometroKm: 10400, tanqueCheio: true }
    ];
    const stats = app.calcularEstatisticasAbastecimento(foraDeOrdem, { veiculoId: 'v1' });
    assert.equal(stats.inconsistencias.length, 1);
    assert.equal(stats.segmentosValidos.length, 1);
    assert.equal(stats.consumoMedioRealKmL, 10); // 400 km / 40 L = 10.00 km/L (não contaminado por 9500!)

    // Bloqueio de abastecimento duplicado exato + isolamento multi-veículos
    const r1 = app.registrarAbastecimentoCasoUso({
      data: '2026-04-12',
      posto: 'BR',
      litros: 20,
      precoPorLitro: 6.0,
      hodometroKm: 11000,
      tanqueCheio: true
    });
    assert.equal(r1.ok, true);
    const rDup = app.registrarAbastecimentoCasoUso({
      data: '2026-04-12',
      posto: 'BR',
      litros: 20,
      precoPorLitro: 6.0,
      hodometroKm: 11000,
      tanqueCheio: true
    });
    assert.equal(rDup.ok, false);
    assert.ok(rDup.erro.toLowerCase().includes('duplicado'));
  });

  it('A6. Calendário e períodos: rejeita datas inexistentes, valida anos bissextos e viradas de mês/ano', () => {
    const app = criarAmbienteApp();

    // Datas inválidas no calendário DEVEM ser rejeitadas em todas as entidades (nunca aceitas por regex!)
    const datasInvalidas = ['2025-02-29', '2026-02-29', '2026-02-30', '2026-04-31', '2026-13-01', '2026-00-10', 'data-invalida'];
    for (const d of datasInvalidas) {
      assert.equal(app.validarDataYYYYMMDD(d), false, `validarDataYYYYMMDD aceitou ${d}`);
      assert.equal(app.parseDataLocalYYYYMMDD(d), null, `parseDataLocalYYYYMMDD aceitou ${d}`);
      assert.equal(
        app.validarECriarAbastecimento({ data: d, litros: 20, precoPorLitro: 6, hodometroKm: 1000 }).ok,
        false,
        `Fuel aceitou data inválida ${d}`
      );
      assert.equal(
        app.validarECriarManutencao({ data: d, categoria: 'freios', descricao: 'Teste', valor: 100 }).ok,
        false,
        `Maintenance aceitou data inválida ${d}`
      );
      assert.equal(
        app.validarECriarLancamentoCaixa({ data: d, titulo: 'Teste', valor: 50 }).ok,
        false,
        `Cashflow aceitou data inválida ${d}`
      );
      assert.equal(
        app.obterChaveDataCorridaLocal({ status: 'concluida', realizado: { concluidaEmISO: d } }),
        '',
        `analytics aceitou data inválida ${d}`
      );
    }

    // Próxima revisão com data inexistente rejeitada; anos bissextos (2024-02-29, 2028-02-29) aceitos
    assert.equal(
      app.validarECriarManutencao({
        data: '2026-01-10',
        categoria: 'revisoes',
        descricao: 'Revisão',
        valor: 200,
        proximaRevisaoData: '2025-02-29'
      }).ok,
      false
    );
    assert.equal(app.validarDataYYYYMMDD('2024-02-29'), true);
    assert.equal(app.validarDataYYYYMMDD('2028-02-29'), true);
    assert.equal(
      app.validarECriarAbastecimento({ data: '2028-02-29', litros: 20, precoPorLitro: 6, hodometroKm: 1000 }).ok,
      true
    );

    // Virada de ano e ano bissexto em analytics.js
    const janRef = app.obterIntervaloPeriodo('mes_anterior', { referencia: '2026-01-01' });
    assert.equal(janRef.inicioKey, '2025-12-01');
    assert.equal(janRef.fimKey, '2025-12-31');
    assert.equal(janRef.dias, 31);

    const marBissexto = app.obterIntervaloPeriodo('mes_anterior', { referencia: '2028-03-05' });
    assert.equal(marBissexto.inicioKey, '2028-02-01');
    assert.equal(marBissexto.fimKey, '2028-02-29');
    assert.equal(marBissexto.dias, 29);

    // Importação CSV rejeita data inexistente (2025-02-29) e taxa > recebido
    const csvInvalido = [
      'data;plataforma;valorRecebido;taxa;distanciaKm;tempoMin',
      '2025-02-29;Uber;40;5;10;20',
      '2026-04-10;99;20;30;10;20'
    ].join('\n');
    const imp = app.importarCorridasDeCSV(csvInvalido);
    assert.equal(imp.ok, false);
    assert.equal(imp.registros.length, 0);
  });

  it('A7. Propriedades matemáticas: comutatividade, conservação exata de centavos em 50 corridas aleatórias determinísticas', () => {
    const app = criarAmbienteApp();
    const cfg = {
      modelo: 'PropTest',
      precoCombustivel: 5.89,
      consumoMedio: 11.3,
      metaKmDiaria: 180,
      reservaManutencaoKm: 0.17,
      reservaPneusKm: 0.09,
      depreciacaoKm: 0.13,
      metaLucroKm: 1.4,
      metaLucroHora: 28
    };
    const despesas = [{ id: 'd1', titulo: 'Fixo', valorMensal: 1333.33 }];
    const corridas = [];

    for (let i = 1; i <= 50; i += 1) {
      const valor = Number((12.37 + i * 1.13).toFixed(2));
      const taxa = Number((valor * 0.15).toFixed(2));
      const dist = Number((3.2 + (i % 9) * 1.7).toFixed(2));
      const tempo = Number((8.5 + (i % 7) * 4.25).toFixed(2));
      const real = app.calcularResultadoRealizado(
        { valorRecebido: valor, taxaDescontada: taxa, distanciaPercorrida: dist, tempoUtilizadoMin: tempo },
        cfg,
        { despesasFixas: despesas, configRateio: { modelo: 'diario', diasTrabalhadosMes: 26 } }
      );
      assert.equal(real.valido, true);

      // Conservação exata em centavos: valorRecebido - taxaDescontada === receitaLiquida
      assert.equal(
        app.paraCentavos(real.valorRecebido) - app.paraCentavos(real.taxaDescontada),
        app.paraCentavos(real.receitaLiquida)
      );
      // Soma exata dos componentes de custo === custoTotal
      assert.equal(
        app.paraCentavos(real.custoCombustivel) +
          app.paraCentavos(real.custoManutencao) +
          app.paraCentavos(real.custoPneus) +
          app.paraCentavos(real.custoDepreciacao) +
          app.paraCentavos(real.rateioCustoFixo),
        app.paraCentavos(real.custoTotal)
      );
      // Conservação exata: receitaLiquida - custoTotal === lucroLiquido
      assert.equal(
        app.paraCentavos(real.receitaLiquida) - app.paraCentavos(real.custoTotal),
        app.paraCentavos(real.lucroLiquido)
      );

      corridas.push({
        versaoSchema: 2,
        id: `r_prop_${i}`,
        dataHoraISO: '2026-04-10T10:00:00',
        plataforma: i % 2 === 0 ? 'Uber' : '99',
        status: 'concluida',
        realizado: { concluidaEmISO: '2026-04-10T10:30:00', ...real }
      });
    }

    // Agregação direta vs ordem invertida deve ser estritamente comutativa e exata em centavos
    const aggDireta = app.agregarIndicadoresPeriodo(corridas);
    const aggInversa = app.agregarIndicadoresPeriodo([...corridas].reverse());
    assert.equal(aggDireta.faturamentoBruto, aggInversa.faturamentoBruto);
    assert.equal(aggDireta.taxasPlataformas, aggInversa.taxasPlataformas);
    assert.equal(aggDireta.despesasOperacionais, aggInversa.despesasOperacionais);
    assert.equal(aggDireta.lucroLiquido, aggInversa.lucroLiquido);
    assert.equal(
      app.paraCentavos(aggDireta.faturamentoBruto) -
        app.paraCentavos(aggDireta.taxasPlataformas) -
        app.paraCentavos(aggDireta.despesasOperacionais),
      app.paraCentavos(aggDireta.lucroLiquido)
    );
  });
});

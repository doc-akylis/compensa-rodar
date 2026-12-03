const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { criarAmbienteApp } = require('./helpers');

function criarAmbienteUsuario(userId = 'usr_etapa2') {
  const app = criarAmbienteApp();
  app.salvarUsuarioLogado({
    id: userId,
    nome: 'Motorista Dashboard',
    email: 'dash@compensa.app',
    bio: 'Teste Etapa 2'
  });
  return app;
}

function criarCorridaMock({
  id,
  status = 'concluida',
  plataforma = 'Uber',
  dataHoraISO,
  concluidaEmISO = null,
  valorRecebido = 40,
  taxaDescontada = 0,
  custoCombustivel = 6,
  custoManutencao = 1.5,
  custoPneus = 0.5,
  rateioCustoFixo = 2,
  distanciaPercorrida = 10,
  tempoUtilizadoMin = 30
}) {
  const receitaLiquida = Number((valorRecebido - taxaDescontada).toFixed(2));
  const custoTotal = Number(
    (custoCombustivel + custoManutencao + custoPneus + rateioCustoFixo).toFixed(2)
  );
  const lucroLiquido = Number((receitaLiquida - custoTotal).toFixed(2));

  const base = {
    id,
    dataHoraISO,
    plataforma,
    status,
    estimativa: {
      valorInformado: valorRecebido,
      taxaDescontadaEstimada: taxaDescontada,
      receitaConsiderada: receitaLiquida,
      distanciaKm: distanciaPercorrida || 10,
      tempoMin: tempoUtilizadoMin || 30,
      custoTotal,
      lucroLiquido,
      veredito: lucroLiquido > 0 ? 'compensa' : 'nao-compensa'
    },
    realizado: null,
    cancelamento: null
  };

  if (status === 'concluida') {
    base.realizado = {
      concluidaEmISO: concluidaEmISO || dataHoraISO,
      valorRecebido,
      taxaDescontada,
      receitaLiquida,
      distanciaPercorrida,
      tempoUtilizadoMin,
      custoCombustivel,
      custoManutencao,
      custoPneus,
      rateioCustoFixo,
      custoTotal,
      lucroLiquido,
      observacoes: ''
    };
  } else if (status === 'cancelada') {
    base.cancelamento = {
      canceladaEmISO: dataHoraISO,
      custoCancelamento: 4.5,
      motivo: 'Passageiro desistiu'
    };
  }

  return base;
}

describe('Etapa 2B — Dashboard Financeiro e Camada Analítica (analytics.js, storage.js, dashboard.js)', () => {
  it('1. Agrega apenas corridas concluídas sem dupla contagem e sem mutar entradas', () => {
    const app = criarAmbienteUsuario();
    const originais = [
      criarCorridaMock({
        id: 'c1',
        status: 'concluida',
        plataforma: 'Uber',
        dataHoraISO: '2026-06-10T10:00:00',
        valorRecebido: 100,
        taxaDescontada: 15,
        custoCombustivel: 12,
        custoManutencao: 3,
        custoPneus: 1,
        rateioCustoFixo: 4,
        distanciaPercorrida: 20,
        tempoUtilizadoMin: 60
      }),
      criarCorridaMock({
        id: 'c2',
        status: 'concluida',
        plataforma: '99',
        dataHoraISO: '2026-06-10T14:00:00',
        valorRecebido: 50,
        taxaDescontada: 5,
        custoCombustivel: 6,
        custoManutencao: 2,
        custoPneus: 1,
        rateioCustoFixo: 1,
        distanciaPercorrida: 10,
        tempoUtilizadoMin: 30
      }),
      // Não concluídas não podem entrar nos totais realizados
      criarCorridaMock({
        id: 'c3',
        status: 'aceita',
        dataHoraISO: '2026-06-10T15:00:00',
        valorRecebido: 900
      }),
      criarCorridaMock({
        id: 'c4',
        status: 'recusada',
        dataHoraISO: '2026-06-10T16:00:00',
        valorRecebido: 500
      }),
      criarCorridaMock({
        id: 'c5',
        status: 'cancelada',
        dataHoraISO: '2026-06-10T17:00:00',
        valorRecebido: 300
      })
    ];
    const snapshot = JSON.stringify(originais);

    const resumo = app.agregarIndicadoresPeriodo(originais);

    assert.equal(JSON.stringify(originais), snapshot, 'Array de entrada não deve sofrer mutação');
    assert.equal(resumo.totalCorridasConcluidas, 2);
    assert.equal(resumo.faturamentoBruto, 150);
    assert.equal(resumo.taxasPlataformas, 20);
    assert.equal(resumo.faturamentoAposTaxas, 130);
    assert.equal(resumo.despesasOperacionais, 30); // (12+3+1+4) + (6+2+1+1)
    assert.equal(resumo.custoCombustivelTotal, 18);
    assert.equal(resumo.custoManutencaoTotal, 5);
    assert.equal(resumo.custoPneusTotal, 2);
    assert.equal(resumo.custoFixoRateadoTotal, 5);
    assert.equal(resumo.lucroLiquido, 100); // 130 - 30
    assert.equal(resumo.qtdAceitas, 1);
    assert.equal(resumo.qtdRecusadas, 1);
    assert.equal(resumo.qtdCanceladas, 1);
    assert.equal(resumo.custosCancelamento, 4.5);
    assert.equal(resumo.taxaAceitacao, 80); // 4 aceitas/concluidas/canceladas de 5 decisões
  });

  it('2. Calcula produtividade corretamente e retorna null em tempo/distância ausentes ou divisão por zero', () => {
    const app = criarAmbienteUsuario();

    // Base sem corridas -> todas as métricas de produtividade ficam null
    const vazio = app.agregarIndicadoresPeriodo([]);
    assert.equal(vazio.totalCorridasConcluidas, 0);
    assert.equal(vazio.ganhoLiquidoPorHora, null);
    assert.equal(vazio.faturamentoBrutoPorHora, null);
    assert.equal(vazio.ganhoLiquidoPorKm, null);
    assert.equal(vazio.custoPorKm, null);
    assert.equal(vazio.distanciaTotalKm, null);
    assert.equal(vazio.horasTrabalhadas, null);
    assert.equal(vazio.mediaFaturamentoPorCorrida, null);
    assert.equal(vazio.mediaLucroPorCorrida, null);

    // Base mista: 1 corrida com dados completos e 1 corrida sem tempo/distância válidos (0)
    const parcial = app.agregarIndicadoresPeriodo([
      criarCorridaMock({
        id: 'p1',
        dataHoraISO: '2026-06-10T10:00:00',
        valorRecebido: 120,
        taxaDescontada: 0,
        custoCombustivel: 10,
        custoManutencao: 5,
        custoPneus: 5,
        rateioCustoFixo: 10, // custo 30, lucro 90
        distanciaPercorrida: 30,
        tempoUtilizadoMin: 90 // 1.5h
      }),
      criarCorridaMock({
        id: 'p2',
        dataHoraISO: '2026-06-10T12:00:00',
        valorRecebido: 40,
        taxaDescontada: 0,
        custoCombustivel: 5,
        custoManutencao: 0,
        custoPneus: 0,
        rateioCustoFixo: 5, // custo 10, lucro 30
        distanciaPercorrida: 0,
        tempoUtilizadoMin: 0
      })
    ]);

    assert.equal(parcial.dadosParciaisTempo, true);
    assert.equal(parcial.dadosParciaisDistancia, true);
    assert.equal(parcial.distanciaTotalKm, 30);
    assert.equal(parcial.horasTrabalhadas, 1.5);
    assert.equal(parcial.ganhoLiquidoPorHora, 60); // 90 / 1.5h
    assert.equal(parcial.faturamentoBrutoPorHora, 80); // 120 / 1.5h
    assert.equal(parcial.ganhoLiquidoPorKm, 3); // 90 / 30 km
    assert.equal(parcial.custoPorKm, 1); // 30 / 30 km
    assert.equal(parcial.mediaFaturamentoPorCorrida, 80); // 160 / 2
    assert.equal(parcial.mediaLucroPorCorrida, 60); // 120 / 2
  });

  it('3. Resolve todos os períodos (hoje, ontem, 7d, 30d, semana, mês, mês anterior, personalizado e tudo) e viradas de mês/ano', () => {
    const app = criarAmbienteUsuario();
    const refJan = app.criarDataLocal(2026, 1, 15); // 15/01/2026 (quinta)

    const pHoje = app.obterIntervaloPeriodo('hoje', { referencia: refJan });
    assert.equal(pHoje.inicioKey, '2026-01-15');
    assert.equal(pHoje.fimKey, '2026-01-15');
    assert.equal(pHoje.dias, 1);

    const pOntem = app.obterIntervaloPeriodo('ontem', { referencia: refJan });
    assert.equal(pOntem.inicioKey, '2026-01-14');
    assert.equal(pOntem.fimKey, '2026-01-14');

    const p7 = app.obterIntervaloPeriodo('ultimos_7_dias', { referencia: refJan });
    assert.equal(p7.inicioKey, '2026-01-09');
    assert.equal(p7.fimKey, '2026-01-15');
    assert.equal(p7.dias, 7);

    const p30 = app.obterIntervaloPeriodo('ultimos_30_dias', { referencia: refJan });
    assert.equal(p30.inicioKey, '2025-12-17');
    assert.equal(p30.fimKey, '2026-01-15');
    assert.equal(p30.dias, 30);

    const pSem = app.obterIntervaloPeriodo('esta_semana', { referencia: refJan });
    assert.equal(pSem.inicioKey, '2026-01-12'); // segunda-feira daquela semana
    assert.equal(pSem.fimKey, '2026-01-15');

    const pMes = app.obterIntervaloPeriodo('este_mes', { referencia: refJan });
    assert.equal(pMes.inicioKey, '2026-01-01');
    assert.equal(pMes.fimKey, '2026-01-15');

    // Virada de ano: janeiro -> dezembro do ano anterior
    const pMesAntJan = app.obterIntervaloPeriodo('mes_anterior', { referencia: refJan });
    assert.equal(pMesAntJan.inicioKey, '2025-12-01');
    assert.equal(pMesAntJan.fimKey, '2025-12-31');
    assert.equal(pMesAntJan.dias, 31);

    // Mês anterior a março (fevereiro em ano não bissexto)
    const refMar = app.criarDataLocal(2026, 3, 10);
    const pMesAntMar = app.obterIntervaloPeriodo('mes_anterior', { referencia: refMar });
    assert.equal(pMesAntMar.inicioKey, '2026-02-01');
    assert.equal(pMesAntMar.fimKey, '2026-02-28');
    assert.equal(pMesAntMar.dias, 28);

    // Personalizado válido e inválido
    const pPersOk = app.obterIntervaloPeriodo('personalizado', {
      dataInicio: '2026-05-01',
      dataFim: '2026-05-05'
    });
    assert.equal(pPersOk.valido, true);
    assert.equal(pPersOk.dias, 5);

    const pPersInv = app.obterIntervaloPeriodo('personalizado', {
      dataInicio: '2026-05-10',
      dataFim: '2026-05-01'
    });
    assert.equal(pPersInv.valido, false);

    // Tudo (ilimitado)
    const pTudo = app.obterIntervaloPeriodo('tudo', { referencia: refJan });
    assert.equal(pTudo.valido, true);
    assert.equal(pTudo.ilimitado, true);

    // Respeito ao horário local (23:30 do dia 10 local não cai no dia 11 por causa de UTC)
    const corridaLocalTarde = criarCorridaMock({
      id: 'local_late',
      dataHoraISO: '2026-05-10T23:30:00',
      concluidaEmISO: '2026-05-10T23:45:00'
    });
    assert.equal(app.obterChaveDataCorridaLocal(corridaLocalTarde), '2026-05-10');
  });

  it('4. Comparação entre períodos evita percentuais enganosos com base 0 e sinaliza duração diferente', () => {
    const app = criarAmbienteUsuario();
    const ref = app.criarDataLocal(2026, 6, 10);

    // Caso normal (hoje vs ontem)
    const intHoje = app.obterIntervaloPeriodo('hoje', { referencia: ref });
    const intOntem = app.obterPeriodoAnterior(intHoje);
    const resHoje = app.agregarIndicadoresPeriodo([
      criarCorridaMock({
        id: 'h1',
        dataHoraISO: '2026-06-10T10:00:00',
        valorRecebido: 150,
        custoCombustivel: 10,
        custoManutencao: 5,
        custoPneus: 5,
        rateioCustoFixo: 10 // custo 30, lucro 120
      })
    ]);
    const resOntem = app.agregarIndicadoresPeriodo([
      criarCorridaMock({
        id: 'o1',
        dataHoraISO: '2026-06-09T10:00:00',
        valorRecebido: 100,
        custoCombustivel: 10,
        custoManutencao: 5,
        custoPneus: 5,
        rateioCustoFixo: 0 // custo 20, lucro 80
      })
    ]);

    const compNormal = app.calcularComparacaoPeriodos(resHoje, resOntem, intHoje, intOntem);
    assert.equal(compNormal.aplicavel, true);
    assert.equal(compNormal.faturamento.status, 'calculado');
    assert.equal(compNormal.faturamento.variacaoPercentual, 50);
    assert.equal(compNormal.lucro.variacaoPercentual, 50);

    // Sem dados no período anterior -> sem_dados_anterior e percentual null
    const resVazio = app.agregarIndicadoresPeriodo([]);
    const compSemDados = app.calcularComparacaoPeriodos(resHoje, resVazio, intHoje, intOntem);
    assert.equal(compSemDados.temDadosAnterior, false);
    assert.equal(compSemDados.faturamento.status, 'sem_dados_anterior');
    assert.equal(compSemDados.faturamento.variacaoPercentual, null);

    // Com corrida concluída no anterior mas faturamento 0 -> base_zero e percentual null
    const resZeroFat = app.agregarIndicadoresPeriodo([
      criarCorridaMock({
        id: 'z1',
        dataHoraISO: '2026-06-09T11:00:00',
        valorRecebido: 0,
        custoCombustivel: 0,
        custoManutencao: 0,
        custoPneus: 0,
        rateioCustoFixo: 0
      })
    ]);
    const compBaseZero = app.calcularComparacaoPeriodos(resHoje, resZeroFat, intHoje, intOntem);
    assert.equal(compBaseZero.faturamento.status, 'base_zero');
    assert.equal(compBaseZero.faturamento.variacaoPercentual, null);

    // Este mês (10 dias) vs mês anterior completo (31 dias) -> duracaoDiferente true
    const intMes = app.obterIntervaloPeriodo('este_mes', { referencia: ref });
    const intMesAnt = app.obterPeriodoAnterior(intMes);
    const compDur = app.calcularComparacaoPeriodos(resHoje, resOntem, intMes, intMesAnt);
    assert.equal(compDur.duracaoDiferente, true);
    assert.ok(compDur.avisoDuracao.includes('10 dias'));
    assert.ok(compDur.avisoDuracao.includes('31 dias'));
  });

  it('5. Metas financeiras diárias permitem configurar, editar, desativar, zerar e são compatíveis com backups antigos', () => {
    const app = criarAmbienteUsuario();

    // Padrão inicial
    const padrao = app.carregarMetasFinanceiras();
    assert.equal(padrao.metaDiariaFaturamento.ativa, true);
    assert.equal(padrao.metaDiariaFaturamento.valor, 250);
    assert.equal(padrao.metaDiariaLucro.ativa, true);
    assert.equal(padrao.metaDiariaLucro.valor, 150);

    // Salva metas personalizadas (lucro desativado)
    const salvo = app.salvarMetasFinanceiras({
      metaDiariaFaturamento: { ativa: true, valor: 300 },
      metaDiariaLucro: { ativa: false, valor: 180 }
    });
    assert.equal(salvo.ok, true);
    const carregado = app.carregarMetasFinanceiras();
    assert.equal(carregado.metaDiariaFaturamento.valor, 300);
    assert.equal(carregado.metaDiariaLucro.ativa, false);

    // Progresso em período de 2 dias escala alvo para R$ 600,00
    const int2 = app.obterIntervaloPeriodo('personalizado', {
      dataInicio: '2026-06-01',
      dataFim: '2026-06-02'
    });
    const resumo = app.agregarIndicadoresPeriodo([
      criarCorridaMock({
        id: 'm1',
        dataHoraISO: '2026-06-01T10:00:00',
        valorRecebido: 450,
        custoCombustivel: 50,
        custoManutencao: 0,
        custoPneus: 0,
        rateioCustoFixo: 0
      })
    ]);
    const prog = app.calcularProgressoMetas(resumo, carregado, int2);
    assert.equal(prog.faturamento.status, 'pendente');
    assert.equal(prog.faturamento.valorAlvoPeriodo, 600);
    assert.equal(prog.faturamento.percentual, 75);
    assert.equal(prog.faturamento.restante, 150);
    assert.equal(prog.lucro.status, 'desativada');

    // Meta ativa com valor 0 não divide por zero
    const progZero = app.calcularProgressoMetas(
      resumo,
      {
        metaDiariaFaturamento: { ativa: true, valor: 0 },
        metaDiariaLucro: { ativa: true, valor: 100 }
      },
      int2
    );
    assert.equal(progZero.faturamento.status, 'valor_zero');
    assert.equal(progZero.faturamento.percentual, null);

    // Backup exporta metasFinanceiras e restaura backup antigo sem esse campo com segurança
    const bkpAtual = app.gerarBackupUsuario();
    assert.equal(bkpAtual.dados.metasFinanceiras.metaDiariaFaturamento.valor, 300);

    const bkpSemMetas = app.gerarBackupUsuario();
    delete bkpSemMetas.dados.metasFinanceiras;
    bkpSemMetas.integridade = {
      algoritmo: 'FNV-1a-32',
      checksum: app.calcularChecksumSimples(bkpSemMetas.dados)
    };

    const validacao = app.validarBackup(JSON.stringify(bkpSemMetas));
    assert.equal(validacao.valido, true);
    const rest = app.restaurarBackup(validacao.backupNormalizado);
    assert.equal(rest.ok, true);
    assert.equal(app.carregarMetasFinanceiras().metaDiariaFaturamento.valor, 250);
  });

  it('6. Desempenho por plataforma ordena por lucro líquido decrescente e agrupa ausentes em "Sem identificação"', () => {
    const app = criarAmbienteUsuario();
    const corridas = [
      criarCorridaMock({
        id: 'u1',
        plataforma: 'Uber',
        dataHoraISO: '2026-06-10T09:00:00',
        valorRecebido: 80,
        custoCombustivel: 10,
        custoManutencao: 5,
        custoPneus: 5,
        rateioCustoFixo: 10 // lucro 50
      }),
      criarCorridaMock({
        id: 'n1',
        plataforma: '99',
        dataHoraISO: '2026-06-10T10:00:00',
        valorRecebido: 140,
        taxaDescontada: 10,
        custoCombustivel: 10,
        custoManutencao: 5,
        custoPneus: 5,
        rateioCustoFixo: 10 // lucro 100
      }),
      criarCorridaMock({
        id: 's1',
        plataforma: '',
        dataHoraISO: '2026-06-10T11:00:00',
        valorRecebido: 30,
        custoCombustivel: 5,
        custoManutencao: 0,
        custoPneus: 0,
        rateioCustoFixo: 0 // lucro 25
      })
    ];

    const ranking = app.agregarDesempenhoPorPlataforma(corridas);
    assert.equal(ranking.length, 3);
    assert.equal(ranking[0].plataforma, '99');
    assert.equal(ranking[0].lucroLiquido, 100);
    assert.equal(ranking[1].plataforma, 'Uber');
    assert.equal(ranking[1].lucroLiquido, 50);
    assert.equal(ranking[2].plataforma, 'Sem identificação');
    assert.equal(ranking[2].semIdentificacao, true);
    assert.equal(ranking[2].lucroLiquido, 25);
  });

  it('7. Séries temporais e gráficos SVG nativos refletem totais exatos, prejuízo negativo e estado vazio', () => {
    const app = criarAmbienteUsuario();
    const ref = app.criarDataLocal(2026, 6, 10);
    const int7 = app.obterIntervaloPeriodo('ultimos_7_dias', { referencia: ref });

    // Estado vazio
    const serieVazia = app.agruparSerieTemporal([], int7);
    assert.equal(serieVazia.pontos.length, 0);
    const svgVazio = app.renderizarGraficoFaturamentoSVG(serieVazia);
    assert.equal(svgVazio.includes('<svg'), false);
    assert.ok(svgVazio.includes('Sem corridas concluídas'));

    // Série com ganho em 08/06 e prejuízo líquido em 10/06
    const corridas = [
      criarCorridaMock({
        id: 's1',
        plataforma: 'Uber',
        dataHoraISO: '2026-06-08T10:00:00',
        valorRecebido: 100,
        taxaDescontada: 10,
        custoCombustivel: 15,
        custoManutencao: 5,
        custoPneus: 0,
        rateioCustoFixo: 10 // lucro +60
      }),
      criarCorridaMock({
        id: 's2',
        plataforma: '99',
        dataHoraISO: '2026-06-10T10:00:00',
        valorRecebido: 20,
        taxaDescontada: 5,
        custoCombustivel: 20,
        custoManutencao: 5,
        custoPneus: 0,
        rateioCustoFixo: 10 // receita 15 - custo 35 = lucro -20
      })
    ];

    const resumo = app.agregarIndicadoresPeriodo(corridas);
    const serie = app.agruparSerieTemporal(corridas, int7);
    assert.equal(serie.granularidade, 'dia');
    assert.equal(serie.pontos.length, 7);

    const somaFatSerie = serie.pontos.reduce((acc, p) => acc + p.faturamentoBruto, 0);
    const somaLucroSerie = serie.pontos.reduce((acc, p) => acc + p.lucroLiquido, 0);
    assert.equal(somaFatSerie, resumo.faturamentoBruto);
    assert.equal(somaLucroSerie, resumo.lucroLiquido);

    const svgFat = app.renderizarGraficoFaturamentoSVG(serie);
    const svgLucro = app.renderizarGraficoLucroSVG(serie);
    const svgComp = app.renderizarGraficoFaturamentoVsDespesasSVG(resumo);
    const svgPlat = app.renderizarGraficoPlataformasSVG(app.agregarDesempenhoPorPlataforma(corridas));

    assert.ok(svgFat.includes('<svg') && svgFat.includes('role="img"'));
    assert.ok(svgLucro.includes('<svg') && svgLucro.includes('hatchPrejuizo'), 'Gráfico de lucro deve destacar prejuízo com padrão específico');
    assert.ok(svgComp.includes('<svg') && svgComp.includes('Despesas') && svgComp.includes('Bruto'));
    assert.ok(svgPlat.includes('<svg') && svgPlat.includes('Uber') && svgPlat.includes('99'));
  });

  it('8. Integração completa: registro, conclusão, alteração de custos fixos e reconstrução após recarga', () => {
    const app = criarAmbienteUsuario();
    const cfg = {
      versaoSchema: 2,
      modelo: 'Onix Teste',
      precoCombustivel: 6,
      consumoMedio: 12, // 0,50/km
      reservaManutencaoKm: 0.2,
      reservaPneusKm: 0.1, // variável = 0,80/km
      metaKmDiaria: 100,
      metaLucroKm: 1.5,
      metaLucroHora: 25
    };
    app.salvarConfigVeiculo(cfg);

    // Adiciona despesa fixa de R$ 2.000,00 -> diário = 100/dia -> fixoKm = 1,00/km -> totalKm = 1,80/km
    app.salvarDespesasFixas([{ id: 'd1', titulo: 'Aluguel', valorMensal: 2000, categoria: 'Aluguel' }]);
    app.salvarConfigRateio({
      modelo: 'diario',
      diasTrabalhadosMes: 20,
      kmMensalEstimado: 2000,
      horasMensaisEstimadas: 160
    });

    const est = app.calcularViabilidadeCorrida(
      {
        plataforma: 'Uber',
        valorInformado: 50,
        kmEmbarque: 0,
        kmViagem: 10,
        tempoEmbarqueMin: 0,
        tempoViagemMin: 30
      },
      cfg,
      {
        despesasFixas: app.carregarDespesasFixas(),
        configRateio: app.carregarConfigRateio(),
        configPlataforma: { modoValor: 'liquido', taxaPercentual: 0, taxaFixa: 0 }
      }
    );
    assert.equal(est.valido, true);
    assert.ok(Math.abs(est.custoTotal - 18) < 1e-9);
    assert.ok(Math.abs(est.lucroLiquido - 32) < 1e-9);

    app.adicionarCorrida({
      versaoSchema: 2,
      id: 'int_1',
      dataHoraISO: new Date().toISOString(),
      atualizadoEmISO: new Date().toISOString(),
      plataforma: 'Uber',
      status: 'aceita',
      estimativa: est,
      realizado: null,
      cancelamento: null
    });

    const concluida = app.concluirCorrida('int_1', {
      valorRecebido: '50',
      taxaDescontada: '0',
      distanciaPercorrida: '10',
      tempoUtilizadoMin: '30',
      observacoes: 'Sem imprevistos'
    });
    assert.equal(concluida.ok, true);

    // Altera despesa fixa e modelo de rateio -> dashboard recebe novo contexto automaticamente sem corromper histórico realizado
    app.salvarDespesasFixas([{ id: 'd1', titulo: 'Aluguel', valorMensal: 3200, categoria: 'Aluguel' }]);
    app.salvarConfigRateio({
      modelo: 'por_hora',
      diasTrabalhadosMes: 20,
      kmMensalEstimado: 2000,
      horasMensaisEstimadas: 160
    }); // fixoHora = 20/h

    const dash = app.construirDadosDashboard(app.carregarCorridas(), {
      periodo: 'hoje'
    });
    assert.equal(dash.valido, true);
    assert.equal(dash.resumo.faturamentoBruto, 50);
    assert.ok(Math.abs(dash.resumo.lucroLiquido - 32) < 1e-9); // Histórico realizado preservado no fechamento!
    assert.equal(dash.custosFixosContexto.rateio.modelo, 'por_hora');
    assert.equal(dash.custosFixosContexto.rateio.custoFixoPorHora, 20);
  });
});

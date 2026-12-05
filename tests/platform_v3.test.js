const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { criarAmbienteApp, MockStorage } = require('./helpers');

function hojeChaveLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

describe('Plataforma Integrada v3 — Domínio, Precisão, Segurança e Fluxo Completo', () => {
  it('1. Precisão monetária em centavos inteiros (HALF_UP, 0.1+0.2=0.3 e divisão por zero segura)', () => {
    const app = criarAmbienteApp();
    assert.equal(app.paraCentavos(0.1) + app.paraCentavos(0.2), 30);
    assert.equal(app.deCentavos(app.somarCentavos(10, 20)), 0.3);
    assert.equal(app.somarValoresReais([0.1, 0.2, 0.3]), 0.6);
    assert.equal(app.paraCentavos(1.005), 101); // HALF_UP
    assert.equal(app.paraCentavos(-1.005), -101);
    assert.equal(app.dividirCentavos(1000, 0), null);
    assert.equal(app.dividirCentavos(1000, 3), 333);
    assert.equal(app.aplicarPercentualCentavos(5000, 20), 1000);
    assert.equal(app.calcularMargemLiquidaPercentual(25, 100), 25);
    assert.equal(app.calcularMargemLiquidaPercentual(25, 0), null);
  });

  it('2. Máquina de estados de corrida/oferta valida transições permitidas e bloqueia inválidas', () => {
    const app = criarAmbienteApp();
    assert.equal(app.validarTransicaoStatusCorrida('ofertada', 'aceita').ok, true);
    assert.equal(app.validarTransicaoStatusCorrida('ofertada', 'recusada').ok, true);
    assert.equal(app.validarTransicaoStatusCorrida('aceita', 'concluida').ok, true);
    assert.equal(app.validarTransicaoStatusCorrida('aceita', 'cancelada').ok, true);

    assert.equal(app.validarTransicaoStatusCorrida('recusada', 'concluida').ok, false);
    assert.equal(app.validarTransicaoStatusCorrida('concluida', 'cancelada').ok, false);
    assert.equal(app.validarTransicaoStatusCorrida('cancelada', 'aceita').ok, false);
    assert.equal(app.validarTransicaoStatusCorrida('ofertada', 'concluida').ok, false);
  });

  it('3. Abastecimento: tanque cheio + parcial acumulados, rejeição de regressão de hodômetro e outliers', () => {
    const app = criarAmbienteApp();
    // Divergência > R$ 0,50 bloqueada na criação
    const invalido = app.validarECriarAbastecimento({
      litros: 20,
      precoPorLitro: 6.0,
      valorTotal: 140.0,
      hodometroKm: 10000,
      tanqueCheio: true
    });
    assert.equal(invalido.ok, false);

    // Pequeno arredondamento da bomba (R$ 0,10) aceito
    const a1 = app.validarECriarAbastecimento({
      data: '2026-04-01',
      litros: 30,
      precoPorLitro: 6.0,
      valorTotal: 180.1,
      hodometroKm: 10000,
      tanqueCheio: true
    });
    assert.equal(a1.ok, true);

    // Abastecimento parcial intermediário (10 L) — não fecha ciclo ainda
    const a2 = app.validarECriarAbastecimento({
      data: '2026-04-03',
      litros: 10,
      precoPorLitro: 6.0,
      hodometroKm: 10150,
      tanqueCheio: false
    });
    // Próximo tanque cheio (30 L) em 10400 km -> 400 km / (10 + 30 L) = 10.00 km/L
    const a3 = app.validarECriarAbastecimento({
      data: '2026-04-05',
      litros: 30,
      precoPorLitro: 6.0,
      hodometroKm: 10400,
      tanqueCheio: true
    });
    // Regressão de hodômetro (10200 < 10400) -> sinalizada sem contaminar a âncora seguinte
    const aRegressao = app.validarECriarAbastecimento({
      data: '2026-04-06',
      litros: 15,
      precoPorLitro: 6.0,
      hodometroKm: 10200,
      tanqueCheio: true
    });
    // Nova âncora válida pós-regressão (10700 km) + próximo trecho outlier (500 km / 5 L = 100 km/L > 45 km/L)
    const aNovaAncora = app.validarECriarAbastecimento({
      data: '2026-04-07',
      litros: 20,
      precoPorLitro: 6.0,
      hodometroKm: 10700,
      tanqueCheio: true
    });
    const aOutlier = app.validarECriarAbastecimento({
      data: '2026-04-08',
      litros: 5,
      precoPorLitro: 6.0,
      hodometroKm: 11200,
      tanqueCheio: true
    });

    const stats = app.calcularEstatisticasAbastecimento([
      a1.dados,
      a2.dados,
      a3.dados,
      aRegressao.dados,
      aNovaAncora.dados,
      aOutlier.dados
    ]);
    assert.equal(stats.consumoMedioRealKmL, 10);
    assert.equal(stats.custoCombustivelRealPorKm, 0.6);
    assert.equal(stats.segmentosValidos.length, 1);
    assert.equal(stats.inconsistencias.length, 2);
  });

  it('4. Manutenção: 10 categorias, alertas preventivos por data (<=15d) e hodômetro (<=500 km)', () => {
    const app = criarAmbienteApp();
    assert.equal(app.CATEGORIAS_MANUTENCAO.length, 10);

    // Próxima revisão km <= hodômetro atual deve falhar
    const invalida = app.validarECriarManutencao({
      categoria: 'oleo_filtros',
      descricao: 'Troca de óleo',
      valor: 220,
      hodometroKm: 50000,
      proximaRevisaoKm: 49000
    });
    assert.equal(invalida.ok, false);

    const mVencidaData = app.validarECriarManutencao({
      veiculoId: 'veh_1',
      categoria: 'freios',
      descricao: 'Pastilhas dianteiras',
      data: '2026-01-10',
      valor: 300,
      hodometroKm: 45000,
      proximaRevisaoData: '2026-04-01'
    });
    const mProximaKm = app.validarECriarManutencao({
      veiculoId: 'veh_1',
      categoria: 'oleo_filtros',
      descricao: 'Óleo sintético 5W30',
      data: '2026-03-01',
      valor: 250,
      hodometroKm: 45000,
      proximaRevisaoKm: 50300
    });
    const mOk = app.validarECriarManutencao({
      veiculoId: 'veh_1',
      categoria: 'pneus',
      descricao: 'Rodízio',
      data: '2026-03-15',
      valor: 80,
      hodometroKm: 49000,
      proximaRevisaoData: '2026-09-01',
      proximaRevisaoKm: 60000
    });

    const resumo = app.calcularResumoManutencao(
      [mVencidaData.dados, mProximaKm.dados, mOk.dados],
      { id: 'veh_1', hodometroAtualKm: 50000 },
      new Date('2026-04-10T12:00:00')
    );

    assert.equal(resumo.totalRegistros, 3);
    assert.equal(resumo.totalGasto, 630);
    assert.equal(resumo.alertasUrgentes, 1);
    assert.equal(resumo.alertasProximos, 1);
    assert.equal(resumo.alertas[0].severidade, 'vencida');
    assert.equal(resumo.alertas[1].severidade, 'proxima');
  });

  it('5. Fluxo de caixa separa operacional vs pessoal e bloqueia duplicidade contábil e exclusão indevida', () => {
    const app = criarAmbienteApp();
    app.AuthProviderLocal.criarPerfil({ nome: 'Motorista Caixa', email: 'caixa@teste.com' });

    const ab = app.registrarAbastecimentoCasoUso({
      data: hojeChaveLocal(),
      posto: 'Posto Central',
      combustivel: 'Gasolina',
      litros: 20,
      precoPorLitro: 6.0,
      hodometroKm: 15000,
      tanqueCheio: true
    });
    assert.equal(ab.ok, true);

    // Tenta lançar manualmente com mesma origemContabil + origemId -> bloqueado
    const dup = app.registrarLancamentoCaixaCasoUso({
      data: hojeChaveLocal(),
      tipo: 'despesa',
      escopo: 'operacional',
      categoria: 'combustivel',
      titulo: 'Tentativa duplicada',
      valor: 120,
      origemContabil: 'abastecimento',
      origemId: ab.abastecimento.id
    });
    assert.equal(dup.ok, false);

    // Tenta excluir lançamento de abastecimento diretamente pelo caixa -> bloqueado
    const caixaAtual = app.carregarLancamentosCaixa();
    const lancAbast = caixaAtual.find((l) => l.origemContabil === 'abastecimento');
    assert.ok(lancAbast);
    const delBloqueado = app.excluirLancamentoCaixaCasoUso(lancAbast.id);
    assert.equal(delBloqueado.ok, false);

    // Lança despesa pessoal manual e valida separação operacional vs pessoal
    const pessoal = app.registrarLancamentoCaixaCasoUso({
      data: hojeChaveLocal(),
      tipo: 'despesa',
      escopo: 'pessoal',
      categoria: 'alimentacao',
      titulo: 'Almoço família',
      valor: 55
    });
    assert.equal(pessoal.ok, true);

    const fluxo = app.calcularFluxoCaixa(app.carregarLancamentosCaixa());
    assert.equal(fluxo.despesasOperacionais, 120);
    assert.equal(fluxo.despesasPessoais, 55);
    assert.equal(fluxo.saldoOperacional, -120);
    assert.equal(fluxo.saldoGeral, -175);
  });

  it('6. Mapas, privacidade GPS, provedor substituível e Assistente IA com bloqueio sem consentimento e sem PII', async () => {
    const app = criarAmbienteApp();
    app.AuthProviderLocal.criarPerfil({ nome: 'Motorista Privacidade', email: 'privado@teste.com' });

    // GPS bloqueado sem consentimento explícito
    const gpsBloq = app.registrarLocalizacaoCasoUso({
      regiaoOrigem: 'Centro',
      regiaoDestino: 'Aeroporto',
      latOrigem: 0.0349,
      lngOrigem: -51.0694,
      valor: 42,
      lucroLiquido: 28,
      distanciaKm: 12,
      capturadoPorGPS: true
    });
    assert.equal(gpsBloq.ok, false);

    // Registro manual permitido sem GPS e GPS permitido após consentimento explícito
    app.salvarConfigPlataformaV3({ consentimentoGeolocalizacao: true });
    const gpsOk = app.registrarLocalizacaoCasoUso({
      regiaoOrigem: 'Centro',
      regiaoDestino: 'Aeroporto',
      latOrigem: 0.0349,
      lngOrigem: -51.0694,
      valor: 42,
      lucroLiquido: 28,
      distanciaKm: 12,
      capturadoPorGPS: true
    });
    assert.equal(gpsOk.ok, true);

    const svgMapa = app.obterProvedorMapaAtivo().renderizar(app.carregarLocalizacoes());
    assert.ok(svgMapa.includes('<svg') && svgMapa.includes('circle'));

    // Troca de provedor de mapa via contrato
    assert.equal(app.registrarProvedorMapa({ id: 'invalido' }).ok, false);
    assert.equal(app.registrarProvedorMapa({ id: 'osm_mock', renderizar: () => '<div>OSM</div>' }).ok, true);
    assert.equal(app.obterProvedorMapaAtivo().renderizar([]), '<div>OSM</div>');

    // Assistente local determinístico funciona offline
    const respLocal = await app.consultarAssistenteFinanceiro('Qual região dá mais lucro?', {
      localizacoes: app.carregarLocalizacoes(),
      corridas: [],
      usuario: { nome: 'Sigiloso', email: 'privado@teste.com' }
    });
    assert.equal(respLocal.ok, true);
    assert.ok(respLocal.resposta.includes('Centro'));

    // Provedor externo de IA bloqueado sem consentimento e sem vazamento de PII quando autorizado
    let contextoRecebidoExterno = null;
    app.registrarProvedorIA({
      id: 'externo_mock',
      externo: true,
      async responder(pergunta, ctx) {
        contextoRecebidoExterno = ctx;
        return { ok: true, provedor: 'externo_mock', resposta: `OK:${pergunta}`, detalhes: [] };
      }
    });

    const semConsent = await app.consultarAssistenteFinanceiro('Resumo', { usuario: { nome: 'X' }, email: 'a@b.c' }, { consentimentoIAExterna: false });
    assert.equal(semConsent.ok, false);
    assert.ok(semConsent.fallback && semConsent.fallback.ok);
    assert.equal(contextoRecebidoExterno, null);

    const comConsent = await app.consultarAssistenteFinanceiro('Resumo', { usuario: { nome: 'X' }, email: 'a@b.c', corridas: [] }, { consentimentoIAExterna: true });
    assert.equal(comConsent.ok, true);
    assert.equal(contextoRecebidoExterno.usuario, undefined);
    assert.equal(contextoRecebidoExterno.email, undefined);
  });

  it('7. Adaptadores de plataforma honestos e importação CSV idempotente', () => {
    const app = criarAmbienteApp();
    app.AuthProviderLocal.criarPerfil({ nome: 'Motorista CSV', email: 'csv@teste.com' });

    const lista = app.listarStatusIntegracoesPlataformas();
    const uber = lista.find((p) => p.id === 'uber');
    const p99 = lista.find((p) => p.id === '99');
    const indrive = lista.find((p) => p.id === 'indrive');
    assert.equal(uber.statusIntegracao, 'BLOQUEADO_DEPENDENCIA_EXTERNA');
    assert.equal(p99.statusIntegracao, 'BLOQUEADO_DEPENDENCIA_EXTERNA');
    assert.equal(indrive.statusIntegracao, 'BLOQUEADO_DEPENDENCIA_EXTERNA');

    // Adaptador não autorizado deve ser rejeitado
    assert.equal(app.registrarAdaptadorPlataformaAutorizado({ id: 'uber', possuiAutorizacaoOficial: false }).ok, false);

    const csv = [
      'data;plataforma;valorRecebido;taxa;distanciaKm;tempoMin',
      `${hojeChaveLocal()};Uber;45,00;5,00;15;30`,
      `${hojeChaveLocal()};99;32,00;2,00;10;20`
    ].join('\n');

    const imp1 = app.importarCorridasCSVCasoUso(csv);
    assert.equal(imp1.ok, true);
    assert.equal(imp1.importadas, 2);
    assert.equal(imp1.ignoradas, 0);

    // Reimportação do mesmo CSV não pode duplicar corridas nem caixa
    const imp2 = app.importarCorridasCSVCasoUso(csv);
    assert.equal(imp2.ok, true);
    assert.equal(imp2.importadas, 0);
    assert.equal(imp2.ignoradas, 2);
    assert.equal(app.carregarCorridas().length, 2);
    assert.equal(app.carregarLancamentosCaixa().length, 2);
    assert.equal(app.validarIntegridadeDadosUsuario().valido, true);
  });

  it('8. Migração v2 -> v3 idempotente, backup pré-migração e rollback atômico em falha de escrita', () => {
    const storage = new MockStorage();
    const app = criarAmbienteApp(storage);
    app.AuthProviderLocal.criarPerfil({ nome: 'Motorista Migracao', email: 'mig@teste.com' });

    // Simula estado v2 pré-existente com corrida concluída e sem schema v3
    const userId = app.obterIdUsuarioAtivo();
    storage.removeItem(app.obterChaveV3(app.CHAVES_V3.SCHEMA_V3, userId));
    storage.removeItem(app.obterChaveV3(app.CHAVES_V3.LANCAMENTOS_CAIXA, userId));
    app.adicionarCorrida({
      versaoSchema: 2,
      id: 'ride_v2_01',
      dataHoraISO: `${hojeChaveLocal()}T10:00:00`,
      plataforma: 'Uber',
      status: 'concluida',
      estimativa: null,
      realizado: {
        concluidaEmISO: `${hojeChaveLocal()}T10:25:00`,
        valorRecebido: 50,
        taxaDescontada: 5,
        receitaLiquida: 45,
        distanciaPercorrida: 15,
        tempoUtilizadoMin: 25,
        custoTotal: 15,
        lucroLiquido: 30
      }
    });

    const m1 = app.executarMigracaoV3(userId);
    assert.equal(m1.ok, true);
    assert.equal(m1.migrado, true);
    assert.equal(m1.lancamentosMigrados, 1);
    assert.ok(storage.getItem(app.obterChaveV3(app.CHAVES_V3.BACKUP_PRE_V3, userId)));

    // Segunda execução deve ser estritamente idempotente
    const m2 = app.executarMigracaoV3(userId);
    assert.equal(m2.ok, true);
    assert.equal(m2.migrado, false);
    assert.equal(app.carregarLancamentosCaixa(userId).length, 1);

    // Transação atômica com falha no meio (QuotaExceededError) deve restaurar estado anterior
    storage.setItem('chave_tx_1', JSON.stringify('valor_antigo'));
    storage.failWriteAfter(1);
    const txFail = app.executarTransacaoStorage([
      { chaveCompleta: 'chave_tx_1', valor: 'valor_novo_1' },
      { chaveCompleta: 'chave_tx_2', valor: 'valor_novo_2' }
    ]);
    assert.equal(txFail.ok, false);
    assert.equal(JSON.parse(storage.getItem('chave_tx_1')), 'valor_antigo');
    assert.equal(storage.getItem('chave_tx_2'), null);
  });

  it('9. FLUXO COMPLETO PONTA A PONTA (13 etapas): veículo -> custos -> abastecimento -> manutenção -> oferta -> corrida -> caixa -> motor -> dashboard -> relatório/CSV -> backup v3 -> restauração -> integridade', () => {
    const storage = new MockStorage();
    const app = criarAmbienteApp(storage);
    app.AuthProviderLocal.criarPerfil({ nome: 'Carlos Integrado', email: 'carlos@compensa.com', bio: 'Macapá • Uber e 99' });
    const hoje = hojeChaveLocal();

    // 1. Cadastrar veículo com depreciação e hodômetro
    const resVeh = app.salvarVeiculoCasoUso({
      id: 'veh_onix',
      modelo: 'Onix Plus 1.0 Turbo',
      placa: 'ABC1D23',
      ano: 2024,
      combustivel: 'Gasolina',
      precoCombustivel: 6.0,
      consumoMedio: 12.0,
      manutencaoKm: 0.15,
      pneusKm: 0.08,
      depreciacaoKm: 0.12,
      hodometroAtualKm: 20000,
      metaKmDiaria: 200,
      metaLucroKm: 1.5,
      metaLucroHora: 25
    });
    assert.equal(resVeh.ok, true);
    assert.equal(app.carregarConfigVeiculo().modelo, 'Onix Plus 1.0 Turbo');
    assert.equal(app.carregarConfigVeiculo().depreciacaoKm, 0.12);

    // 2. Configurar despesas fixas e modelo de rateio diário
    app.salvarDespesasFixas([
      { id: 'fix_1', titulo: 'Seguro Auto', valorMensal: 300 },
      { id: 'fix_2', titulo: 'Financiamento', valorMensal: 1200 }
    ]);
    app.salvarConfigRateio({ modelo: 'diario', diasTrabalhadosMes: 25, kmMensalEstimado: 4000, horasMensaisEstimadas: 200 });

    // 3. Registrar abastecimentos (tanque cheio -> parcial -> tanque cheio) e sincronizar consumo real (10 km/L)
    const ab1 = app.registrarAbastecimentoCasoUso({
      veiculoId: 'veh_onix',
      data: hoje,
      posto: 'Shell Centro',
      combustivel: 'Gasolina',
      litros: 20,
      precoPorLitro: 6.0,
      hodometroKm: 20000,
      tanqueCheio: true
    });
    const ab2 = app.registrarAbastecimentoCasoUso({
      veiculoId: 'veh_onix',
      data: hoje,
      posto: 'Shell Centro',
      combustivel: 'Gasolina',
      litros: 10,
      precoPorLitro: 6.0,
      hodometroKm: 20150,
      tanqueCheio: false
    });
    const ab3 = app.registrarAbastecimentoCasoUso({
      veiculoId: 'veh_onix',
      data: hoje,
      posto: 'Shell Centro',
      combustivel: 'Gasolina',
      litros: 30,
      precoPorLitro: 6.0,
      hodometroKm: 20400,
      tanqueCheio: true,
      atualizarConsumoVeiculo: true
    });
    assert.equal(ab1.ok && ab2.ok && ab3.ok, true);
    assert.equal(ab3.estatisticas.consumoMedioRealKmL, 10);
    assert.equal(app.carregarConfigVeiculo().consumoMedio, 10);
    assert.equal(app.obterVeiculoAtivo().hodometroAtualKm, 20400);

    // 4. Registrar manutenção com alerta preventivo (próxima revisão em 20700 km -> faltam 300 km <= 500 km)
    const mnt = app.registrarManutencaoCasoUso({
      veiculoId: 'veh_onix',
      categoria: 'oleo_filtros',
      descricao: 'Troca óleo + filtro',
      data: hoje,
      valor: 240,
      hodometroKm: 20400,
      proximaRevisaoKm: 20700,
      oficina: 'Auto Center Norte'
    });
    assert.equal(mnt.ok, true);
    assert.equal(mnt.resumo.alertasProximos, 1);

    // 5. Simular corrida e registrar oferta
    const sim = app.calcularViabilidadeCorrida(
      {
        plataforma: 'Uber',
        valorInformado: 60,
        kmEmbarque: 2,
        kmViagem: 18,
        tempoEmbarqueMin: 5,
        tempoViagemMin: 35
      },
      app.carregarConfigVeiculo()
    );
    assert.equal(sim.valido, true);
    assert.equal(sim.prontoParaSalvar, true);
    assert.equal(sim.custoDepreciacao, 2.4); // 20 km * 0.12
    assert.ok(sim.margemPercentual !== null);

    const of = app.registrarOfertaCasoUso({
      plataforma: 'Uber',
      origem: 'manual',
      valorInformado: 60,
      kmEmbarque: 2,
      kmViagem: 18,
      tempoEmbarqueMin: 5,
      tempoViagemMin: 35,
      status: 'aceita',
      veredito: sim.veredito
    });
    assert.equal(of.ok, true);

    // 6. Aceitar e concluir corrida + sincronizar caixa
    const calcReal = app.calcularResultadoRealizado(
      {
        valorRecebido: 62,
        taxaDescontada: 2,
        distanciaPercorrida: 20,
        tempoUtilizadoMin: 40
      },
      app.carregarConfigVeiculo()
    );
    assert.equal(calcReal.valido, true);
    const corridaConcluida = {
      versaoSchema: 2,
      id: 'ride_e2e_01',
      dataHoraISO: `${hoje}T14:00:00`,
      plataforma: 'Uber',
      veiculoId: 'veh_onix',
      status: 'concluida',
      estimativa: sim,
      realizado: { concluidaEmISO: `${hoje}T14:40:00`, ...calcReal, observacoes: 'Viagem aeroporto' }
    };
    assert.equal(app.adicionarCorrida(corridaConcluida).ok, true);
    assert.equal(app.sincronizarCorridaConcluidaNoCaixa(corridaConcluida).ok, true);

    // 7. Registrar lançamento manual operacional e despesa pessoal
    assert.equal(
      app.registrarLancamentoCaixaCasoUso({
        data: hoje,
        tipo: 'despesa',
        escopo: 'operacional',
        categoria: 'lavagem',
        titulo: 'Lavagem completa',
        valor: 50
      }).ok,
      true
    );
    assert.equal(
      app.registrarLancamentoCaixaCasoUso({
        data: hoje,
        tipo: 'despesa',
        escopo: 'pessoal',
        categoria: 'alimentacao',
        titulo: 'Jantar pessoal',
        valor: 45
      }).ok,
      true
    );

    // 8. Calcular panorama financeiro consolidado (motor único)
    const ctx = app.obterContextoCompletoUsuario();
    const pan = app.calcularPanoramaFinanceiroConsolidado({
      ...ctx,
      corridasPeriodo: ctx.corridas
    });
    assert.equal(pan.realizadoCorridas.faturamentoBruto, 62);
    assert.equal(pan.realizadoCorridas.taxasPlataformas, 2);
    assert.equal(pan.realizadoCorridas.faturamentoAposTaxas, 60);
    assert.equal(pan.realizadoOperacional.combustivelPago, 360); // 120 + 60 + 180
    assert.equal(pan.realizadoOperacional.manutencaoPaga, 240);
    assert.equal(pan.realizadoOperacional.fluxoCaixa.receitasOperacionais, 60);
    // Despesas operacionais caixa = 360 comb + 240 mnt + 50 lavagem = 650
    assert.equal(pan.realizadoOperacional.fluxoCaixa.despesasOperacionais, 650);
    assert.equal(pan.realizadoOperacional.fluxoCaixa.despesasPessoais, 45);
    assert.equal(pan.pontoEquilibrio.viavel, true);

    // 9. Verificar Dashboard Financeiro com os mesmos números oficiais
    const dash = app.construirDadosDashboard(ctx.corridas, {
      periodo: 'hoje',
      despesasFixas: ctx.despesasFixas,
      configRateio: ctx.configRateio,
      configVeiculo: ctx.configVeiculo
    });
    assert.equal(dash.resumo.faturamentoBruto, pan.realizadoCorridas.faturamentoBruto);
    assert.equal(dash.resumo.lucroLiquido, pan.realizadoCorridas.lucroLiquido);

    // 10. Gerar relatório consolidado + CSV seguro (inclusive teste de neutralização de fórmula)
    const rel = app.gerarRelatorioConsolidado(ctx, { periodo: 'hoje', plataforma: 'Uber', veiculoId: 'veh_onix' });
    assert.equal(rel.valido, true);
    assert.equal(rel.resumoCorridas.totalCorridasConcluidas, 1);
    const csvRel = app.gerarCSVRelatorioConsolidado(rel);
    assert.ok(csvRel.startsWith('\uFEFF'));
    assert.ok(csvRel.includes('62.00') && csvRel.includes('360.00') && csvRel.includes('240.00'));
    assert.equal(app.sanitizarCelulaCSV('=SUM(A1:A5)'), "'=SUM(A1:A5)");
    assert.equal(app.sanitizarCelulaCSV('+CMD|calc'), "'+CMD|calc");
    assert.equal(app.sanitizarCelulaCSV('@HYPERLINK'), "'@HYPERLINK");

    // 11. Exportar backup JSON v3 completo (sem senha e com checksum FNV-1a)
    const bkpV3 = app.gerarBackupCompletoV3(app.obterUsuarioLogado());
    assert.equal(bkpV3.versaoBackup, 3);
    assert.equal(bkpV3.versaoSchema, 3);
    assert.equal(bkpV3.perfil.email, 'carlos@compensa.com');
    assert.equal(JSON.stringify(bkpV3).includes('"senha"'), false);
    assert.ok(bkpV3.integridade.checksum.length === 8);

    // 12. Alterar dados locais e restaurar backup v3 (e rejeitar backup adulterado)
    const bkpCorrompido = JSON.parse(JSON.stringify(bkpV3));
    bkpCorrompido.dados.abastecimentos = [];
    assert.equal(app.restaurarBackupCompletoV3(bkpCorrompido).ok, false);

    app.salvarAbastecimentos([]);
    app.salvarManutencoes([]);
    app.salvarLancamentosCaixa([]);
    assert.equal(app.carregarAbastecimentos().length, 0);

    const resRest = app.restaurarBackupCompletoV3(JSON.stringify(bkpV3));
    assert.equal(resRest.ok, true);
    assert.equal(resRest.integridade.valido, true);

    // 13. Validar integridade integral pós-restauração e zero duplicidade
    assert.equal(app.carregarVeiculos().length >= 1, true);
    assert.equal(app.carregarAbastecimentos().length, 3);
    assert.equal(app.carregarManutencoes().length, 1);
    assert.equal(app.carregarCorridas().length, 1);
    // 3 abastecimentos + 1 manutenção + 1 corrida + 2 manuais = 7 lançamentos únicos
    assert.equal(app.carregarLancamentosCaixa().length, 7);
    assert.equal(app.validarIntegridadeDadosUsuario().valido, true);
    assert.equal(app.validarIntegridadeDadosUsuario().problemas.length, 0);
  });
});

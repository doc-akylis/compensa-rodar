const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { criarAmbienteApp } = require('./helpers');

function criarCorridaTeste(app, overrides = {}) {
  const agora = new Date().toISOString();
  return {
    versaoSchema: 2,
    id: app.gerarId('ride'),
    dataHoraISO: agora,
    atualizadoEmISO: agora,
    plataforma: 'Uber',
    status: 'aceita',
    migradoDeLegado: false,
    pendenteConfirmacao: false,
    estimativa: {
      modoValor: 'liquido',
      valorInformado: 30,
      taxaPercentual: 0,
      taxaFixa: 0,
      valorTaxa: 0,
      receitaConsiderada: 30,
      kmEmbarque: 1,
      kmViagem: 9,
      kmAdicional: 0,
      distanciaTotal: 10,
      tempoEmbarqueMin: 5,
      tempoViagemMin: 25,
      tempoAdicionalMin: 0,
      tempoTotalMin: 30,
      custoCombustivel: 5,
      custoManutencao: 2,
      custoPneus: 1,
      rateioCustoFixo: 2,
      modeloRateio: 'diario',
      custoTotal: 10,
      lucroLiquido: 20,
      liquidoKm: 2,
      ganhoHora: 40
    },
    realizado: null,
    cancelamento: null,
    ...overrides
  };
}

describe('Etapa 2 — Ciclo de Vida das Corridas e Fechamento (dashboard.js)', () => {
  it('1-7. Separa recusada, aceita, concluida e cancelada sem contaminar fechamento realizado', () => {
    const app = criarAmbienteApp();
    app.salvarUsuarioLogado({ id: 'u_life', nome: 'Driver', email: 'd@d.com' });
    app.salvarConfigVeiculo({
      modelo: 'Onix',
      precoCombustivel: 5,
      consumoMedio: 10,
      metaKmDiaria: 100,
      reservaManutencaoKm: 0.2,
      reservaPneusKm: 0.1,
      metaLucroKm: 1.5,
      metaLucroHora: 30
    });
    app.salvarDespesasFixas([]);

    const rRecusada = criarCorridaTeste(app, { id: 'r1', status: 'recusada' });
    const rAceita = criarCorridaTeste(app, { id: 'r2', status: 'aceita' });
    const rParaConcluir = criarCorridaTeste(app, { id: 'r3', status: 'aceita' });
    const rParaCancelar = criarCorridaTeste(app, { id: 'r4', status: 'aceita' });

    app.adicionarCorrida(rRecusada);
    app.adicionarCorrida(rAceita);
    app.adicionarCorrida(rParaConcluir);
    app.adicionarCorrida(rParaCancelar);

    // Antes de concluir r3: faturamento e lucro realizados DEVEM ser zero!
    const indAntes = app.calcularIndicadoresDashboard(app.carregarCorridas());
    assert.equal(indAntes.qtdConcluidas, 0);
    assert.equal(indAntes.qtdAceitas, 3);
    assert.equal(indAntes.qtdRecusadas, 1);
    assert.equal(indAntes.faturamentoRealizado, 0);
    assert.equal(indAntes.lucroRealizado, 0);
    assert.equal(indAntes.lucroEstimadoEmAndamento, 60);

    // Concluir r3 com dados reais diferentes da estimativa
    const resConcluir = app.concluirCorrida('r3', {
      valorRecebido: '35,00',
      taxaDescontada: '2,00',
      distanciaPercorrida: '12,0',
      tempoUtilizadoMin: '30',
      observacoes: 'Trânsito leve'
    });
    assert.equal(resConcluir.ok, true);
    assert.equal(resConcluir.corrida.status, 'concluida');
    // Custo real: 12 * (0.50 + 0.20 + 0.10) = 9.60; Receita líquida: 33.00 -> Lucro real: 23.40
    assert.ok(Math.abs(resConcluir.corrida.realizado.lucroLiquido - 23.4) < 1e-9);

    // Cancelar r4 com custo de cancelamento
    const resCancelar = app.cancelarCorrida('r4', {
      custoCancelamento: '3,50',
      motivo: 'Passageiro não apareceu'
    });
    assert.equal(resCancelar.ok, true);
    assert.equal(resCancelar.corrida.status, 'cancelada');

    const indDepois = app.calcularIndicadoresDashboard(app.carregarCorridas());
    assert.equal(indDepois.qtdConcluidas, 1);
    assert.equal(indDepois.qtdAceitas, 1);
    assert.equal(indDepois.qtdRecusadas, 1);
    assert.equal(indDepois.qtdCanceladas, 1);

    // Somente r3 entra no fechamento realizado
    assert.equal(indDepois.faturamentoRealizado, 35);
    assert.equal(indDepois.taxasRealizadas, 2);
    assert.equal(indDepois.receitaLiquidaRealizada, 33);
    assert.ok(Math.abs(indDepois.custosRealizados - 9.6) < 1e-9);
    assert.ok(Math.abs(indDepois.lucroRealizado - 23.4) < 1e-9);
    assert.equal(indDepois.distanciaRealizada, 12);
    assert.equal(indDepois.tempoRealizadoMin, 30);

    // Cancelamento não entra no faturamento realizado e mantém custo separado
    assert.equal(indDepois.custosCancelamento, 3.5);
    // Aceita r2 continua apenas no estimado
    assert.equal(indDepois.lucroEstimadoEmAndamento, 20);
  });

  it('8. Taxa de aceitação considera aceitas/concluídas/canceladas como aceitação e nunca trata cancelamento como recusa', () => {
    const app = criarAmbienteApp();
    const lista = [
      criarCorridaTeste(app, { id: '1', status: 'concluida', realizado: { valorRecebido: 20, taxaDescontada: 0, receitaLiquida: 20, custoTotal: 5, lucroLiquido: 15, distanciaPercorrida: 5, tempoUtilizadoMin: 15 } }),
      criarCorridaTeste(app, { id: '2', status: 'aceita' }),
      criarCorridaTeste(app, { id: '3', status: 'cancelada', cancelamento: { custoCancelamento: 0 } }),
      criarCorridaTeste(app, { id: '4', status: 'recusada' })
    ];

    const ind = app.calcularIndicadoresDashboard(lista);
    assert.equal(ind.decisoesAceitas, 3);
    assert.equal(ind.decisoesRecusadas, 1);
    assert.equal(ind.taxaAceitacao, 75);
  });

  it('9. Migração conservadora converte corrida v1 aceita para estado pendente de confirmação sem inventar conclusão', () => {
    const app = criarAmbienteApp();
    const legadoAceita = {
      id: 'ride_old_1',
      dataHoraISO: '2026-10-01T12:00:00.000Z',
      plataforma: 'Uber',
      valorBruto: 25.0,
      kmEmbarque: 1.5,
      kmViagem: 8.5,
      distanciaTotal: 10,
      tempoMin: 22,
      custoCombustivel: 5.12,
      custoManutencao: 2.5,
      rateioCustoFixo: 4.25,
      custoTotal: 11.87,
      lucroLiquido: 13.13,
      liquidoKm: 1.31,
      ganhoHora: 35.81,
      status: 'aceita'
    };

    const migrada = app.migrarRegistroCorridaLegado(legadoAceita);
    assert.equal(migrada.versaoSchema, 2);
    assert.equal(migrada.status, 'aceita');
    assert.equal(migrada.migradoDeLegado, true);
    assert.equal(migrada.pendenteConfirmacao, true);
    assert.equal(migrada.realizado, null);
    assert.deepEqual(migrada.legadoOriginal, legadoAceita);

    // Confirma que não entra no faturamento realizado até ser concluída
    const ind = app.calcularIndicadoresDashboard([migrada]);
    assert.equal(ind.faturamentoRealizado, 0);
    assert.equal(ind.lucroRealizado, 0);
    assert.equal(ind.qtdAceitas, 1);
  });

  it('10. Exportação CSV preserva todos os estados, dados estimados/realizados e neutraliza fórmulas', () => {
    const app = criarAmbienteApp();
    const lista = [
      criarCorridaTeste(app, {
        id: 'c_concl',
        status: 'concluida',
        realizado: {
          valorRecebido: 40,
          taxaDescontada: 5,
          receitaLiquida: 35,
          distanciaPercorrida: 10,
          tempoUtilizadoMin: 25,
          custoTotal: 8,
          lucroLiquido: 27,
          liquidoKm: 2.7,
          ganhoHora: 64.8,
          observacoes: '=SUM(A1:A2)'
        }
      }),
      criarCorridaTeste(app, {
        id: 'c_canc',
        status: 'cancelada',
        cancelamento: { custoCancelamento: 2.5, motivo: 'Cancelou antes' }
      }),
      criarCorridaTeste(app, { id: 'c_rec', status: 'recusada' })
    ];

    const csv = app.gerarConteudoCSV(lista);
    assert.ok(csv.startsWith('\uFEFF'));
    assert.ok(csv.includes('"concluida"'));
    assert.ok(csv.includes('"cancelada"'));
    assert.ok(csv.includes('"recusada"'));
    assert.ok(csv.includes('"40,00"'));
    assert.ok(csv.includes('"2,50"'));
    assert.ok(csv.includes('"\'=SUM(A1:A2)"'));
  });

  it('11. Concluir com valor recebido menor e distância/tempo diferentes preserva estimativa e reconcilia faturamento - taxas - custos = lucro', () => {
    const { MockStorage, criarAmbienteApp } = require('./helpers');
    const storage = new MockStorage();
    const app = criarAmbienteApp(storage);
    app.salvarUsuarioLogado({ id: 'u_reconcile', nome: 'Reconcile', email: 'r@r.com' });
    app.salvarConfigVeiculo({
      modelo: 'Onix',
      precoCombustivel: 5,
      consumoMedio: 10,
      metaKmDiaria: 100,
      reservaManutencaoKm: 0.2,
      reservaPneusKm: 0.1,
      metaLucroKm: 1.5,
      metaLucroHora: 30
    });
    app.salvarDespesasFixas([]);

    const corrida = criarCorridaTeste(app, { id: 'r_menor', status: 'aceita' });
    app.adicionarCorrida(corrida);

    // Estimativa previa lucro de R$ 20,00; na prática recebeu apenas R$ 15,00 com R$ 3,00 de taxa e rodou 20 km em 45 min
    // Custo real: 20 * 0.80 = 16.00; Receita líquida: 15 - 3 = 12.00 -> Lucro real: -4.00 (prejuízo)
    const res = app.concluirCorrida('r_menor', {
      valorRecebido: '15,00',
      taxaDescontada: '3,00',
      distanciaPercorrida: '20',
      tempoUtilizadoMin: '45'
    });
    assert.equal(res.ok, true);
    assert.equal(res.corrida.estimativa.lucroLiquido, 20); // Estimativa preservada intacta
    assert.equal(res.corrida.realizado.lucroLiquido, -4);

    // Simula recarregamento completo da aplicação com o mesmo storage
    const appRecarregado = criarAmbienteApp(storage);
    const ind = appRecarregado.calcularIndicadoresDashboard(appRecarregado.carregarCorridas());
    assert.equal(ind.qtdConcluidas, 1);
    assert.equal(ind.faturamentoRealizado, 15);
    assert.equal(ind.taxasRealizadas, 3);
    assert.equal(ind.custosRealizados, 16);
    assert.equal(ind.lucroRealizado, -4);
    assert.ok(
      Math.abs(
        ind.faturamentoRealizado - ind.taxasRealizadas - ind.custosRealizados - ind.lucroRealizado
      ) < 1e-9
    );
  });
});

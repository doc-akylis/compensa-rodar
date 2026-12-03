const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { criarAmbienteApp } = require('./helpers');

function criarConfigBase(overrides = {}) {
  return {
    versaoSchema: 2,
    modelo: 'Onix 1.0',
    precoCombustivel: 5.0,
    consumoMedio: 10.0, // R$ 0,50/km combustível
    metaKmDiaria: 100,
    reservaManutencaoKm: 0.2,
    reservaPneusKm: 0.1,
    metaLucroKm: 1.5,
    metaLucroHora: 30.0,
    ...overrides
  };
}

function opcoesFixoZero() {
  return {
    despesasFixas: [],
    configRateio: {
      modelo: 'diario',
      diasTrabalhadosMes: 25,
      kmMensalEstimado: 5000,
      horasMensaisEstimadas: 200
    },
    configPlataforma: {
      modoValor: 'liquido',
      taxaPercentual: 0,
      taxaFixa: 0
    }
  };
}

describe('Etapa 1 — Motor Financeiro (calculator.js)', () => {
  it('1. Corrida com lucro positivo atinge metas e retorna veredito compensa', () => {
    const app = criarAmbienteApp();
    const cfg = criarConfigBase();
    // Distância total: 10 km; Custo/km: 0.50 + 0.20 + 0.10 + 0.20 (20/100) = R$ 1,00/km
    // Custo total: R$ 10,00; Receita: R$ 30,00 -> Lucro: R$ 20,00 (R$ 2,00/km, R$ 40,00/h)
    const r = app.calcularViabilidadeCorrida(
      {
        plataforma: 'Uber',
        valorInformado: 30,
        kmEmbarque: 2,
        kmViagem: 8,
        tempoEmbarqueMin: 5,
        tempoViagemMin: 25
      },
      cfg,
      {
        despesasFixas: [{ id: 'd1', titulo: 'Seguro', valorMensal: 500, categoria: 'Seguro' }],
        configRateio: { modelo: 'diario', diasTrabalhadosMes: 25 },
        configPlataforma: { modoValor: 'liquido', taxaPercentual: 0, taxaFixa: 0 }
      }
    );

    assert.equal(r.valido, true);
    assert.equal(r.veredito, 'compensa');
    assert.equal(r.distanciaTotal, 10);
    assert.equal(r.tempoTotalMin, 30);
    assert.ok(Math.abs(r.custoCombustivel - 5) < 1e-9);
    assert.ok(Math.abs(r.custoManutencao - 2) < 1e-9);
    assert.ok(Math.abs(r.custoPneus - 1) < 1e-9);
    assert.ok(Math.abs(r.rateioCustoFixo - 2) < 1e-9);
    assert.ok(Math.abs(r.lucroLiquido - 20) < 1e-9);
    assert.ok(Math.abs(r.liquidoKm - 2.0) < 1e-9);
    assert.ok(Math.abs(r.ganhoHora - 40.0) < 1e-9);
  });

  it('2. Corrida com prejuízo retorna nao-compensa e explica prejuízo', () => {
    const app = criarAmbienteApp();
    const r = app.calcularViabilidadeCorrida(
      { valorInformado: 6, kmEmbarque: 2, kmViagem: 8, tempoViagemMin: 20 },
      criarConfigBase(),
      opcoesFixoZero()
    );
    // Custo operacional = 10 * 0.80 = 8.00 -> lucro -2.00
    assert.equal(r.valido, true);
    assert.equal(r.veredito, 'nao-compensa');
    assert.ok(r.lucroLiquido < 0);
    assert.ok(r.motivos.some((m) => m.includes('Prejuízo')));
  });

  it('3. Corrida abaixo da meta de R$/km (mas acima de R$/hora) retorna razoavel com explicação', () => {
    const app = criarAmbienteApp();
    // Dist: 20 km -> Custo: 16.00; Receita: 36.00 -> Lucro: 20.00 -> R$ 1,00/km (< 1.50), Tempo 20 min -> R$ 60,00/h (>= 30)
    const r = app.calcularViabilidadeCorrida(
      { valorInformado: 36, kmEmbarque: 0, kmViagem: 20, tempoViagemMin: 20 },
      criarConfigBase(),
      opcoesFixoZero()
    );
    assert.equal(r.valido, true);
    assert.equal(r.veredito, 'razoavel');
    assert.equal(r.atingiuMetaKm, false);
    assert.equal(r.atingiuMetaHora, true);
    assert.ok(r.motivos.some((m) => m.includes('abaixo da meta mínima') && m.includes('/km')));
  });

  it('4. Corrida abaixo da meta de R$/hora (mas acima de R$/km) retorna razoavel com explicação', () => {
    const app = criarAmbienteApp();
    // Dist: 5 km -> Custo: 4.00; Receita: 14.00 -> Lucro: 10.00 -> R$ 2,00/km (>= 1.50), Tempo 40 min -> R$ 15,00/h (< 30)
    const r = app.calcularViabilidadeCorrida(
      { valorInformado: 14, kmEmbarque: 0, kmViagem: 5, tempoViagemMin: 40 },
      criarConfigBase(),
      opcoesFixoZero()
    );
    assert.equal(r.valido, true);
    assert.equal(r.veredito, 'razoavel');
    assert.equal(r.atingiuMetaKm, true);
    assert.equal(r.atingiuMetaHora, false);
    assert.ok(r.motivos.some((m) => m.includes('abaixo da meta mínima') && m.includes('/h')));
  });

  it('5. Corrida com valor bruto e taxa percentual desconta comissão corretamente', () => {
    const app = criarAmbienteApp();
    const r = app.calcularViabilidadeCorrida(
      { plataforma: '99', valorInformado: 40, kmViagem: 10, tempoViagemMin: 30 },
      criarConfigBase(),
      {
        ...opcoesFixoZero(),
        configPlataforma: { modoValor: 'bruto', taxaPercentual: 25, taxaFixa: 0 }
      }
    );
    assert.equal(r.valido, true);
    assert.equal(r.valorInformado, 40);
    assert.equal(r.valorTaxa, 10);
    assert.equal(r.receitaConsiderada, 30);
    assert.ok(Math.abs(r.lucroLiquido - 22) < 1e-9);
  });

  it('6. Corrida com valor bruto e taxa fixa (+ percentual) desconta ambas sem dupla contagem', () => {
    const app = criarAmbienteApp();
    const r = app.calcularViabilidadeCorrida(
      { plataforma: 'InDrive', valorInformado: 50, kmViagem: 10, tempoViagemMin: 30 },
      criarConfigBase(),
      {
        ...opcoesFixoZero(),
        configPlataforma: { modoValor: 'bruto', taxaPercentual: 10, taxaFixa: 2.5 }
      }
    );
    assert.equal(r.valido, true);
    assert.ok(Math.abs(r.valorTaxa - 7.5) < 1e-9);
    assert.ok(Math.abs(r.receitaConsiderada - 42.5) < 1e-9);
    assert.ok(Math.abs(r.lucroLiquido - 34.5) < 1e-9);
  });

  it('7. Corrida com valor já líquido NÃO desconta comissão mesmo se houver percentual configurado', () => {
    const app = criarAmbienteApp();
    const r = app.calcularViabilidadeCorrida(
      { plataforma: 'Uber', valorInformado: 30, kmViagem: 10, tempoViagemMin: 30 },
      criarConfigBase(),
      {
        ...opcoesFixoZero(),
        configPlataforma: { modoValor: 'liquido', taxaPercentual: 25, taxaFixa: 2.0 }
      }
    );
    assert.equal(r.valido, true);
    assert.equal(r.valorTaxa, 0);
    assert.equal(r.receitaConsiderada, 30);
    assert.ok(Math.abs(r.lucroLiquido - 22) < 1e-9);
  });

  it('8. Corrida com distância adicional pós-desembarque inclui km adicional nos custos', () => {
    const app = criarAmbienteApp();
    const r = app.calcularViabilidadeCorrida(
      { valorInformado: 30, kmEmbarque: 1, kmViagem: 7, kmAdicional: 2, tempoViagemMin: 30 },
      criarConfigBase(),
      opcoesFixoZero()
    );
    assert.equal(r.valido, true);
    assert.equal(r.distanciaTotal, 10);
    assert.ok(Math.abs(r.custoTotal - 8.0) < 1e-9);
  });

  it('9. Corrida com tempo adicional e de embarque soma tempo total corretamente no ganho/hora', () => {
    const app = criarAmbienteApp();
    const r = app.calcularViabilidadeCorrida(
      {
        valorInformado: 28,
        kmViagem: 10,
        tempoEmbarqueMin: 10,
        tempoViagemMin: 35,
        tempoAdicionalMin: 15
      },
      criarConfigBase(),
      opcoesFixoZero()
    );
    assert.equal(r.valido, true);
    assert.equal(r.tempoTotalMin, 60);
    assert.ok(Math.abs(r.lucroLiquido - 20) < 1e-9);
    assert.ok(Math.abs(r.ganhoHora - 20) < 1e-9);
  });

  it('10. Distância zero impede cálculo válido e retorna status invalido', () => {
    const app = criarAmbienteApp();
    const r = app.calcularViabilidadeCorrida(
      { valorInformado: 25, kmEmbarque: 0, kmViagem: 0, tempoViagemMin: 20 },
      criarConfigBase(),
      opcoesFixoZero()
    );
    assert.equal(r.valido, false);
    assert.equal(r.veredito, 'invalido');
    assert.equal(r.prontoParaSalvar, false);
  });

  it('11. Tempo zero impede cálculo válido e retorna status invalido', () => {
    const app = criarAmbienteApp();
    const r = app.calcularViabilidadeCorrida(
      { valorInformado: 25, kmViagem: 10, tempoEmbarqueMin: 0, tempoViagemMin: 0 },
      criarConfigBase(),
      opcoesFixoZero()
    );
    assert.equal(r.valido, false);
    assert.equal(r.veredito, 'invalido');
    assert.equal(r.prontoParaSalvar, false);
  });

  it('12. Entrada negativa NÃO é zerada silenciosamente e invalida o cálculo', () => {
    const app = criarAmbienteApp();
    const r = app.calcularViabilidadeCorrida(
      { valorInformado: -20, kmEmbarque: -1, kmViagem: 10, tempoViagemMin: 20 },
      criarConfigBase(),
      opcoesFixoZero()
    );
    assert.equal(r.valido, false);
    assert.equal(r.veredito, 'invalido');
    assert.ok(r.erros.some((e) => e.includes('negativo')));
  });

  it('13. Entrada inválida (texto/formato quebrado) falha com erro claro e aceita decimal PT-BR', () => {
    const app = criarAmbienteApp();
    const invalido = app.calcularViabilidadeCorrida(
      { valorInformado: 'abc', kmViagem: '10,5', tempoViagemMin: '20' },
      criarConfigBase(),
      opcoesFixoZero()
    );
    assert.equal(invalido.valido, false);
    assert.equal(invalido.veredito, 'invalido');

    const ptbr = app.calcularViabilidadeCorrida(
      { valorInformado: '24,50', kmEmbarque: '1,5', kmViagem: '8,5', tempoViagemMin: '30' },
      criarConfigBase(),
      opcoesFixoZero()
    );
    assert.equal(ptbr.valido, true);
    assert.equal(ptbr.valorInformado, 24.5);
    assert.equal(ptbr.distanciaTotal, 10);
  });

  it('14. Consumo médio inválido (0 ou negativo) invalida cálculo do veículo', () => {
    const app = criarAmbienteApp();
    const r = app.calcularViabilidadeCorrida(
      { valorInformado: 30, kmViagem: 10, tempoViagemMin: 20 },
      criarConfigBase({ consumoMedio: 0 }),
      opcoesFixoZero()
    );
    assert.equal(r.valido, false);
    assert.equal(r.veredito, 'invalido');
    assert.ok(r.erros.some((e) => e.includes('Consumo médio')));
  });

  it('15. Custo fixo zero é permitido quando não há despesas mensais', () => {
    const app = criarAmbienteApp();
    const r = app.calcularViabilidadeCorrida(
      { valorInformado: 30, kmViagem: 10, tempoViagemMin: 30 },
      criarConfigBase(),
      opcoesFixoZero()
    );
    assert.equal(r.valido, true);
    assert.equal(r.rateioCustoFixo, 0);
  });

  it('16. Suporta modelos exclusivos de rateio por km e por hora sem somar modalidades', () => {
    const app = criarAmbienteApp();
    const despesas = [{ id: 'd1', titulo: 'Aluguel', valorMensal: 2000, categoria: 'Veículo' }];

    const porKm = app.calcularViabilidadeCorrida(
      { valorInformado: 40, kmViagem: 10, tempoViagemMin: 30 },
      criarConfigBase(),
      {
        despesasFixas: despesas,
        configRateio: { modelo: 'por_km', kmMensalEstimado: 4000 }, // R$ 0,50/km
        configPlataforma: { modoValor: 'liquido', taxaPercentual: 0, taxaFixa: 0 }
      }
    );
    assert.equal(porKm.valido, true);
    assert.equal(porKm.modeloRateio, 'por_km');
    assert.ok(Math.abs(porKm.rateioCustoFixo - 5.0) < 1e-9);

    const porHora = app.calcularViabilidadeCorrida(
      { valorInformado: 40, kmViagem: 10, tempoViagemMin: 30 },
      criarConfigBase(),
      {
        despesasFixas: despesas,
        configRateio: { modelo: 'por_hora', horasMensaisEstimadas: 200 }, // R$ 10,00/h -> 30min = R$ 5,00
        configPlataforma: { modoValor: 'liquido', taxaPercentual: 0, taxaFixa: 0 }
      }
    );
    assert.equal(porHora.valido, true);
    assert.equal(porHora.modeloRateio, 'por_hora');
    assert.ok(Math.abs(porHora.rateioCustoFixo - 5.0) < 1e-9);
  });

  it('17. Mantém configurações de taxas independentes por plataforma', () => {
    const app = criarAmbienteApp();
    app.salvarUsuarioLogado({ id: 'u_plat', nome: 'Teste', email: 't@t.com' });
    app.salvarConfigPlataformas({
      Uber: { modoValor: 'bruto', taxaPercentual: 25, taxaFixa: 0 },
      99: { modoValor: 'liquido', taxaPercentual: 0, taxaFixa: 0 },
      InDrive: { modoValor: 'bruto', taxaPercentual: 10, taxaFixa: 1.0 },
      Particular: { modoValor: 'liquido', taxaPercentual: 0, taxaFixa: 0 }
    });

    const cfg = criarConfigBase();
    const resUber = app.calcularViabilidadeCorrida(
      { plataforma: 'Uber', valorInformado: 40, kmViagem: 10, tempoViagemMin: 30 },
      cfg
    );
    const res99 = app.calcularViabilidadeCorrida(
      { plataforma: '99', valorInformado: 40, kmViagem: 10, tempoViagemMin: 30 },
      cfg
    );

    assert.equal(resUber.valorTaxa, 10);
    assert.equal(resUber.receitaConsiderada, 30);
    assert.equal(res99.valorTaxa, 0);
    assert.equal(res99.receitaConsiderada, 40);
  });

  it('18. Diferencia ausência de informação (incompleto -> aguardando) de zero explícito em campo obrigatório (invalido)', () => {
    const app = criarAmbienteApp();
    const cfg = criarConfigBase();

    // Apenas valor preenchido, distância e tempo vazios -> aguardando/incompleto sem erros
    const incompleto = app.calcularViabilidadeCorrida(
      { valorInformado: '30,00', kmEmbarque: '', kmViagem: '', tempoViagemMin: '' },
      cfg,
      opcoesFixoZero()
    );
    assert.equal(incompleto.valido, false);
    assert.equal(incompleto.veredito, 'aguardando');
    assert.equal(incompleto.estadoEntrada, 'incompleto');
    assert.equal(incompleto.erros.length, 0);

    // Opcionais preenchidos explicitamente com zero (0) NÃO bloqueiam corrida válida
    const opcionaisZero = app.calcularViabilidadeCorrida(
      {
        valorInformado: '30,00',
        kmEmbarque: '0',
        kmViagem: '10',
        kmAdicional: '0',
        tempoEmbarqueMin: '0',
        tempoViagemMin: '30',
        tempoAdicionalMin: '0'
      },
      cfg,
      opcoesFixoZero()
    );
    assert.equal(opcionaisZero.valido, true);
    assert.equal(opcionaisZero.veredito, 'compensa');

    // Zero explícito em valor ou distância total ou tempo total -> invalido
    const valorZero = app.calcularViabilidadeCorrida(
      { valorInformado: '0', kmViagem: '10', tempoViagemMin: '20' },
      cfg,
      opcoesFixoZero()
    );
    assert.equal(valorZero.veredito, 'invalido');

    const distZero = app.calcularViabilidadeCorrida(
      { valorInformado: '30', kmEmbarque: '0', kmViagem: '0', kmAdicional: '0', tempoViagemMin: '20' },
      cfg,
      opcoesFixoZero()
    );
    assert.equal(distZero.veredito, 'invalido');
  });

  it('19. Aceita valores altos realistas e rejeita valores astronomicamente inseguros (> 1e12)', () => {
    const app = criarAmbienteApp();
    const cfg = criarConfigBase();

    const alto = app.calcularViabilidadeCorrida(
      { valorInformado: '999.999,99', kmViagem: '1000', tempoViagemMin: '600' },
      cfg,
      opcoesFixoZero()
    );
    assert.equal(alto.valido, true);
    assert.equal(alto.valorInformado, 999999.99);

    const absurdo = app.calcularViabilidadeCorrida(
      { valorInformado: '10000000000000', kmViagem: '10', tempoViagemMin: '20' },
      cfg,
      opcoesFixoZero()
    );
    assert.equal(absurdo.valido, false);
    assert.equal(absurdo.veredito, 'invalido');
  });

  it('20. Prova aritmética independente dos 3 modelos de rateio e erro por parâmetro ausente', () => {
    const app = criarAmbienteApp();
    const cfg = criarConfigBase({
      precoCombustivel: 6.0,
      consumoMedio: 12.0, // R$ 0,50/km
      metaKmDiaria: 150,
      reservaManutencaoKm: 0.25,
      reservaPneusKm: 0.05
    });
    const despesas = [{ id: 'd1', titulo: 'Aluguel', valorMensal: 3000, categoria: 'Veículo' }];

    // Modelo diário: 3000 / 20 dias = 150/dia; 150 / 150 km/dia = R$ 1,00/km fixo
    // Corrida 10 km, 30 min, líquido R$ 40:
    // Combustível = 5.00; Manut = 2.50; Pneus = 0.50; Fixo = 10.00 -> Total = 18.00 -> Lucro = 22.00
    const rDiario = app.calcularViabilidadeCorrida(
      { valorInformado: 40, kmViagem: 10, tempoViagemMin: 30 },
      cfg,
      { despesasFixas: despesas, configRateio: { modelo: 'diario', diasTrabalhadosMes: 20 } }
    );
    assert.equal(rDiario.valido, true);
    assert.ok(Math.abs(rDiario.rateioCustoFixo - 10.0) < 1e-9);
    assert.ok(Math.abs(rDiario.custoTotal - 18.0) < 1e-9);
    assert.ok(Math.abs(rDiario.lucroLiquido - 22.0) < 1e-9);

    // Modelo por_km: 3000 / 6000 km = R$ 0,50/km fixo -> em 10 km = R$ 5,00 (NÃO soma diário!)
    const rKm = app.calcularViabilidadeCorrida(
      { valorInformado: 40, kmViagem: 10, tempoViagemMin: 30 },
      cfg,
      { despesasFixas: despesas, configRateio: { modelo: 'por_km', diasTrabalhadosMes: 20, kmMensalEstimado: 6000 } }
    );
    assert.equal(rKm.valido, true);
    assert.ok(Math.abs(rKm.rateioCustoFixo - 5.0) < 1e-9);
    assert.ok(Math.abs(rKm.custoTotal - 13.0) < 1e-9);
    assert.ok(Math.abs(rKm.lucroLiquido - 27.0) < 1e-9);

    // Modelo por_hora: 3000 / 150 h = R$ 20,00/h -> em 30 min = R$ 10,00 (NÃO soma por_km nem diário!)
    const rHora = app.calcularViabilidadeCorrida(
      { valorInformado: 40, kmViagem: 10, tempoViagemMin: 30 },
      cfg,
      { despesasFixas: despesas, configRateio: { modelo: 'por_hora', kmMensalEstimado: 6000, horasMensaisEstimadas: 150 } }
    );
    assert.equal(rHora.valido, true);
    assert.ok(Math.abs(rHora.rateioCustoFixo - 10.0) < 1e-9);
    assert.ok(Math.abs(rHora.custoTotal - 18.0) < 1e-9);
    assert.ok(Math.abs(rHora.lucroLiquido - 22.0) < 1e-9);

    // Falta de parâmetro no modelo por_km deve acusar erro claro
    const rErro = app.calcularRateioCustosFixos(despesas, { modelo: 'por_km', kmMensalEstimado: 0 }, cfg);
    assert.equal(rErro.valido, false);
    assert.equal(rErro.campoFaltante, 'kmMensalEstimado');
  });
});

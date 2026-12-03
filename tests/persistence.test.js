const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { MockStorage, criarAmbienteApp } = require('./helpers');

describe('Etapas 3 e 4 — Persistência, Migração, Backup e Segurança', () => {
  it('1-2. Salva e recupera configurações e histórico completos com retorno explícito { ok: true }', () => {
    const app = criarAmbienteApp();
    app.salvarUsuarioLogado({ id: 'u1', nome: 'Ana', email: 'ana@teste.com' });

    const resCfg = app.salvarConfigVeiculo({
      modelo: 'Fiat Argo 1.0',
      precoCombustivel: 6.1,
      consumoMedio: 12.2,
      metaKmDiaria: 180,
      reservaManutencaoKm: 0.2,
      reservaPneusKm: 0.08,
      metaLucroKm: 1.6,
      metaLucroHora: 38
    });
    assert.equal(resCfg.ok, true);

    const cfgLida = app.carregarConfigVeiculo();
    assert.equal(cfgLida.modelo, 'Fiat Argo 1.0');
    assert.equal(cfgLida.reservaPneusKm, 0.08);

    const resRide = app.adicionarCorrida({
      versaoSchema: 2,
      id: 'ride_1',
      dataHoraISO: '2026-12-03T10:00:00.000Z',
      plataforma: '99',
      status: 'recusada',
      estimativa: { valorInformado: 15, receitaConsiderada: 15, distanciaTotal: 10, tempoTotalMin: 20, custoTotal: 8, lucroLiquido: 7 }
    });
    assert.equal(resRide.ok, true);
    assert.equal(app.carregarCorridas().length, 1);
    assert.equal(app.carregarCorridas()[0].id, 'ride_1');
  });

  it('3. Troca usuário sem misturar configurações, despesas ou corridas', () => {
    const storage = new MockStorage();
    const app = criarAmbienteApp(storage);

    const u1 = app.AuthProviderLocal.criarPerfil({ nome: 'Motorista A', email: 'a@teste.com' }).usuario;
    app.salvarConfigVeiculo({ ...app.CONFIG_VEICULO_PADRAO, modelo: 'Carro A' });
    app.adicionarDespesaFixa({ id: 'da', titulo: 'Despesa A', valorMensal: 999, categoria: 'Outros' });

    app.AuthProviderLocal.criarPerfil({ nome: 'Motorista B', email: 'b@teste.com' });
    assert.equal(app.carregarConfigVeiculo().modelo, app.CONFIG_VEICULO_PADRAO.modelo);
    assert.equal(app.carregarDespesasFixas().some((d) => d.id === 'da'), false);

    app.AuthProviderLocal.entrarPerfilPorId(u1.id);
    assert.equal(app.carregarConfigVeiculo().modelo, 'Carro A');
    assert.equal(app.carregarDespesasFixas().some((d) => d.id === 'da'), true);
  });

  it('4. Recupera com segurança JSON corrompido preservando cópia bruta e notificando erro', () => {
    const storage = new MockStorage();
    const app = criarAmbienteApp(storage);
    app.salvarUsuarioLogado({ id: 'u_corrupt', nome: 'Teste', email: 'c@teste.com' });

    const chave = app.obterChavePorUsuario(app.CHAVE_HISTORICO_CORRIDAS);
    storage.setRaw(chave, '{json_quebrado!!!');

    let eventoRecebido = null;
    app.registrarObservadorPersistencia((ev) => {
      eventoRecebido = ev;
    });

    const corridas = app.carregarCorridas();
    assert.deepEqual(corridas, []);
    assert.ok(eventoRecebido && eventoRecebido.codigo === 'CORRUPTED_JSON');
    assert.ok(storage.keys().some((k) => k.startsWith(`${chave}__corrompido_`)));
  });

  it('5. Trata falha de armazenamento (QuotaExceeded) retornando { ok: false } sem mentir sucesso', () => {
    const storage = new MockStorage();
    const app = criarAmbienteApp(storage);
    app.salvarUsuarioLogado({ id: 'u_quota', nome: 'Quota', email: 'q@teste.com' });

    storage.setQuotaExceeded(true);
    const res = app.salvarConfigVeiculo({ ...app.CONFIG_VEICULO_PADRAO, modelo: 'Não Salvou' });
    assert.equal(res.ok, false);
    assert.equal(res.codigo, 'QUOTA_EXCEEDED');
    assert.ok(res.erro && res.erro.length > 0);
  });

  it('6-7. Exporta backup JSON completo (sem senha) e restaura com validação e rollback em falha', () => {
    const storage = new MockStorage();
    const app = criarAmbienteApp(storage);
    const { usuario } = app.AuthProviderLocal.criarPerfil({ nome: 'Backup User', email: 'bk@teste.com' });

    app.salvarConfigVeiculo({ ...app.CONFIG_VEICULO_PADRAO, modelo: 'Corolla 2.0' });
    app.salvarConfigPlataformas({
      ...app.CONFIG_PLATAFORMAS_PADRAO,
      Uber: { modoValor: 'bruto', taxaPercentual: 20, taxaFixa: 1 }
    });
    app.salvarConfigRateio({ modelo: 'por_km', diasTrabalhadosMes: 22, kmMensalEstimado: 4000, horasMensaisEstimadas: 180 });
    app.salvarDespesasFixas([{ id: 'd1', titulo: 'Seguro', valorMensal: 400, categoria: 'Seguro' }]);

    const backup = app.gerarBackupUsuario(usuario);
    assert.equal(backup.versaoBackup, 2);
    assert.equal(backup.perfil.senha, undefined);
    assert.ok(backup.integridade.checksum);

    // Checksum adulterado deve falhar
    const adulterado = JSON.parse(JSON.stringify(backup));
    adulterado.dados.configVeiculo.modelo = 'Adulterado';
    const valAdulterado = app.validarBackup(adulterado);
    assert.equal(valAdulterado.valido, false);

    // Simula falha de gravação durante restauração -> rollback deve preservar estado atual
    app.salvarConfigVeiculo({ ...app.CONFIG_VEICULO_PADRAO, modelo: 'Estado Anterior' });
    storage.setQuotaExceeded(true);
    const resFalha = app.restaurarBackup(backup);
    assert.equal(resFalha.ok, false);
    assert.equal(resFalha.restaurado, false);
    storage.setQuotaExceeded(false);
    assert.equal(app.carregarConfigVeiculo().modelo, 'Estado Anterior');

    // Restauração normal restaura Corolla 2.0
    const resOk = app.restaurarBackup(JSON.stringify(backup));
    assert.equal(resOk.ok, true);
    assert.equal(resOk.restaurado, true);
    assert.equal(app.carregarConfigVeiculo().modelo, 'Corolla 2.0');
    assert.equal(app.carregarConfigRateio().modelo, 'por_km');
    assert.equal(app.carregarConfigPlataformas().Uber.taxaPercentual, 20);
  });

  it('8. Migra schema v1 (global e backup v1) para v2 e remove senhas em texto puro da autenticação local', () => {
    const storage = new MockStorage();
    const app = criarAmbienteApp(storage);

    // Simula usuário legado v1 com senha em texto puro e chaves globais antigas
    storage.setRaw(
      app.CHAVE_USUARIOS,
      JSON.stringify([{ id: 'u_legado', nome: 'Legado', email: 'leg@teste.com', senha: '123456' }])
    );
    storage.setRaw(
      app.CHAVE_SESSAO_ATUAL,
      JSON.stringify({ id: 'u_legado', nome: 'Legado', email: 'leg@teste.com', senha: '123456' })
    );
    storage.setRaw(
      app.CHAVE_CONFIG_VEICULO,
      JSON.stringify({ modelo: 'Gol G6', precoCombustivel: 5.5, consumoMedio: 11, custoFixoDiario: 60, metaKmDiaria: 150, reservaManutencaoKm: 0.25, metaLucroKm: 1.4, metaLucroHora: 30 })
    );
    storage.setRaw(
      app.CHAVE_HISTORICO_CORRIDAS,
      JSON.stringify([{ id: 'ride_v1', dataHoraISO: '2026-11-01T10:00:00.000Z', plataforma: 'Uber', valorBruto: 20, kmEmbarque: 1, kmViagem: 5, distanciaTotal: 6, tempoMin: 15, custoTotal: 6, lucroLiquido: 14, status: 'aceita' }])
    );

    const removidas = app.migrarPerfisLegados();
    assert.equal(removidas, 2);
    const usuariosLimpos = JSON.parse(storage.getItem(app.CHAVE_USUARIOS));
    assert.equal('senha' in usuariosLimpos[0], false);

    const migRes = app.executarMigracoesUsuario('u_legado');
    assert.equal(migRes.ok, true);
    assert.equal(migRes.migrado, true);

    const cfgMigrada = app.carregarConfigVeiculo();
    assert.equal(cfgMigrada.modelo, 'Gol G6');
    assert.equal(cfgMigrada.reservaPneusKm, 0); // Sem dupla contagem na migração v1

    const corridasMigradas = app.carregarCorridas();
    assert.equal(corridasMigradas.length, 1);
    assert.equal(corridasMigradas[0].status, 'aceita');
    assert.equal(corridasMigradas[0].pendenteConfirmacao, true);

    // Importar backup em formato v1 também é aceito e migrado
    const valV1 = app.validarBackup({
      versaoBackup: 1,
      config_veiculo: { modelo: 'Uno Mille', precoCombustivel: 5.9, consumoMedio: 13 },
      historico: [{ id: 'old_bkp', valorBruto: 18, distanciaTotal: 6, tempoMin: 15, status: 'aceita' }]
    });
    assert.equal(valV1.valido, true);
    assert.equal(valV1.resumo.modeloVeiculo, 'Uno Mille');
    assert.equal(valV1.backupNormalizado.dados.corridas[0].migradoDeLegado, true);
  });

  it('9. Fonte única de custos fixos atualiza cálculo do simulador automaticamente ao alterar despesas ou rateio', () => {
    const app = criarAmbienteApp();
    app.AuthProviderLocal.criarPerfil({ nome: 'Sync', email: 'sync@teste.com' });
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
    app.salvarDespesasFixas([{ id: 'd1', titulo: 'Aluguel', valorMensal: 2500, categoria: 'Veículo' }]);
    app.salvarConfigRateio({ modelo: 'diario', diasTrabalhadosMes: 25, kmMensalEstimado: 5000, horasMensaisEstimadas: 200 });

    const antes = app.calcularCustosPorKm(app.carregarConfigVeiculo());
    // 2500 / 25 = 100/dia -> 100 / 100 km = R$ 1,00/km fixo
    assert.ok(Math.abs(antes.fixoKm - 1.0) < 1e-9);

    app.adicionarDespesaFixa({ id: 'd2', titulo: 'Internet', valorMensal: 500, categoria: 'Operacional' });
    const depois = app.calcularCustosPorKm(app.carregarConfigVeiculo());
    // 3000 / 25 = 120/dia -> R$ 1,20/km fixo automaticamente!
    assert.ok(Math.abs(depois.fixoKm - 1.2) < 1e-9);
  });

  it('10. Migração é estritamente idempotente em reexecuções e usuário legado acessa perfil por e-mail sem senha', () => {
    const storage = new MockStorage();
    const app = criarAmbienteApp(storage);

    storage.setRaw(
      app.CHAVE_USUARIOS,
      JSON.stringify([{ id: 'u_idemp', nome: 'Carlos', email: 'carlos@teste.com', senha: 'segredo_antigo' }])
    );
    storage.setRaw(
      app.CHAVE_HISTORICO_CORRIDAS,
      JSON.stringify([{ id: 'r_old', valorBruto: 30, distanciaTotal: 10, tempoMin: 20, status: 'aceita' }])
    );

    app.migrarPerfisLegados();
    const loginRes = app.AuthProviderLocal.entrarPerfilPorEmail('carlos@teste.com');
    assert.equal(loginRes.ok, true);
    assert.equal('senha' in loginRes.usuario, false);

    const m1 = app.executarMigracoesUsuario('u_idemp');
    assert.equal(m1.ok, true);
    assert.equal(m1.migrado, true);

    // 2ª e 3ª execuções não devem re-migrar nem duplicar dados
    const m2 = app.executarMigracoesUsuario('u_idemp');
    const m3 = app.executarMigracoesUsuario('u_idemp');
    assert.equal(m2.ok, true);
    assert.equal(m2.migrado, false);
    assert.equal(m3.migrado, false);
    assert.equal(app.carregarCorridas().length, 1);

    // Simula reabertura do app
    const app2 = criarAmbienteApp(storage);
    assert.equal(app2.obterUsuarioLogado().id, 'u_idemp');
    assert.equal(app2.carregarCorridas().length, 1);
  });

  it('11. Valida backup vazio, tipos inválidos, outro perfil e rollback atômico após falha parcial no meio da restauração', () => {
    const storage = new MockStorage();
    const app = criarAmbienteApp(storage);

    const { usuario: u1 } = app.AuthProviderLocal.criarPerfil({ nome: 'Perfil Um', email: 'um@teste.com' });
    app.salvarConfigVeiculo({ ...app.CONFIG_VEICULO_PADRAO, modelo: 'Carro Original' });
    app.salvarDespesasFixas([{ id: 'orig_1', titulo: 'Despesa Original', valorMensal: 500, categoria: 'Outros' }]);
    const backupU1 = app.gerarBackupUsuario(u1);

    // Backup vazio ou seção com tipo errado deve falhar
    assert.equal(app.validarBackup({}).valido, false);
    assert.equal(app.validarBackup('{malformado').valido, false);
    assert.equal(
      app.validarBackup({ versaoBackup: 2, dados: { configVeiculo: { modelo: 'X' }, corridas: 'nao-e-array' } }).valido,
      false
    );

    // Backup de outro perfil gera aviso explícito
    app.AuthProviderLocal.criarPerfil({ nome: 'Perfil Dois', email: 'dois@teste.com' });
    app.salvarConfigVeiculo({ ...app.CONFIG_VEICULO_PADRAO, modelo: 'Carro Perfil Dois' });
    app.salvarDespesasFixas([{ id: 'dois_1', titulo: 'Despesa Dois', valorMensal: 1200, categoria: 'Seguro' }]);

    const valOutroPerfil = app.validarBackup(backupU1);
    assert.equal(valOutroPerfil.valido, true);
    assert.ok(valOutroPerfil.avisos.some((a) => a.includes('um@teste.com')));

    // Falha após 2 gravações bem-sucedidas (configVeiculo e configPlataformas já foram sobrescritos antes de falhar na 3ª!)
    storage.failWriteAfter(2);
    const resFalhaParcial = app.restaurarBackup(backupU1);
    storage.failWriteAfter(null);

    assert.equal(resFalhaParcial.ok, false);
    assert.equal(resFalhaParcial.restaurado, false);
    // Rollback DEVE ter revertido inclusive as 2 primeiras chaves já gravadas!
    assert.equal(app.carregarConfigVeiculo().modelo, 'Carro Perfil Dois');
    assert.equal(app.carregarDespesasFixas()[0].id, 'dois_1');
  });
});

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { criarServidorBackend } = require('../backend/server');
const { criarAmbienteApp } = require('./helpers');

function iniciarServidorTeste() {
  return new Promise((resolve) => {
    const { server, store } = criarServidorBackend({
      segredo: 'segredo-teste-automatizado-32bytes-minimo',
      origemCors: 'http://127.0.0.1'
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        store,
        baseUrl: `http://127.0.0.1:${addr.port}`
      });
    });
  });
}

describe('Backend Opcional e SyncClient — Autenticação, Isolamento, Idempotência e Conflitos', () => {
  it('1. Health, registro com hash scrypt (sem senha em texto puro), login, revogação no logout e 401', async () => {
    const { server, store, baseUrl } = await iniciarServidorTeste();
    try {
      const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
      assert.equal(health.ok, true);

      // Registro
      const regResp = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: 'Ana Motorista', email: 'ana@teste.com', senha: 'SenhaForte123!' })
      });
      assert.equal(regResp.status, 201);
      const reg = await regResp.json();
      assert.equal(reg.ok, true);
      assert.ok(reg.token);

      // Garante que nenhuma senha em texto puro foi armazenada no store
      const dumpStore = JSON.stringify(store.state);
      assert.equal(dumpStore.includes('SenhaForte123!'), false);
      assert.ok(dumpStore.includes('senhaHash'));

      // Senha errada retorna 401
      const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'ana@teste.com', senha: 'Errada123!' })
      });
      assert.equal(badLogin.status, 401);

      // Acesso sem token retorna 401
      const noToken = await fetch(`${baseUrl}/api/backup`);
      assert.equal(noToken.status, 401);

      // Token adulterado retorna 401
      const fakeToken = await fetch(`${baseUrl}/api/backup`, {
        headers: { Authorization: `Bearer ${reg.token}x` }
      });
      assert.equal(fakeToken.status, 401);

      // Logout revoga token imediatamente
      const logoutResp = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${reg.token}` }
      });
      assert.equal(logoutResp.status, 200);

      const posLogout = await fetch(`${baseUrl}/api/backup`, {
        headers: { Authorization: `Bearer ${reg.token}` }
      });
      assert.equal(posLogout.status, 401);
    } finally {
      server.close();
    }
  });

  it('2. Isolamento estrito entre usuários, sincronização idempotente e detecção de conflitos via SyncClient', async () => {
    const { server, baseUrl } = await iniciarServidorTeste();
    try {
      // Validação de URL segura no SyncClient
      const app = criarAmbienteApp();
      assert.equal(app.validarUrlBackendSegura('http://servidor-externo.com').ok, false);
      assert.equal(app.validarUrlBackendSegura('https://api.exemplo.com/').ok, true);
      assert.equal(app.validarUrlBackendSegura(baseUrl).ok, true);

      // Cria 2 usuários distintos
      const uA = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: 'Usuario A', email: 'a@teste.com', senha: 'PasswordA123' })
      }).then((r) => r.json());

      const uB = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: 'Usuario B', email: 'b@teste.com', senha: 'PasswordB123' })
      }).then((r) => r.json());

      // Popula dados locais do app e sincroniza como Usuário A via SyncClient real
      app.AuthProviderLocal.criarPerfil({ nome: 'Usuario A', email: 'a@teste.com' });
      app.registrarAbastecimentoCasoUso({
        data: '2026-04-10',
        posto: 'Posto Alpha',
        combustivel: 'Gasolina',
        litros: 25,
        precoPorLitro: 6.0,
        hodometroKm: 10000,
        tanqueCheio: true
      });

      const sync1 = await app.sincronizarComBackend({
        endpointUrl: baseUrl,
        tokenSessao: uA.token,
        mutationId: 'mut_sync_001',
        fetchImpl: fetch
      });
      assert.equal(sync1.ok, true);
      assert.equal(sync1.idempotente, false);

      // Repete mesma mutationId -> deve responder idempotente=true sem duplicar
      const sync2 = await app.sincronizarComBackend({
        endpointUrl: baseUrl,
        tokenSessao: uA.token,
        mutationId: 'mut_sync_001',
        fetchImpl: fetch
      });
      assert.equal(sync2.ok, true);
      assert.equal(sync2.idempotente, true);
      assert.equal(app.carregarAbastecimentos().length, 1);

      // Usuário B consulta /api/backup e NÃO pode ver nada do Usuário A
      const bkpB = await fetch(`${baseUrl}/api/backup`, {
        headers: { Authorization: `Bearer ${uB.token}` }
      }).then((r) => r.json());
      assert.equal(bkpB.ok, true);
      assert.deepEqual(bkpB.backup.dados, {});

      // Conflito no mesmo timestamp entre dois dispositivos é explicitamente detectado
      const conflitoTest = app.mesclarColecaoSemDuplicidade(
        [{ id: 'item_1', valor: 100, atualizadoEmISO: '2026-04-10T10:00:00.000Z' }],
        [{ id: 'item_1', valor: 120, atualizadoEmISO: '2026-04-10T10:00:00.000Z' }]
      );
      assert.equal(conflitoTest.lista.length, 1);
      assert.equal(conflitoTest.conflitos.length, 1);
      assert.equal(conflitoTest.conflitos[0].id, 'item_1');
    } finally {
      server.close();
    }
  });
});

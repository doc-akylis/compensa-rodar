const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT_DIR, criarAmbienteApp, MockStorage } = require('./helpers');

/**
 * Simulador comportamental estrito de PostgreSQL + RLS + Supabase Auth para testar
 * políticas de isolamento (2 usuários + anon), idempotência, conflitos e migração
 * sem exigir credenciais ou projeto remoto.
 * (Nota: validação em banco PostgreSQL real requer projeto Supabase ou Docker ativo.)
 */
function criarSimuladorSupabaseComRLS() {
  const tabelas = {
    profiles: new Map(),
    user_settings: new Map(),
    vehicles: new Map(),
    fixed_expenses: new Map(),
    rides: new Map(),
    offers: new Map(),
    fuel_entries: new Map(),
    maintenance_entries: new Map(),
    cashflow_entries: new Map(),
    financial_goals: new Map(),
    work_sessions: new Map(),
    location_entries: new Map(),
    audit_logs: new Map(),
    sync_mutations: new Map()
  };

  const usuariosAuth = new Map();
  const appendOnly = new Set(['audit_logs', 'sync_mutations']);
  let falharTabela = null;

  function pkRow(tabela, row) {
    if (tabela === 'profiles' || tabela === 'user_settings') return `${row.user_id}`;
    if (tabela === 'financial_goals') return `${row.user_id}::${row.horizon}`;
    if (tabela === 'sync_mutations') return `${row.user_id}::${row.mutation_id}`;
    return `${row.user_id}::${row.id}`;
  }

  function criarClienteParaSessao(getSessionFn) {
    let sessaoAtual = getSessionFn ? getSessionFn() : null;
    const listeners = [];

    function exigirUidRLS() {
      const s = getSessionFn ? getSessionFn() : sessaoAtual;
      if (!s || !s.user || !s.user.id) {
        return { ok: false, error: { code: '42501', message: 'permission denied for role anon (RLS)' } };
      }
      if (s.expires_at && Date.now() >= s.expires_at * 1000) {
        return { ok: false, error: { code: 'PGRST301', message: 'JWT expired' } };
      }
      return { ok: true, uid: s.user.id };
    }

    function from(tabela) {
      if (!tabelas[tabela]) throw new Error(`Tabela desconhecida: ${tabela}`);
      const store = tabelas[tabela];
      const filtros = [];
      let wantCount = false;

      const builder = {
        select(_cols, opts = {}) {
          if (opts && opts.count === 'exact') wantCount = true;
          return builder;
        },
        eq(col, val) {
          filtros.push([col, val]);
          return builder;
        },
        async maybeSingle() {
          const r = await builder._execSelect();
          if (r.error) return { data: null, error: r.error };
          return { data: r.data[0] || null, error: null };
        },
        async _execSelect() {
          const auth = exigirUidRLS();
          if (!auth.ok) return { data: null, count: null, error: auth.error };
          if (falharTabela === tabela) {
            return { data: null, count: null, error: { code: '08006', message: `Falha simulada em ${tabela}` } };
          }
          // RLS FOR SELECT: user_id = auth.uid()
          let rows = Array.from(store.values()).filter((r) => r.user_id === auth.uid);
          for (const [col, val] of filtros) {
            rows = rows.filter((r) => r[col] === val);
          }
          return {
            data: rows.map((r) => ({ ...r })),
            count: wantCount ? rows.length : undefined,
            error: null
          };
        },
        then(resolve, reject) {
          return builder._execSelect().then(resolve, reject);
        },
        async insert(payload) {
          const auth = exigirUidRLS();
          if (!auth.ok) return { data: null, error: auth.error };
          if (falharTabela === tabela) {
            return { data: null, error: { code: '08006', message: `Falha simulada em ${tabela}` } };
          }
          const itens = Array.isArray(payload) ? payload : [payload];
          for (const item of itens) {
            // Trigger enforce_owner_user_id + RLS WITH CHECK (user_id = auth.uid())
            if (item.user_id && item.user_id !== auth.uid) {
              return {
                data: null,
                error: { code: '42501', message: 'Violação de propriedade RLS: user_id divergente de auth.uid()' }
              };
            }
            const linha = { ...item, user_id: auth.uid, revision: item.revision || 1 };
            const k = pkRow(tabela, linha);
            if (store.has(k)) {
              return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
            }
            store.set(k, linha);
          }
          return { data: itens, error: null };
        },
        async upsert(payload) {
          const auth = exigirUidRLS();
          if (!auth.ok) return { data: null, error: auth.error };
          if (falharTabela === tabela) {
            return { data: null, error: { code: '08006', message: `Falha simulada em ${tabela}` } };
          }
          const itens = Array.isArray(payload) ? payload : [payload];
          for (const item of itens) {
            if (item.user_id && item.user_id !== auth.uid) {
              return {
                data: null,
                error: { code: '42501', message: 'Violação de propriedade RLS: user_id divergente de auth.uid()' }
              };
            }
            const k = pkRow(tabela, { ...item, user_id: auth.uid });
            const existente = store.get(k);
            if (existente && existente.user_id !== auth.uid) {
              return { data: null, error: { code: '42501', message: 'RLS bloqueou sobrescrita de outro usuário' } };
            }
            const rev = existente ? Math.max((existente.revision || 1) + 1, item.revision || 1) : item.revision || 1;
            store.set(k, { ...existente, ...item, user_id: auth.uid, revision: rev });
          }
          return { data: itens, error: null };
        },
        update(patch) {
          const updateFiltros = [];
          const uBuilder = {
            eq(col, val) {
              updateFiltros.push([col, val]);
              return uBuilder;
            },
            async _execUpdate() {
              const auth = exigirUidRLS();
              if (!auth.ok) return { data: null, error: auth.error };
              if (appendOnly.has(tabela)) {
                return { data: null, error: { code: '42501', message: `UPDATE proibido em ${tabela} (append-only)` } };
              }
              if (patch.user_id && patch.user_id !== auth.uid) {
                return { data: null, error: { code: '42501', message: 'Alteração de user_id não permitida' } };
              }
              let afetados = [];
              for (const [k, row] of store.entries()) {
                // RLS USING (user_id = auth.uid())
                if (row.user_id !== auth.uid) continue;
                if (updateFiltros.every(([c, v]) => row[c] === v)) {
                  const atualizado = { ...row, ...patch, user_id: auth.uid, revision: (row.revision || 1) + 1 };
                  store.set(k, atualizado);
                  afetados.push(atualizado);
                }
              }
              return { data: afetados, error: null };
            },
            then(res, rej) {
              return uBuilder._execUpdate().then(res, rej);
            }
          };
          return uBuilder;
        },
        delete() {
          const delFiltros = [];
          const dBuilder = {
            eq(col, val) {
              delFiltros.push([col, val]);
              return dBuilder;
            },
            async _execDelete() {
              const auth = exigirUidRLS();
              if (!auth.ok) return { data: null, error: auth.error };
              if (appendOnly.has(tabela)) {
                return { data: null, error: { code: '42501', message: `DELETE proibido em ${tabela} (append-only)` } };
              }
              let removidos = [];
              for (const [k, row] of Array.from(store.entries())) {
                // RLS USING (user_id = auth.uid())
                if (row.user_id !== auth.uid) continue;
                if (delFiltros.every(([c, v]) => row[c] === v)) {
                  store.delete(k);
                  removidos.push(row);
                }
              }
              return { data: removidos, error: null };
            },
            then(res, rej) {
              return dBuilder._execDelete().then(res, rej);
            }
          };
          return dBuilder;
        }
      };

      return builder;
    }

    const authApi = {
      async signUp({ email, password, options }) {
        if (usuariosAuth.has(email)) {
          return { data: null, error: { message: 'User already registered' } };
        }
        const uid = `sb_uid_${usuariosAuth.size + 1}`;
        const user = {
          id: uid,
          email,
          user_metadata: (options && options.data) || {},
          created_at: new Date().toISOString()
        };
        usuariosAuth.set(email, { user, password });
        sessaoAtual = {
          access_token: `tok_${uid}`,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user
        };
        listeners.forEach((fn) => fn('SIGNED_IN', sessaoAtual));
        return { data: { user, session: sessaoAtual }, error: null };
      },
      async signInWithPassword({ email, password }) {
        const reg = usuariosAuth.get(email);
        if (!reg || reg.password !== password) {
          return { data: null, error: { message: 'Invalid login credentials' } };
        }
        sessaoAtual = {
          access_token: `tok_${reg.user.id}`,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: reg.user
        };
        listeners.forEach((fn) => fn('SIGNED_IN', sessaoAtual));
        return { data: { user: reg.user, session: sessaoAtual }, error: null };
      },
      async resetPasswordForEmail(_email) {
        return { data: {}, error: null };
      },
      async getSession() {
        return { data: { session: getSessionFn ? getSessionFn() : sessaoAtual }, error: null };
      },
      async refreshSession() {
        const s = getSessionFn ? getSessionFn() : sessaoAtual;
        if (!s || !s.user) return { data: { session: null }, error: { message: 'No session' } };
        sessaoAtual = { ...s, expires_at: Math.floor(Date.now() / 1000) + 3600 };
        return { data: { session: sessaoAtual }, error: null };
      },
      async signOut() {
        sessaoAtual = null;
        listeners.forEach((fn) => fn('SIGNED_OUT', null));
        return { error: null };
      },
      onAuthStateChange(fn) {
        listeners.push(fn);
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      _setSessionForTest(s) {
        sessaoAtual = s;
      }
    };

    return { from, auth: authApi };
  }

  return {
    tabelas,
    criarClienteParaSessao,
    simularFalhaEmTabela(nome) {
      falharTabela = nome;
    }
  };
}

describe('PARTE B & C — Supabase PostgreSQL, RLS, Auth, Offline Sync e Migração Controlada', () => {
  it('1. Migrações SQL versionadas: sem float/real para dinheiro, 100% RLS forçado, triggers de owner e índice anti-duplicidade', () => {
    const migDir = path.join(ROOT_DIR, 'supabase', 'migrations');
    const arquivos = fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort();
    assert.equal(arquivos.length, 3);

    const schemaSql = fs.readFileSync(path.join(migDir, arquivos[0]), 'utf8');
    const rlsSql = fs.readFileSync(path.join(migDir, arquivos[1]), 'utf8');
    const trigSql = fs.readFileSync(path.join(migDir, arquivos[2]), 'utf8');

    // Jamais utilizar FLOAT / REAL / DOUBLE PRECISION para valores monetários no DDL
    const schemaSemComentarios = schemaSql.replace(/--.*$/gm, '');
    assert.equal(/\b(FLOAT|REAL|DOUBLE\s+PRECISION)\b/i.test(schemaSemComentarios), false);

    // Todas as 14 tabelas obrigatórias criadas e protegidas por RLS + FORCE RLS + REVOKE anon
    const tabelasEsperadas = [
      'profiles',
      'user_settings',
      'vehicles',
      'fixed_expenses',
      'rides',
      'offers',
      'fuel_entries',
      'maintenance_entries',
      'cashflow_entries',
      'financial_goals',
      'work_sessions',
      'location_entries',
      'audit_logs',
      'sync_mutations'
    ];
    for (const tbl of tabelasEsperadas) {
      assert.ok(schemaSql.includes(`public.${tbl}`), `Tabela ausente na migration 01: ${tbl}`);
      assert.ok(rlsSql.includes(`'${tbl}'`), `Tabela ausente nas políticas RLS 02: ${tbl}`);
    }

    assert.ok(rlsSql.includes('ENABLE ROW LEVEL SECURITY'));
    assert.ok(rlsSql.includes('FORCE ROW LEVEL SECURITY'));
    assert.ok(rlsSql.includes('FROM PUBLIC, anon'));
    assert.ok(rlsSql.includes('user_id = auth.uid()'));
    assert.ok(schemaSql.includes('idx_cashflow_unique_origin'));
    assert.ok(schemaSql.includes('chk_rides_fee_lte_received'));
    assert.ok(trigSql.includes('enforce_owner_user_id'));
    assert.ok(trigSql.includes('handle_new_auth_user'));
  });

  it('2. Segurança frontend: sem chaves secretas/service_role no bundle, SDK local offline funciona e .env.example existe', () => {
    assert.equal(fs.existsSync(path.join(ROOT_DIR, '.env.example')), true);
    const envEx = fs.readFileSync(path.join(ROOT_DIR, '.env.example'), 'utf8');
    assert.ok(envEx.includes('SUPABASE_URL=') && envEx.includes('SUPABASE_PUBLISHABLE_KEY='));

    // Varre todos os arquivos frontend garantindo ausência de chaves reais ou service_role
    const arquivosFrontend = [
      'index.html',
      'storage.js',
      'auth.js',
      'app.js',
      'sw.js',
      'src/infrastructure/supabase-client.js',
      'src/infrastructure/supabase-auth.js',
      'src/infrastructure/offline-sync.js',
      'src/infrastructure/supabase-migration.js',
      'src/presentation/platform-ui.js'
    ];
    for (const rel of arquivosFrontend) {
      const txt = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
      assert.equal(/sb_secret_[a-zA-Z0-9]{10,}/.test(txt), false, `Chave secreta vazada em ${rel}`);
      assert.equal(/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/.test(txt), false, `JWT fixo vazado em ${rel}`);
    }

    // Valida bloqueio explícito de service_role JWT e sb_secret_ no validarConfigSupabase
    const app = criarAmbienteApp();
    const jwtServiceRole =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
      Buffer.from(JSON.stringify({ role: 'service_role', iss: 'supabase' })).toString('base64url') +
      '.assinatura_fake';
    const jwtAnon =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
      Buffer.from(JSON.stringify({ role: 'anon', iss: 'supabase' })).toString('base64url') +
      '.assinatura_fake';

    assert.equal(
      app.validarConfigSupabase({ url: 'https://proj.supabase.co', publishableKey: 'sb_secret_12345' }).ok,
      false
    );
    assert.equal(
      app.validarConfigSupabase({ url: 'https://proj.supabase.co', publishableKey: jwtServiceRole }).ok,
      false
    );
    assert.equal(
      app.validarConfigSupabase({ url: 'http://inseguro.com', publishableKey: jwtAnon }).ok,
      false
    );
    assert.equal(
      app.validarConfigSupabase({ url: 'https://proj.supabase.co', publishableKey: jwtAnon }).ok,
      true
    );
    assert.equal(app.validarConfigSupabase({ url: '', publishableKey: '' }).configurado, false);

    // Verifica SDK oficial @supabase/supabase-js empacotado localmente em assets/vendor/supabase.min.js
    const vendorPath = path.join(ROOT_DIR, 'assets', 'vendor', 'supabase.min.js');
    assert.equal(fs.existsSync(vendorPath), true);
    const ctxSdk = vm.createContext({ window: {}, self: {}, globalThis: {}, console, URL, URLSearchParams, setTimeout, clearTimeout, fetch: async () => ({}) });
    ctxSdk.window = ctxSdk;
    ctxSdk.self = ctxSdk;
    ctxSdk.globalThis = ctxSdk;
    vm.runInContext(fs.readFileSync(vendorPath, 'utf8'), ctxSdk, { filename: 'supabase.min.js' });
    assert.equal(typeof ctxSdk.supabase.createClient, 'function');
  });

  it('3. RLS isolamento estrito entre 2 usuários (A vs B) e bloqueio total de acesso anônimo', async () => {
    const sim = criarSimuladorSupabaseComRLS();
    const sessA = { user: { id: 'uuid-user-A', email: 'a@app.com' }, expires_at: Math.floor(Date.now() / 1000) + 3600 };
    const sessB = { user: { id: 'uuid-user-B', email: 'b@app.com' }, expires_at: Math.floor(Date.now() / 1000) + 3600 };

    const clientA = sim.criarClienteParaSessao(() => sessA);
    const clientB = sim.criarClienteParaSessao(() => sessB);
    const clientAnon = sim.criarClienteParaSessao(() => null);

    // Usuário A grava veículo e corrida privados
    const insVeh = await clientA.from('vehicles').insert({ id: 'veh_1', model: 'Onix A' });
    assert.equal(insVeh.error, null);
    const insRide = await clientA.from('rides').insert({
      id: 'ride_secret_A',
      vehicle_id: 'veh_1',
      status: 'concluida',
      received_amount_cents: 5000
    });
    assert.equal(insRide.error, null);

    // Usuário A lê seus próprios dados com sucesso
    const readA = await clientA.from('rides').select('*');
    assert.equal(readA.error, null);
    assert.equal(readA.data.length, 1);

    // Usuário B NÃO lê dados do Usuário A
    const readB = await clientB.from('rides').select('*');
    assert.equal(readB.error, null);
    assert.equal(readB.data.length, 0);

    // Usuário B NÃO altera dados do Usuário A
    const updB = await clientB.from('rides').update({ received_amount_cents: 1 }).eq('id', 'ride_secret_A');
    assert.equal(updB.data.length, 0);
    assert.equal((await clientA.from('rides').select('*')).data[0].received_amount_cents, 5000);

    // Usuário B NÃO exclui dados do Usuário A
    const delB = await clientB.from('rides').delete().eq('id', 'ride_secret_A');
    assert.equal(delB.data.length, 0);
    assert.equal((await clientA.from('rides').select('*')).data.length, 1);

    // Usuário B NÃO consegue falsificar user_id do Usuário A no INSERT
    const spoofB = await clientB.from('rides').insert({
      id: 'ride_spoof',
      user_id: 'uuid-user-A',
      status: 'aceita'
    });
    assert.ok(spoofB.error && spoofB.error.code === '42501');

    // Usuário não autenticado (anon) recebe bloqueio 42501 em SELECT/INSERT/UPDATE/DELETE
    const anonRead = await clientAnon.from('rides').select('*');
    assert.ok(anonRead.error && anonRead.error.code === '42501');
    const anonIns = await clientAnon.from('vehicles').insert({ id: 'v_anon', model: 'Hacker' });
    assert.ok(anonIns.error && anonIns.error.code === '42501');

    // audit_logs é append-only: mesmo o dono não pode alterar nem excluir logs
    await clientA.from('audit_logs').insert({ id: 'aud_1', entity_type: 'rides', action: 'criar' });
    const delAudit = await clientA.from('audit_logs').delete().eq('id', 'aud_1');
    assert.ok(delAudit.error && delAudit.error.code === '42501');
  });

  it('4. Supabase Auth: cadastro, login, recuperação de senha, sessão expirada, logout e separação de perfil local', async () => {
    const app = criarAmbienteApp();
    const sim = criarSimuladorSupabaseComRLS();
    const client = sim.criarClienteParaSessao(null);

    // Modo sem configuração Supabase mantém estado local/offline sem quebrar
    assert.equal(app.supabaseEstaConfigurado(), false);
    assert.equal(app.obterResumoEstadoSync().estado, 'local_offline');

    // Cria perfil local com mesmo e-mail para provar que Auth Supabase NUNCA mescla automaticamente
    const localProf = app.AuthProviderLocal.criarPerfil({ nome: 'Local Joao', email: 'joao@app.com' });
    assert.equal(localProf.ok, true);
    assert.equal(localProf.usuario.modoConta, 'local');

    app.injetarClienteSupabaseParaTeste(client);
    assert.equal(app.supabaseEstaConfigurado(), true);

    // Senha fraca rejeitada
    assert.equal((await app.cadastrarContaSupabase({ nome: 'Joao', email: 'joao@app.com', senha: '123' })).ok, false);

    // Cadastro válido no Supabase Auth
    const reg = await app.cadastrarContaSupabase({
      nome: 'Joao Cloud',
      email: 'joao@app.com',
      senha: 'SenhaSegura#2026'
    });
    assert.equal(reg.ok, true);
    assert.equal(reg.usuario.modoConta, 'supabase');
    assert.equal(reg.usuario.autenticadoEmNuvem, true);
    // Perfil local antigo continua intacto e separado (sem auto-migração por e-mail)
    assert.equal(app.carregarUsuarios().some((u) => u.id === localProf.usuario.id), true);
    assert.equal(sim.tabelas.rides.size, 0);

    // Recuperação de senha e logout
    assert.equal((await app.solicitarRecuperacaoSenhaSupabase('joao@app.com')).ok, true);
    assert.equal((await app.sairContaSupabase()).ok, true);
    assert.equal(app.obterEstadoAuthSupabase().autenticado, false);

    // Login inválido rejeitado; login válido restaura sessão
    assert.equal((await app.entrarContaSupabase({ email: 'joao@app.com', senha: 'errada' })).ok, false);
    const login = await app.entrarContaSupabase({ email: 'joao@app.com', senha: 'SenhaSegura#2026' });
    assert.equal(login.ok, true);

    // Simula sessão expirada -> exigirSessaoSupabaseValida sinaliza expiração e bloqueia sync
    client.auth._setSessionForTest({
      ...login.session,
      expires_at: Math.floor(Date.now() / 1000) - 60
    });
    // Atualiza snapshot interno com expiração simulada via refreshSession falhando
    client.auth.refreshSession = async () => ({ data: { session: null }, error: { message: 'Refresh expired' } });
    await app.inicializarSessaoSupabase({ client });
    assert.equal(app.obterEstadoAuthSupabase().sessaoExpirada, true);
    assert.equal(app.exigirSessaoSupabaseValida().ok, false);
  });

  it('5. Sincronização offline-first: fila persistente, idempotência, backoff exponencial, tombstones e resolução explícita de conflitos', async () => {
    const storage = new MockStorage();
    const app = criarAmbienteApp(storage);
    const sim = criarSimuladorSupabaseComRLS();
    const uid = 'uuid-sync-1';
    const sess = { user: { id: uid, email: 'sync@app.com' }, expires_at: Math.floor(Date.now() / 1000) + 3600 };
    const client = sim.criarClienteParaSessao(() => sess);
    app.injetarClienteSupabaseParaTeste(client);

    // Backoff exponencial controlado
    assert.equal(app.calcularBackoffMs(1), 1000);
    assert.equal(app.calcularBackoffMs(2), 2000);
    assert.equal(app.calcularBackoffMs(3), 4000);
    assert.equal(app.calcularBackoffMs(10), 60000);

    // 1. Enfileira criação de veículo + corrida + tombstone de exclusão offline
    app.enfileirarMutacaoOffline({
      userId: uid,
      entityType: 'vehicles',
      entityId: 'veh_sync_1',
      operation: 'upsert',
      payload: { model: 'Onix Sync', fuel_price_cents: 600 },
      mutationId: 'mut_veh_1'
    });
    app.enfileirarMutacaoOffline({
      userId: uid,
      entityType: 'rides',
      entityId: 'ride_sync_1',
      operation: 'upsert',
      payload: { vehicle_id: 'veh_sync_1', status: 'concluida', received_amount_cents: 4500 },
      baseRevision: 0,
      mutationId: 'mut_ride_1'
    });
    app.enfileirarMutacaoOffline({
      userId: uid,
      entityType: 'fixed_expenses',
      entityId: 'exp_del_1',
      operation: 'delete',
      payload: { title: 'Cancelada', monthly_amount_cents: 10000 },
      mutationId: 'mut_del_1'
    });

    // Sincroniza online -> 3 aplicadas e fila zerada
    const sync1 = await app.executarSincronizacaoOfflineFirst({ userId: uid, client });
    assert.equal(sync1.ok, true);
    assert.equal(sync1.aplicadas, 3);
    assert.equal(app.carregarFilaMutacoes(uid).length, 0);
    // Verifica tombstone deleted_at gravado no banco para a despesa excluída
    const expRemota = sim.tabelas.fixed_expenses.get(`${uid}::exp_del_1`);
    assert.ok(expRemota && expRemota.deleted_at !== null);

    // 2. Reenvio da mesma mutationId é estritamente idempotente (0 duplicações)
    app.enfileirarMutacaoOffline({
      userId: uid,
      entityType: 'rides',
      entityId: 'ride_sync_1',
      operation: 'upsert',
      payload: { vehicle_id: 'veh_sync_1', status: 'concluida', received_amount_cents: 4500 },
      mutationId: 'mut_ride_1'
    });
    const syncIdemp = await app.executarSincronizacaoOfflineFirst({ userId: uid, client });
    assert.equal(syncIdemp.ok, true);
    assert.equal(syncIdemp.idempotentes, 1);
    assert.equal(syncIdemp.aplicadas, 0);

    // 3. Falha parcial de rede em uma tabela mantém apenas o item com erro na fila com backoff (sem apagar dados locais!)
    sim.simularFalhaEmTabela('cashflow_entries');
    app.enfileirarMutacaoOffline({
      userId: uid,
      entityType: 'cashflow_entries',
      entityId: 'cx_fail_1',
      operation: 'upsert',
      payload: { title: 'Lavagem', amount_cents: 5000, entry_type: 'despesa', scope: 'operacional' },
      mutationId: 'mut_cx_fail_1'
    });
    const t0 = Date.now();
    const syncFail = await app.executarSincronizacaoOfflineFirst({ userId: uid, client, agoraMs: t0 });
    assert.equal(syncFail.ok, false);
    assert.equal(syncFail.falhas, 1);
    const filaAposFalha = app.carregarFilaMutacoes(uid);
    assert.equal(filaAposFalha.length, 1);
    assert.equal(filaAposFalha[0].tentativas, 1);
    assert.equal(filaAposFalha[0].proximaTentativaEmMs, t0 + 1000);
    sim.simularFalhaEmTabela(null);
    // Avança tempo além do backoff e sincroniza com sucesso
    const syncRetryOk = await app.executarSincronizacaoOfflineFirst({ userId: uid, client, agoraMs: t0 + 2000 });
    assert.equal(syncRetryOk.ok, true);
    assert.equal(syncRetryOk.aplicadas, 1);

    // 4. Conflito financeiro explícito (NUNCA sobrescreve silenciosamente!)
    // Outro dispositivo atualizou ride_sync_1 no servidor para revision 3 com R$ 52,00
    sim.tabelas.rides.set(`${uid}::ride_sync_1`, {
      ...sim.tabelas.rides.get(`${uid}::ride_sync_1`),
      received_amount_cents: 5200,
      revision: 3
    });
    // Dispositivo offline tenta enviar alteração baseada na revision 1 com R$ 48,00
    app.enfileirarMutacaoOffline({
      userId: uid,
      entityType: 'rides',
      entityId: 'ride_sync_1',
      operation: 'upsert',
      payload: { vehicle_id: 'veh_sync_1', status: 'concluida', received_amount_cents: 4800 },
      baseRevision: 1,
      mutationId: 'mut_ride_conflict_1'
    });
    const syncConf = await app.executarSincronizacaoOfflineFirst({ userId: uid, client });
    assert.equal(syncConf.ok, false);
    assert.equal(syncConf.conflitos, 1);
    // Servidor NÃO foi sobrescrito silenciosamente (continua 5200!)
    assert.equal(sim.tabelas.rides.get(`${uid}::ride_sync_1`).received_amount_cents, 5200);

    // Usuário resolve explicitamente escolhendo 'manter_local' -> re-enfileira com baseRevision=3 e sincroniza
    const confPendente = app.carregarConflitosSync(uid).find((c) => c.status === 'pendente');
    assert.ok(confPendente);
    const resConf = app.resolverConflitoSincronizacao({
      userId: uid,
      conflictId: confPendente.id,
      estrategia: 'manter_local'
    });
    assert.equal(resConf.ok, true);
    const syncPosConf = await app.executarSincronizacaoOfflineFirst({ userId: uid, client });
    assert.equal(syncPosConf.ok, true);
    assert.equal(sim.tabelas.rides.get(`${uid}::ride_sync_1`).received_amount_cents, 4800);
  });

  it('6. Migração controlada local (v1/v2/v3) -> Supabase: backup prévio, autorização explícita, preservação de IDs, idempotência e proteção em falha', async () => {
    const storage = new MockStorage();
    const app = criarAmbienteApp(storage);
    const sim = criarSimuladorSupabaseComRLS();
    const uid = 'uuid-mig-1';
    const sess = { user: { id: uid, email: 'mig@app.com' }, expires_at: Math.floor(Date.now() / 1000) + 3600 };
    const client = sim.criarClienteParaSessao(() => sess);

    // Popula um perfil local completo v3
    const prof = app.AuthProviderLocal.criarPerfil({ nome: 'Carlos Local', email: 'carlos@local.com' });
    const hoje = app.dataHojeLocalYYYYMMDD();
    app.salvarVeiculoCasoUso({ id: 'veh_meu_onix', modelo: 'Onix 2024', precoCombustivel: 6.0, consumoMedio: 12 });
    app.registrarAbastecimentoCasoUso({
      id: 'fuel_preservado_1',
      veiculoId: 'veh_meu_onix',
      data: hoje,
      posto: 'Shell',
      litros: 25,
      precoPorLitro: 6.0,
      hodometroKm: 15000,
      tanqueCheio: true
    });
    app.registrarManutencaoCasoUso({
      id: 'mnt_preservada_1',
      veiculoId: 'veh_meu_onix',
      categoria: 'freios',
      descricao: 'Pastilhas',
      data: hoje,
      valor: 260,
      hodometroKm: 15000
    });

    // Bloqueia preparação sem autenticação Supabase
    assert.equal(
      app.prepararPlanoMigracaoLocalParaSupabase({ localUserId: prof.usuario.id, supabaseSession: null }).ok,
      false
    );

    // Prepara plano -> cria backup local de segurança pré-migração
    const plano = app.prepararPlanoMigracaoLocalParaSupabase({
      localUserId: prof.usuario.id,
      supabaseSession: sess
    });
    assert.equal(plano.ok, true);
    assert.ok(storage.getItem(plano.chaveBackupPreMigracao));
    assert.equal(plano.resumo.abastecimentos, 1);
    assert.equal(plano.resumo.manutencoes, 1);
    assert.equal(plano.resumo.lancamentosCaixa, 2);

    // Bloqueia execução sem autorização explícita do usuário!
    const semAut = await app.executarMigracaoLocalParaSupabase({
      plano,
      autorizacaoExplicita: false,
      supabaseSession: sess,
      client
    });
    assert.equal(semAut.ok, false);

    // Falha remota durante importação NÃO apaga dados locais e marca concluida=false
    sim.simularFalhaEmTabela('maintenance_entries');
    const falhou = await app.executarMigracaoLocalParaSupabase({
      plano,
      autorizacaoExplicita: true,
      supabaseSession: sess,
      client
    });
    assert.equal(falhou.ok, false);
    assert.equal(falhou.concluida, false);
    assert.equal(falhou.dadosLocaisPreservados, true);
    assert.equal(app.carregarAbastecimentos(prof.usuario.id).length, 1);
    assert.equal(app.carregarManutencoes(prof.usuario.id).length, 1);

    // Restaura servidor e executa importação autorizada -> preserva IDs e verifica contagens remotas
    sim.simularFalhaEmTabela(null);
    const migOk = await app.executarMigracaoLocalParaSupabase({
      plano,
      autorizacaoExplicita: true,
      supabaseSession: sess,
      client
    });
    assert.equal(migOk.ok, true);
    assert.equal(migOk.concluida, true);
    assert.equal(migOk.idempotente, false);
    assert.ok(sim.tabelas.vehicles.has(`${uid}::veh_meu_onix`));
    assert.ok(sim.tabelas.fuel_entries.has(`${uid}::fuel_preservado_1`));
    assert.ok(sim.tabelas.maintenance_entries.has(`${uid}::mnt_preservada_1`));
    assert.equal(sim.tabelas.cashflow_entries.size, 2);

    // Reimportação repetida é idempotente e não duplica nenhum registro
    const migRepeat = await app.executarMigracaoLocalParaSupabase({
      plano,
      autorizacaoExplicita: true,
      supabaseSession: sess,
      client
    });
    assert.equal(migRepeat.ok, true);
    assert.equal(migRepeat.idempotente, true);
    assert.equal(sim.tabelas.fuel_entries.size, 1);
    assert.equal(sim.tabelas.maintenance_entries.size, 1);
    assert.equal(sim.tabelas.cashflow_entries.size, 2);

    // Também suporta importação direta a partir de backup legado v1
    const backupV1 = JSON.stringify({
      configVeiculo: { modelo: 'Uno Legado v1', precoCombustivel: 5.5, consumoMedio: 13 },
      despesasFixas: [{ id: 'd_v1', titulo: 'IPVA', valorMensal: 120 }],
      corridas: [{ id: 'r_v1', plataforma: 'Uber', status: 'recusada', valorBruto: 18, kmViagem: 10, tempoMin: 25 }]
    });
    const planoV1 = app.prepararPlanoMigracaoLocalParaSupabase({
      supabaseSession: sess,
      backupExterno: backupV1
    });
    assert.equal(planoV1.ok, true);
    assert.equal(planoV1.resumo.versaoOrigem, 1);
    assert.equal(planoV1.resumo.corridas, 1);
    assert.equal(planoV1.resumo.despesasFixas, 1);
  });
});

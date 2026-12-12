/* ==========================================================================
   BACKEND/SERVER.JS — API HTTP OPCIONAL DE CONTAS, BACKUP REMOTO E SYNC
   Implementado em Node.js puro (zero dependências externas).
   ========================================================================== */

const http = require('node:http');
const crypto = require('node:crypto');
const { BackendStore } = require('./store');

function assinarToken(payload, segredo) {
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const assinatura = crypto
    .createHmac('sha256', segredo)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');
  return `${headerB64}.${payloadB64}.${assinatura}`;
}

function verificarToken(token, segredo) {
  if (!token || typeof token !== 'string') return null;
  const partes = token.split('.');
  if (partes.length !== 3) return null;
  const [h, p, sig] = partes;
  const esperado = crypto.createHmac('sha256', segredo).update(`${h}.${p}`).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(esperado);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const header = JSON.parse(Buffer.from(h, 'base64url').toString('utf8'));
    if (!header || header.alg !== 'HS256' || header.typ !== 'JWT') return null;
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
    if (!payload || !payload.sub || !payload.jti || !payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

function lerJsonBody(req, limiteBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let tamanho = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      tamanho += chunk.length;
      if (tamanho > limiteBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (_) {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function enviarJson(res, status, corpo, origemPermitida = '*') {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Pragma: 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Access-Control-Allow-Origin': origemPermitida,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Idempotency-Key',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  });
  res.end(JSON.stringify(corpo));
}

function criarServidorBackend(opcoes = {}) {
  const segredo = opcoes.segredo || process.env.COMPENSA_AUTH_SECRET || crypto.randomBytes(32).toString('hex');
  const origemCors = opcoes.origemCors || process.env.COMPENSA_CORS_ORIGIN || 'https://doc-akylis.github.io';
  const store = opcoes.store || new BackendStore(opcoes.arquivoDbPath || null);
  const maxTentativasAuthPorMinuto = Number(opcoes.maxTentativasAuthPorMinuto) || 30;
  const janelaAuthPorIp = new Map();

  function verificarRateLimitAuth(req) {
    const ip = String((req.socket && req.socket.remoteAddress) || 'local');
    const agora = Date.now();
    const registros = (janelaAuthPorIp.get(ip) || []).filter((ts) => agora - ts < 60_000);
    if (registros.length >= maxTentativasAuthPorMinuto) {
      janelaAuthPorIp.set(ip, registros);
      return false;
    }
    registros.push(agora);
    janelaAuthPorIp.set(ip, registros);
    return true;
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': origemCors,
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Idempotency-Key',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
      });
      res.end();
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/health') {
      return enviarJson(res, 200, { ok: true, servico: 'compensa-rodar-backend', versao: 1 }, origemCors);
    }

    try {
      if (req.method === 'POST' && url.pathname === '/api/auth/register') {
        if (!verificarRateLimitAuth(req)) {
          return enviarJson(res, 429, { ok: false, erro: 'Muitas tentativas. Aguarde um minuto.' }, origemCors);
        }
        const body = await lerJsonBody(req);
        const r = store.criarUsuario(body);
        if (!r.ok) return enviarJson(res, r.status || 400, { ok: false, erro: r.erro }, origemCors);
        const jti = crypto.randomUUID();
        const token = assinarToken(
          { sub: r.usuario.id, jti, exp: Date.now() + 1000 * 60 * 60 * 12 },
          segredo
        );
        return enviarJson(res, 201, { ok: true, usuario: r.usuario, token }, origemCors);
      }

      if (req.method === 'POST' && url.pathname === '/api/auth/login') {
        if (!verificarRateLimitAuth(req)) {
          return enviarJson(res, 429, { ok: false, erro: 'Muitas tentativas. Aguarde um minuto.' }, origemCors);
        }
        const body = await lerJsonBody(req);
        const r = store.autenticarUsuario(body);
        if (!r.ok) return enviarJson(res, r.status || 401, { ok: false, erro: r.erro }, origemCors);
        const jti = crypto.randomUUID();
        const token = assinarToken(
          { sub: r.usuario.id, jti, exp: Date.now() + 1000 * 60 * 60 * 12 },
          segredo
        );
        return enviarJson(res, 200, { ok: true, usuario: r.usuario, token }, origemCors);
      }

      // Rotas autenticadas com isolamento estrito por usuário (token.sub)
      const authHeader = String(req.headers.authorization || '');
      const tokenStr = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const claims = verificarToken(tokenStr, segredo);
      if (!claims || store.tokenRevogado(claims.jti)) {
        return enviarJson(res, 401, { ok: false, erro: 'Sessão inválida ou expirada.' }, origemCors);
      }

      if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
        store.revogarToken(claims.jti, claims.exp);
        return enviarJson(res, 200, { ok: true }, origemCors);
      }

      if (req.method === 'GET' && url.pathname === '/api/backup') {
        const snap = store.obterDadosUsuario(claims.sub);
        return enviarJson(res, 200, { ok: true, backup: snap }, origemCors);
      }

      if (req.method === 'POST' && url.pathname === '/api/sync') {
        const body = await lerJsonBody(req);
        const mutationId = String(req.headers['x-idempotency-key'] || body.mutationId || '').trim();
        const resSync = store.sincronizarDadosUsuario(claims.sub, {
          mutationId,
          versaoSchema: body.versaoSchema || 3,
          dados: body.dados || {}
        });
        if (!resSync.ok) {
          return enviarJson(res, resSync.status || 400, { ok: false, erro: resSync.erro }, origemCors);
        }
        return enviarJson(res, 200, resSync, origemCors);
      }

      return enviarJson(res, 404, { ok: false, erro: 'Rota não encontrada.' }, origemCors);
    } catch (erro) {
      const status = erro.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
      return enviarJson(res, status, { ok: false, erro: erro.message || 'Erro interno.' }, origemCors);
    }
  });

  return { server, store };
}

if (require.main === module) {
  const porta = Number(process.env.PORT) || 8787;
  const arquivoDb = process.env.COMPENSA_DB_PATH || './data/compensa-backend-db.json';
  const { server } = criarServidorBackend({ arquivoDbPath: arquivoDb });
  server.listen(porta, '127.0.0.1', () => {
    console.log(`Compensa Rodar? Backend opcional ativo em http://127.0.0.1:${porta}`);
  });
}

module.exports = { criarServidorBackend, assinarToken, verificarToken };

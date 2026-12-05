/* ==========================================================================
   BACKEND/STORE.JS — ARMAZENAMENTO VERSIONADO, ISOLAMENTO POR USUÁRIO E SYNC
   Zero dependências externas (Node.js 18+ nativo).
   ========================================================================== */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const VERSAO_DB_BACKEND = 1;

class BackendStore {
  constructor(arquivoDbPath = null) {
    this.arquivoDbPath = arquivoDbPath;
    this.state = {
      versaoDb: VERSAO_DB_BACKEND,
      usuarios: {}, // userId -> { id, nome, email, senhaHash, senhaSalt, criadoEmISO }
      emailsIndex: {}, // email -> userId
      sessoesRevogadas: {}, // tokenId -> timestamp
      dadosPorUsuario: {}, // userId -> { versaoSchema, atualizadoEmISO, dados }
      mutacoesPorUsuario: {} // userId -> { [mutationId]: resultado }
    };
    if (this.arquivoDbPath) {
      this._carregarDoDisco();
    }
  }

  _carregarDoDisco() {
    if (!this.arquivoDbPath || !fs.existsSync(this.arquivoDbPath)) return;
    const raw = fs.readFileSync(this.arquivoDbPath, 'utf8');
    const parsed = JSON.parse(raw);
    this.state = this._migrarBanco(parsed);
  }

  _migrarBanco(dados) {
    const base = {
      versaoDb: VERSAO_DB_BACKEND,
      usuarios: {},
      emailsIndex: {},
      sessoesRevogadas: {},
      dadosPorUsuario: {},
      mutacoesPorUsuario: {},
      ...(dados && typeof dados === 'object' ? dados : {})
    };
    base.versaoDb = VERSAO_DB_BACKEND;
    return base;
  }

  _persistir() {
    if (!this.arquivoDbPath) return;
    fs.mkdirSync(path.dirname(this.arquivoDbPath), { recursive: true });
    const tmp = `${this.arquivoDbPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmp, this.arquivoDbPath);
  }

  criarUsuario({ nome, email, senha }) {
    const nomeLimpo = String(nome || '').trim();
    const emailLimpo = String(email || '').trim().toLowerCase();
    const senhaStr = String(senha || '');

    if (!nomeLimpo || !emailLimpo.includes('@') || senhaStr.length < 8) {
      return { ok: false, status: 400, erro: 'Informe nome, e-mail válido e senha com no mínimo 8 caracteres.' };
    }
    if (this.state.emailsIndex[emailLimpo]) {
      return { ok: false, status: 409, erro: 'Já existe uma conta cadastrada com este e-mail.' };
    }

    const userId = `usr_${crypto.randomUUID()}`;
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(senhaStr, salt, 64).toString('hex');

    const usuario = {
      id: userId,
      nome: nomeLimpo.slice(0, 80),
      email: emailLimpo,
      senhaSalt: salt,
      senhaHash: hash,
      criadoEmISO: new Date().toISOString()
    };

    this.state.usuarios[userId] = usuario;
    this.state.emailsIndex[emailLimpo] = userId;
    this.state.dadosPorUsuario[userId] = {
      versaoSchema: 3,
      atualizadoEmISO: new Date().toISOString(),
      dados: {}
    };
    this.state.mutacoesPorUsuario[userId] = {};
    this._persistir();

    return {
      ok: true,
      usuario: { id: usuario.id, nome: usuario.nome, email: usuario.email, criadoEmISO: usuario.criadoEmISO }
    };
  }

  autenticarUsuario({ email, senha }) {
    const emailLimpo = String(email || '').trim().toLowerCase();
    const userId = this.state.emailsIndex[emailLimpo];
    if (!userId) return { ok: false, status: 401, erro: 'Credenciais inválidas.' };

    const u = this.state.usuarios[userId];
    const derivado = crypto.scryptSync(String(senha || ''), u.senhaSalt, 64);
    const esperado = Buffer.from(u.senhaHash, 'hex');
    if (derivado.length !== esperado.length || !crypto.timingSafeEqual(derivado, esperado)) {
      return { ok: false, status: 401, erro: 'Credenciais inválidas.' };
    }

    return {
      ok: true,
      usuario: { id: u.id, nome: u.nome, email: u.email, criadoEmISO: u.criadoEmISO }
    };
  }

  revogarToken(jti) {
    this.state.sessoesRevogadas[jti] = Date.now();
    this._persistir();
  }

  tokenRevogado(jti) {
    return Boolean(this.state.sessoesRevogadas[jti]);
  }

  obterDadosUsuario(userId) {
    return this.state.dadosPorUsuario[userId] || null;
  }

  /**
   * Sincroniza snapshot do usuário autenticado com idempotência por mutationId
   * e mesclagem de coleções sem duplicidade de entidades.
   */
  sincronizarDadosUsuario(userId, { mutationId, versaoSchema = 3, dados = {} }) {
    if (!this.state.usuarios[userId]) {
      return { ok: false, status: 404, erro: 'Usuário não encontrado.' };
    }

    const historicoMutacoes = this.state.mutacoesPorUsuario[userId] || {};
    if (mutationId && historicoMutacoes[mutationId]) {
      return {
        ok: true,
        idempotente: true,
        ...historicoMutacoes[mutationId]
      };
    }

    const atualServidor = (this.state.dadosPorUsuario[userId] && this.state.dadosPorUsuario[userId].dados) || {};
    const colecoesComId = [
      'corridas',
      'despesasFixas',
      'veiculos',
      'abastecimentos',
      'manutencoes',
      'lancamentosCaixa',
      'ofertas',
      'jornadas',
      'localizacoes'
    ];

    const mesclados = { ...atualServidor, ...dados };
    const conflitos = [];

    for (const chave of colecoesComId) {
      if (Array.isArray(atualServidor[chave]) || Array.isArray(dados[chave])) {
        const mapa = new Map();
        (Array.isArray(atualServidor[chave]) ? atualServidor[chave] : []).forEach((it) => {
          if (it && it.id) mapa.set(it.id, it);
        });
        (Array.isArray(dados[chave]) ? dados[chave] : []).forEach((rec) => {
          if (!rec || !rec.id) return;
          const prev = mapa.get(rec.id);
          if (!prev) {
            mapa.set(rec.id, rec);
            return;
          }
          const tPrev = new Date(prev.atualizadoEmISO || prev.criadoEmISO || 0).getTime() || 0;
          const tRec = new Date(rec.atualizadoEmISO || rec.criadoEmISO || 0).getTime() || 0;
          if (tRec >= tPrev) {
            if (tRec === tPrev && JSON.stringify(prev) !== JSON.stringify(rec)) {
              conflitos.push({ colecao: chave, id: rec.id, resolucao: 'cliente_venceu_empate' });
            }
            mapa.set(rec.id, rec);
          } else {
            conflitos.push({ colecao: chave, id: rec.id, resolucao: 'servidor_mais_recente' });
          }
        });
        mesclados[chave] = Array.from(mapa.values());
      }
    }

    const sincronizadoEmISO = new Date().toISOString();
    this.state.dadosPorUsuario[userId] = {
      versaoSchema,
      atualizadoEmISO: sincronizadoEmISO,
      dados: mesclados
    };

    const resultado = {
      dadosMesclados: mesclados,
      conflitos,
      sincronizadoEmISO
    };

    if (mutationId) {
      historicoMutacoes[mutationId] = resultado;
      // Limita histórico de idempotência às 200 últimas mutações por usuário
      const chaves = Object.keys(historicoMutacoes);
      if (chaves.length > 200) {
        delete historicoMutacoes[chaves[0]];
      }
      this.state.mutacoesPorUsuario[userId] = historicoMutacoes;
    }

    this._persistir();
    return { ok: true, idempotente: false, ...resultado };
  }
}

module.exports = { BackendStore, VERSAO_DB_BACKEND };

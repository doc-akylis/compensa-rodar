/* ==========================================================================
   SRC/INFRASTRUCTURE/SCREEN-SHARE-CAPTURE.JS — CAPTURA EXPERIMENTAL NO PWA
   Respeita integralmente as limitações de segurança dos navegadores:
   - Exige ação explícita do motorista via navigator.mediaDevices.getDisplayMedia
   - Processamento 100% local (sem envio de frames/texto a servidores externos)
   - Nunca salva screenshots nem automatiza cliques em outros aplicativos
   - Em celulares Android sem getDisplayMedia, o Android Companion é o canal principal
   ========================================================================== */

(function (root) {
  let streamAtivo = null;
  let videoElement = null;
  let canvasElement = null;
  let timerAnalise = null;
  let assinaturaFrameAnterior = null;
  let processandoFrame = false;
  let ultimaFingerprintEmitida = '';
  let ultimoTimestampEmitido = 0;

  let estadoCaptura = {
    suportado: false,
    ocrNativoSuportado: false,
    ativo: false,
    status: 'inativa', // 'inativa' | 'ativa' | 'oferta_identificada' | 'dados_incompletos' | 'sem_ocr_nativo' | 'erro'
    mensagem: 'Pronto para iniciar captura experimental no navegador.',
    framesAnalisados: 0,
    framesIgnoradosSemMudanca: 0,
    ultimaOferta: null
  };

  const ouvintesCaptura = new Set();

  function verificarSuporteCapturaTelaPWA(nav, win) {
    const n = nav || (typeof navigator !== 'undefined' ? navigator : null);
    const w = win || (typeof window !== 'undefined' ? window : null);
    const suportaDisplayMedia = Boolean(
      n && n.mediaDevices && typeof n.mediaDevices.getDisplayMedia === 'function'
    );
    const suportaTextDetector = Boolean(w && typeof w.TextDetector === 'function');
    return {
      suportaDisplayMedia,
      suportaTextDetector,
      motivoLimitacao: !suportaDisplayMedia
        ? 'Este navegador (comum em celulares Android/iOS) não suporta compartilhamento de tela via getDisplayMedia. Use o Android Companion (MediaProjection + ML Kit) no celular.'
        : !suportaTextDetector
          ? 'Compartilhamento de tela disponível! Como este navegador não possui OCR nativo (TextDetector) offline, você pode acompanhar a tela e colar/digitar o texto da oferta para preenchimento instantâneo pelo parser local.'
          : 'Compartilhamento de tela e OCR local experimental disponíveis neste navegador.'
    };
  }

  /**
   * Normaliza texto removendo acentos para comparação contextual robusta.
   * @param {string} s
   * @returns {string}
   */
  function normalizarSemAcento(s) {
    return String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function parseNumeroFlexivelOCR(raw) {
    const clean = String(raw || '').trim().replace(/\s+/g, '');
    if (!clean) return null;
    const temVirgula = clean.includes(',');
    const temPonto = clean.includes('.');
    let norm = clean;
    if (temVirgula && temPonto) {
      norm =
        clean.lastIndexOf(',') > clean.lastIndexOf('.')
          ? clean.replace(/\./g, '').replace(',', '.')
          : clean.replace(/,/g, '');
    } else if (temVirgula) {
      norm = clean.replace(',', '.');
    } else if (/^\d{1,3}(?:\.\d{3})+$/.test(clean)) {
      norm = clean.replace(/\./g, '');
    }
    const n = Number(norm);
    return Number.isFinite(n) ? n : null;
  }

  function arredondar2(v) {
    return Math.round(v * 100) / 100;
  }

  /**
   * Parser de texto de ofertas (espelho fiel do OfferTextParser Kotlin do Android Companion).
   * Nunca inventa distância/tempo ausentes e sinaliza campos incertos para conferência manual.
   * @param {string} textoBruto
   * @returns {Object}
   */
  function interpretarTextoOfertaOCR(textoBruto) {
    const textoLimpo = String(textoBruto || '')
      .replace(/\r/g, '\n')
      .split('\n')
      .map((l) => l.trim().replace(/\s+/g, ' '))
      .filter(Boolean)
      .join('\n');

    if (!textoLimpo) {
      return {
        ehOfertaProvavel: false,
        plataforma: null,
        valor: null,
        kmEmbarque: null,
        kmViagem: null,
        kmTotal: null,
        tempoEmbarqueMin: null,
        tempoViagemMin: null,
        pendencias: ['valor', 'distancia', 'tempo', 'plataforma'],
        confianca: { valor: 'ausente', distancia: 'ausente', tempo: 'ausente', plataforma: 'ausente' },
        avisos: [],
        observacoes: [],
        fingerprint: '-|-|-|-|-|-'
      };
    }

    const avisos = [];
    const pendencias = new Set();
    const observacoes = [];
    const confianca = {
      valor: 'ausente',
      distancia: 'ausente',
      tempo: 'ausente',
      plataforma: 'ausente'
    };

    // 1. Plataforma
    const plats = [];
    if (/\buber\b|uber\s*x|\bcomfort\b|uber\s*moto|uber\s*flash/i.test(textoLimpo)) plats.push('Uber');
    if (/\b99\b|99\s*pop|99\s*plus|99\s*moto|99\s*entrega/i.test(textoLimpo)) plats.push('99');
    if (/\bindrive\b|in\s*drive/i.test(textoLimpo)) plats.push('InDrive');
    if (/\bparticular\b/i.test(textoLimpo)) plats.push('Particular');

    let plataforma = null;
    if (plats.length === 1) {
      plataforma = plats[0];
      confianca.plataforma = 'alta';
    } else if (plats.length > 1) {
      plataforma = plats[0];
      confianca.plataforma = 'baixa';
      pendencias.add('plataforma');
      avisos.push('Mais de uma plataforma citada na tela; confirme o aplicativo.');
    } else {
      pendencias.add('plataforma');
    }

    // 2. Valor monetário principal (ignora R$/km, R$/h e bônus "+ R$")
    const regexMoeda = /([+-])?[ \t]*(?:R[ \t]*\$|RS)[ \t]*([+-]?[ \t]*\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/gi;
    const regexTaxaUnitaria = /^\s*(?:\/\s*(?:km|h|hr|hora|min)|por\s+(?:km|hora))/i;
    const primarios = [];
    const adicionais = [];

    for (const m of textoLimpo.matchAll(regexMoeda)) {
      const sinal = (m[1] || '').trim();
      const numStr = (m[2] || '').trim();
      const inicio = m.index || 0;
      const fim = inicio + m[0].length;
      const fimLinha = textoLimpo.indexOf('\n', fim);
      const cauda = textoLimpo.slice(fim, fimLinha === -1 ? Math.min(textoLimpo.length, fim + 16) : Math.min(fimLinha, fim + 16));
      if (regexTaxaUnitaria.test(cauda)) continue;

      if (sinal === '-' || numStr.startsWith('-')) {
        avisos.push('Valor negativo ignorado durante a leitura.');
        continue;
      }

      const val = parseNumeroFlexivelOCR(numStr);
      if (val === null || val <= 0 || val > 10000) continue;

      const inicioLinha = textoLimpo.lastIndexOf('\n', Math.max(0, inicio - 1)) + 1;
      const antes = normalizarSemAcento(textoLimpo.slice(Math.max(inicioLinha, inicio - 16), inicio));
      const caudaNorm = normalizarSemAcento(cauda);
      const ehBonus =
        sinal === '+' ||
        antes.includes('adicional') ||
        antes.includes('bonus') ||
        antes.includes('dinam') ||
        caudaNorm.includes('dinam');

      const vArred = arredondar2(val);
      if (ehBonus) {
        adicionais.push(vArred);
      } else if (!primarios.includes(vArred)) {
        primarios.push(vArred);
      }
    }

    let valor = null;
    if (primarios.length === 1) {
      valor = primarios[0];
      confianca.valor = 'alta';
    } else if (primarios.length > 1) {
      valor = Math.max(...primarios);
      confianca.valor = 'media';
      pendencias.add('valor');
      avisos.push('Múltiplos valores encontrados; confira o valor principal da oferta.');
    } else {
      pendencias.add('valor');
      if (adicionais.length > 0) {
        avisos.push('Apenas valor adicional (+ R$) encontrado; informe o valor total.');
      }
    }

    // 3. Tempos (extraídos antes da distância para evitar colisão de "1h 15m" com metros)
    const tempos = [];
    let textoSemTempos = textoLimpo;
    const mascarar = (str, start, len) =>
      str.slice(0, start) + ' '.repeat(len) + str.slice(start + len);

    const ctxDe = (str, idx, len) => {
      const lineStart = idx <= 0 ? 0 : str.lastIndexOf('\n', idx - 1) + 1;
      const nextNl = str.indexOf('\n', idx + len);
      const lineEnd = nextNl === -1 ? str.length : nextNl;
      const ini = Math.max(lineStart, idx - 32);
      const fim = Math.min(lineEnd, idx + len + 32);
      return normalizarSemAcento(str.slice(ini, fim));
    };

    const classificarContexto = (ctxNorm) => {
      if (/\b(total|distancia total|tempo total)\b/.test(ctxNorm)) return 'total';
      if (/\b(embarque|retirada|ate voce|ate o passageiro|coleta|buscar|de distancia)\b/.test(ctxNorm)) {
        return 'embarque';
      }
      if (/\b(viagem|corrida|destino|entrega|percurso|trajeto)\b/.test(ctxNorm)) return 'viagem';
      return 'indefinido';
    };

    const regexHorasMin = /(\d+)\s*(?:h|hr|hrs|horas?)\s*(?:(\d{1,2})\s*(?:min|mins|minutos?|m(?![a-zA-Z0-9]))|(\d{1,2})(?![a-zA-Z0-9.,]|\s*(?:km|quil[oô]metros?|metros?|m\b|r\$|rs\b)))?/gi;
    for (const m of textoLimpo.matchAll(regexHorasMin)) {
      const h = parseInt(m[1], 10);
      const min = parseInt(m[2] || m[3] || '0', 10) || 0;
      const total = h * 60 + min;
      if (total >= 1 && total <= 600) {
        const idx = m.index || 0;
        tempos.push({ valor: total, idx, papel: classificarContexto(ctxDe(textoLimpo, idx, m[0].length)) });
        textoSemTempos = mascarar(textoSemTempos, idx, m[0].length);
      }
    }

    const regexMinutos = /(-?\d+(?:[.,]\d+)?)\s*(?:min|mins|minutos?)\b/gi;
    for (const m of textoSemTempos.matchAll(regexMinutos)) {
      const v = parseNumeroFlexivelOCR(m[1]);
      if (v !== null && v > 0 && v <= 600) {
        const idx = m.index || 0;
        tempos.push({ valor: Math.round(v), idx, papel: classificarContexto(ctxDe(textoSemTempos, idx, m[0].length)) });
        textoSemTempos = mascarar(textoSemTempos, idx, m[0].length);
      }
    }
    tempos.sort((a, b) => a.idx - b.idx);

    let tempoEmbarqueMin = null;
    let tempoViagemMin = null;
    if (tempos.length === 0) {
      pendencias.add('tempo');
    } else if (tempos.length === 1) {
      if (tempos[0].papel === 'embarque') {
        tempoEmbarqueMin = tempos[0].valor;
        confianca.tempo = 'baixa';
        pendencias.add('tempo');
        avisos.push('Somente tempo até o embarque reconhecido; informe o tempo da viagem.');
      } else {
        tempoViagemMin = tempos[0].valor;
        confianca.tempo = tempos[0].papel === 'viagem' ? 'alta' : 'media';
      }
    } else {
      const emb = tempos.find((t) => t.papel === 'embarque');
      const viag = tempos.find((t) => t.papel === 'viagem');
      const tot = tempos.find((t) => t.papel === 'total');
      if (emb && viag) {
        tempoEmbarqueMin = emb.valor;
        tempoViagemMin = viag.valor;
        confianca.tempo = 'alta';
      } else if (emb && tot && tot.valor > emb.valor) {
        tempoEmbarqueMin = emb.valor;
        tempoViagemMin = tot.valor - emb.valor;
        confianca.tempo = 'alta';
      } else {
        tempoEmbarqueMin = tempos[0].valor;
        tempoViagemMin = tempos[1].valor;
        confianca.tempo = tempos.length === 2 ? 'media' : 'baixa';
        if (tempos.length > 2) {
          pendencias.add('tempo');
          avisos.push('Múltiplos tempos reconhecidos; confira embarque e viagem.');
        }
      }
    }

    // 4. Distâncias (km e metros)
    const distancias = [];
    const regexDist = /(-?\d+(?:[.,]\d+)?)\s*(km|quil[oô]metros?|metros?|m(?![a-zA-Z0-9]))/gi;
    for (const m of textoSemTempos.matchAll(regexDist)) {
      const v = parseNumeroFlexivelOCR(m[1]);
      if (v === null || v <= 0) continue;
      const un = m[2].toLowerCase();
      const km = un === 'm' || un.startsWith('metro') ? v / 1000 : v;
      if (km <= 0 || km > 1000) continue;
      const idx = m.index || 0;
      distancias.push({ valor: arredondar2(km), idx, papel: classificarContexto(ctxDe(textoSemTempos, idx, m[0].length)) });
    }

    let kmEmbarque = null;
    let kmViagem = null;
    let kmTotal = null;
    if (distancias.length === 0) {
      pendencias.add('distancia');
    } else if (distancias.length === 1) {
      if (distancias[0].papel === 'embarque') {
        kmEmbarque = distancias[0].valor;
        confianca.distancia = 'baixa';
        pendencias.add('distancia');
        avisos.push('Somente distância até o embarque reconhecida; informe a distância da viagem.');
      } else {
        kmViagem = distancias[0].valor;
        kmTotal = distancias[0].valor;
        confianca.distancia = distancias[0].papel === 'viagem' || distancias[0].papel === 'total' ? 'alta' : 'media';
      }
    } else {
      const emb = distancias.find((d) => d.papel === 'embarque');
      const viag = distancias.find((d) => d.papel === 'viagem');
      const tot = distancias.find((d) => d.papel === 'total');
      if (emb && viag) {
        kmEmbarque = emb.valor;
        kmViagem = viag.valor;
        kmTotal = arredondar2(emb.valor + viag.valor);
        confianca.distancia = 'alta';
      } else if (emb && tot && tot.valor > emb.valor) {
        kmEmbarque = emb.valor;
        kmTotal = tot.valor;
        kmViagem = arredondar2(tot.valor - emb.valor);
        confianca.distancia = 'alta';
      } else {
        kmEmbarque = distancias[0].valor;
        kmViagem = distancias[1].valor;
        kmTotal = arredondar2(distancias[0].valor + distancias[1].valor);
        confianca.distancia = distancias.length === 2 ? 'media' : 'baixa';
        if (distancias.length > 2) {
          pendencias.add('distancia');
          avisos.push('Múltiplas distâncias reconhecidas; confira embarque e viagem.');
        }
      }
    }

    const dynMatch = textoLimpo.match(/(din[aâ]mic[oa]|alta\s+demanda|turbo|\+\s*R\$\s*\d+(?:[.,]\d{1,2})?)/i);
    if (dynMatch) observacoes.push(`Adicional: ${dynMatch[1].trim()}`);

    const temDist = kmEmbarque !== null || kmViagem !== null;
    const temTempo = tempoEmbarqueMin !== null || tempoViagemMin !== null;
    const temPalavraOferta = /\b(uber\s*x|comfort|black|flash|99\s*pop|99\s*moto|indrive|embarque|passageiro|aceitar|nova\s+corrida|viagem)\b/i.test(
      textoLimpo
    );
    const ehOfertaProvavel = valor !== null && valor > 0 && (temDist || temTempo || temPalavraOferta);

    const fingerprint = [
      plataforma || '-',
      valor !== null ? valor.toFixed(2) : '-',
      kmEmbarque !== null ? kmEmbarque.toFixed(2) : '-',
      kmViagem !== null ? kmViagem.toFixed(2) : '-',
      tempoEmbarqueMin !== null ? String(tempoEmbarqueMin) : '-',
      tempoViagemMin !== null ? String(tempoViagemMin) : '-'
    ].join('|');

    return {
      ehOfertaProvavel,
      plataforma,
      valor,
      kmEmbarque,
      kmViagem,
      kmTotal,
      tempoEmbarqueMin,
      tempoViagemMin,
      pendencias: Array.from(pendencias),
      confianca,
      avisos: Array.from(new Set(avisos)),
      observacoes: observacoes.slice(0, 3),
      capturadoEmISO: new Date().toISOString(),
      fingerprint
    };
  }

  function calcularAssinaturaLuminanciaCanvas(ctx2d, width, height) {
    const grade = 16;
    const dados = ctx2d.getImageData(0, 0, width, height).data;
    const assinatura = new Uint8Array(grade * grade);
    const passoX = Math.max(1, Math.floor(width / grade));
    const passoY = Math.max(1, Math.floor(height / grade));
    let idx = 0;
    for (let gy = 0; gy < grade; gy++) {
      const y = Math.min(height - 1, gy * passoY);
      for (let gx = 0; gx < grade; gx++) {
        const x = Math.min(width - 1, gx * passoX);
        const offset = (y * width + x) * 4;
        assinatura[idx++] = Math.round(
          (dados[offset] * 30 + dados[offset + 1] * 59 + dados[offset + 2] * 11) / 100
        );
      }
    }
    return assinatura;
  }

  function houveMudancaRelevanteAssinatura(anterior, atual, limiar = 7.5) {
    if (!anterior || !atual || anterior.length !== atual.length) return true;
    let soma = 0;
    for (let i = 0; i < atual.length; i++) {
      soma += Math.abs(atual[i] - anterior[i]);
    }
    return soma / atual.length >= limiar;
  }

  function atualizarEstadoCaptura(patch) {
    estadoCaptura = { ...estadoCaptura, ...patch };
    ouvintesCaptura.forEach((fn) => {
      try {
        fn({ ...estadoCaptura });
      } catch (_) {
        // Isola ouvintes
      }
    });
  }

  function registrarOuvinteCapturaTelaPWA(fn) {
    if (typeof fn !== 'function') return () => {};
    ouvintesCaptura.add(fn);
    return () => ouvintesCaptura.delete(fn);
  }

  function obterEstadoCapturaTelaPWA() {
    const sup = verificarSuporteCapturaTelaPWA();
    return {
      ...estadoCaptura,
      suportado: sup.suportaDisplayMedia,
      ocrNativoSuportado: sup.suportaTextDetector,
      motivoLimitacao: sup.motivoLimitacao
    };
  }

  function pararCapturaTelaPWA(motivo) {
    if (timerAnalise) {
      clearInterval(timerAnalise);
      timerAnalise = null;
    }
    if (streamAtivo) {
      try {
        streamAtivo.getTracks().forEach((t) => t.stop());
      } catch (_) {
        // Ignora se já encerrada
      }
      streamAtivo = null;
    }
    if (videoElement) {
      try {
        videoElement.srcObject = null;
      } catch (_) {
        // Ignora
      }
      videoElement = null;
    }
    canvasElement = null;
    assinaturaFrameAnterior = null;
    processandoFrame = false;

    atualizarEstadoCaptura({
      ativo: false,
      status: 'inativa',
      mensagem: motivo || 'Compartilhamento de tela encerrado.'
    });
  }

  async function analisarFrameAtualLocal(onOfertaDetectada) {
    if (!streamAtivo || !videoElement || processandoFrame) return;
    if (!videoElement.videoWidth || !videoElement.videoHeight) return;

    processandoFrame = true;
    try {
      const largura = Math.min(720, videoElement.videoWidth);
      const escala = largura / videoElement.videoWidth;
      const altura = Math.max(120, Math.round(videoElement.videoHeight * escala));

      if (!canvasElement && typeof document !== 'undefined') {
        canvasElement = document.createElement('canvas');
      }
      if (!canvasElement) return;
      canvasElement.width = largura;
      canvasElement.height = altura;

      const ctx2d = canvasElement.getContext('2d', { willReadFrequently: true });
      if (!ctx2d) return;
      ctx2d.drawImage(videoElement, 0, 0, largura, altura);

      const assinatura = calcularAssinaturaLuminanciaCanvas(ctx2d, largura, altura);
      if (!houveMudancaRelevanteAssinatura(assinaturaFrameAnterior, assinatura)) {
        atualizarEstadoCaptura({
          framesIgnoradosSemMudanca: estadoCaptura.framesIgnoradosSemMudanca + 1
        });
        return;
      }
      assinaturaFrameAnterior = assinatura;

      if (typeof window === 'undefined' || typeof window.TextDetector !== 'function') {
        atualizarEstadoCaptura({
          framesAnalisados: estadoCaptura.framesAnalisados + 1,
          status: 'sem_ocr_nativo',
          mensagem:
            'Tela compartilhada localmente. Este navegador não possui OCR nativo (TextDetector); use o campo de texto abaixo ou o Android Companion para OCR automático.'
        });
        return;
      }

      const detector = new window.TextDetector();
      const blocos = await detector.detect(canvasElement);
      const texto = Array.isArray(blocos)
        ? blocos.map((b) => String(b.rawValue || '').trim()).filter(Boolean).join('\n')
        : '';

      const analisada = interpretarTextoOfertaOCR(texto);
      atualizarEstadoCaptura({ framesAnalisados: estadoCaptura.framesAnalisados + 1 });

      if (analisada.ehOfertaProvavel) {
        const agora = Date.now();
        if (
          analisada.fingerprint === ultimaFingerprintEmitida &&
          agora - ultimoTimestampEmitido < 20_000
        ) {
          return;
        }
        ultimaFingerprintEmitida = analisada.fingerprint;
        ultimoTimestampEmitido = agora;
        atualizarEstadoCaptura({
          status: analisada.pendencias.length > 0 ? 'dados_incompletos' : 'oferta_identificada',
          ultimaOferta: analisada,
          mensagem:
            analisada.pendencias.length > 0
              ? 'Oferta detectada com campos para conferir antes de calcular.'
              : 'Oferta identificada localmente! Confira os valores no simulador.'
        });
        if (typeof onOfertaDetectada === 'function') {
          onOfertaDetectada(analisada);
        }
      }
    } catch (_) {
      atualizarEstadoCaptura({
        status: 'erro',
        mensagem: 'Não foi possível ler este quadro localmente. A captura continua segura.'
      });
    } finally {
      processandoFrame = false;
    }
  }

  /**
   * Inicia o compartilhamento oficial do navegador (getDisplayMedia) sob clique explícito.
   */
  async function iniciarCapturaTelaPWA({ intervaloMs = 2500, onOfertaDetectada } = {}) {
    const sup = verificarSuporteCapturaTelaPWA();
    if (!sup.suportaDisplayMedia) {
      atualizarEstadoCaptura({
        suportado: false,
        ativo: false,
        status: 'erro',
        mensagem: sup.motivoLimitacao
      });
      return { ok: false, erro: sup.motivoLimitacao };
    }

    pararCapturaTelaPWA();

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 2, max: 5 } },
        audio: false
      });

      streamAtivo = stream;
      ultimaFingerprintEmitida = '';
      ultimoTimestampEmitido = 0;
      assinaturaFrameAnterior = null;

      const faixaVideo = stream.getVideoTracks()[0];
      if (faixaVideo) {
        faixaVideo.addEventListener('ended', () => {
          pararCapturaTelaPWA('Compartilhamento encerrado pelo navegador.');
        });
      }

      if (typeof document !== 'undefined') {
        videoElement = document.createElement('video');
        videoElement.muted = true;
        videoElement.playsInline = true;
        videoElement.srcObject = stream;
        await videoElement.play().catch(() => {});
      }

      const ciclo = Math.max(1500, Math.min(10_000, Number(intervaloMs) || 2500));
      atualizarEstadoCaptura({
        suportado: true,
        ocrNativoSuportado: sup.suportaTextDetector,
        ativo: true,
        status: sup.suportaTextDetector ? 'ativa' : 'sem_ocr_nativo',
        framesAnalisados: 0,
        framesIgnoradosSemMudanca: 0,
        mensagem: sup.suportaTextDetector
          ? 'Compartilhamento ativo (processamento 100% local). Exiba uma oferta na janela selecionada.'
          : 'Compartilhamento ativo (local). OCR nativo indisponível neste navegador — use o leitor de texto abaixo ou o Android Companion.'
      });

      timerAnalise = setInterval(() => {
        analisarFrameAtualLocal(onOfertaDetectada);
      }, ciclo);

      return { ok: true, ocrNativoSuportado: sup.suportaTextDetector };
    } catch (erro) {
      const cancelado = erro && (erro.name === 'NotAllowedError' || erro.name === 'AbortError');
      const msg = cancelado
        ? 'Compartilhamento de tela cancelado pelo usuário.'
        : 'Não foi possível iniciar o compartilhamento de tela neste navegador.';
      atualizarEstadoCaptura({
        ativo: false,
        status: 'inativa',
        mensagem: msg
      });
      return { ok: false, erro: msg };
    }
  }

  const ScreenShareCapture = {
    verificarSuporteCapturaTelaPWA,
    interpretarTextoOfertaOCR,
    houveMudancaRelevanteAssinatura,
    registrarOuvinteCapturaTelaPWA,
    obterEstadoCapturaTelaPWA,
    iniciarCapturaTelaPWA,
    pararCapturaTelaPWA
  };

  if (root) {
    root.ScreenShareCapture = ScreenShareCapture;
    Object.assign(root, ScreenShareCapture);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ScreenShareCapture;
  }
})(typeof window !== 'undefined' ? window : globalThis);

/* ==========================================================================
   SRC/DOMAIN/MAPS.JS — REGISTRO GEOGRÁFICO, ANÁLISE POR REGIÃO E ADAPTADOR DE MAPA
   ========================================================================== */

(function (root) {
  /**
   * Provedor padrão 100% offline (SVG) — mantém o app funcional mesmo sem API de mapas.
   * Permite substituição futura via registrarProvedorMapa(adapter) (ex.: Leaflet/OSM).
   */
  const OfflineSVGMapProvider = {
    id: 'offline_svg',
    nome: 'Mapa Vetorial Offline (Local)',
    requerRede: false,
    renderizar(registros, opcoes = {}) {
      const lista = Array.isArray(registros) ? registros : [];
      const esc = typeof escaparHTML === 'function' ? escaparHTML : (s) => String(s || '');
      const comCoords = lista.filter(
        (r) =>
          Number.isFinite(Number(r.latOrigem)) &&
          Number.isFinite(Number(r.lngOrigem))
      );

      if (lista.length === 0) {
        return `
          <div class="bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-4 text-center text-xs text-slate-500">
            Nenhum registro geográfico de origem/destino cadastrado. Os dados só são registrados mediante sua ação ou consentimento explícito.
          </div>
        `;
      }

      if (comCoords.length === 0) {
        // Renderiza resumo regional em barras SVG baseado apenas em regiões textuais registradas
        const analise = analisarDesempenhoPorRegiao(lista);
        const top = analise.regioes.slice(0, 5);
        const maxQtd = Math.max(1, ...top.map((t) => t.qtdRegistros));
        const rows = top
          .map((item, idx) => {
            const y = 16 + idx * 28;
            const w = Math.max(12, (item.qtdRegistros / maxQtd) * 180);
            return `
              <text x="6" y="${y + 12}" font-size="10" font-weight="700" fill="#1E293B">${esc(item.regiao.slice(0, 18))}</text>
              <rect x="116" y="${y}" width="180" height="16" rx="4" fill="#F1F5F9" />
              <rect x="116" y="${y}" width="${w.toFixed(1)}" height="16" rx="4" fill="#0A2623" />
              <text x="302" y="${y + 12}" font-size="9.5" font-weight="700" fill="#0F172A">${item.qtdRegistros}x</text>
            `;
          })
          .join('');
        return `
          <svg viewBox="0 0 360 ${Math.max(70, 24 + top.length * 28)}" class="w-full h-auto" role="img" aria-label="Distribuição de registros por região">
            ${rows}
          </svg>
          <p class="text-[10px] text-slate-500 mt-1">Visualização baseada apenas nas regiões registradas manualmente ou com GPS autorizado.</p>
        `;
      }

      const lats = comCoords.map((r) => Number(r.latOrigem));
      const lngs = comCoords.map((r) => Number(r.lngOrigem));
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const minLng = Math.min(...lngs);
      const maxLng = Math.max(...lngs);
      const spanLat = Math.max(0.002, maxLat - minLat);
      const spanLng = Math.max(0.002, maxLng - minLng);

      const W = 360;
      const H = 180;
      const pad = 26;

      const pontosSvg = comCoords
        .map((r) => {
          const x = pad + ((Number(r.lngOrigem) - minLng) / spanLng) * (W - pad * 2);
          const y = H - pad - ((Number(r.latOrigem) - minLat) / spanLat) * (H - pad * 2);
          const positivo = Number(r.lucroLiquido || 0) >= 0;
          const cor = positivo ? '#16A34A' : '#DC2626';
          return `
            <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${cor}" opacity="0.85" stroke="#FFFFFF" stroke-width="1.5">
              <title>${esc(r.regiaoOrigem)} → ${esc(r.regiaoDestino)}</title>
            </circle>
          `;
        })
        .join('');

      return `
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto bg-slate-50 rounded-2xl border border-slate-200" role="img" aria-label="Mapa offline de pontos de origem registrados">
          <rect x="0" y="0" width="${W}" height="${H}" fill="#F8FAFC" />
          <line x1="${pad}" y1="${H / 2}" x2="${W - pad}" y2="${H / 2}" stroke="#E2E8F0" stroke-dasharray="3 3" />
          <line x1="${W / 2}" y1="${pad}" x2="${W / 2}" y2="${H - pad}" stroke="#E2E8F0" stroke-dasharray="3 3" />
          ${pontosSvg}
          <text x="${pad}" y="${H - 8}" font-size="9" fill="#64748B">Lat ${minLat.toFixed(3)}..${maxLat.toFixed(3)} • Lng ${minLng.toFixed(3)}..${maxLng.toFixed(3)} (${opcoes.titulo || 'Pontos autorizados'})</text>
        </svg>
      `;
    }
  };

  let provedorMapaAtivo = OfflineSVGMapProvider;

  function registrarProvedorMapa(adapter) {
    if (adapter && typeof adapter.renderizar === 'function' && adapter.id) {
      provedorMapaAtivo = adapter;
      return { ok: true, id: adapter.id };
    }
    return { ok: false, erro: 'Adaptador de mapa inválido (deve implementar id e renderizar()).' };
  }

  function obterProvedorMapaAtivo() {
    return provedorMapaAtivo;
  }

  /**
   * Valida e cria registro geográfico explícito (sem inferir demanda externa).
   */
  function validarECriarRegistroLocalizacao(entrada = {}) {
    const erros = [];
    const regiaoOrigem = String(entrada.regiaoOrigem || '').trim().slice(0, 80);
    const regiaoDestino = String(entrada.regiaoDestino || '').trim().slice(0, 80);
    if (!regiaoOrigem) erros.push('Informe a região ou bairro de origem.');
    if (!regiaoDestino) erros.push('Informe a região ou bairro de destino.');

    const parseCoord = (raw, min, max, nome) => {
      if (raw === null || raw === undefined || String(raw).trim() === '') return null;
      const n = Number(String(raw).replace(',', '.'));
      if (!Number.isFinite(n) || n < min || n > max) {
        erros.push(`${nome} fora da faixa geográfica válida (${min} a ${max}).`);
        return null;
      }
      return Number(n.toFixed(6));
    };

    const latOrigem = parseCoord(entrada.latOrigem, -90, 90, 'Latitude de origem');
    const lngOrigem = parseCoord(entrada.lngOrigem, -180, 180, 'Longitude de origem');
    const latDestino = parseCoord(entrada.latDestino, -90, 90, 'Latitude de destino');
    const lngDestino = parseCoord(entrada.lngDestino, -180, 180, 'Longitude de destino');

    const dataBruta =
      entrada.data !== undefined && entrada.data !== null ? String(entrada.data).trim() : '';
    const validarDataGeo = (s) => {
      if (typeof validarDataYYYYMMDD === 'function') return validarDataYYYYMMDD(s);
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
      if (!m) return false;
      const a = Number(m[1]), mes = Number(m[2]), d = Number(m[3]);
      const dt = new Date(a, mes - 1, d);
      return dt.getFullYear() === a && dt.getMonth() === mes - 1 && dt.getDate() === d;
    };
    if (dataBruta && !validarDataGeo(dataBruta)) {
      erros.push('Data do registro geográfico inválida no calendário (use AAAA-MM-DD real).');
    }

    const valor = Number(entrada.valor || 0);
    const lucroLiquido = Number(entrada.lucroLiquido || 0);
    const distanciaKm = Number(entrada.distanciaKm || 0);

    if (erros.length > 0) return { ok: false, erros };

    const agora = new Date().toISOString();
    return {
      ok: true,
      dados: {
        id:
          entrada.id ||
          (typeof gerarIdDominio === 'function' ? gerarIdDominio('geo') : `geo_${Date.now()}`),
        corridaId: entrada.corridaId || null,
        data:
          dataBruta && validarDataGeo(dataBruta)
            ? dataBruta
            : typeof dataHojeLocalYYYYMMDD === 'function'
            ? dataHojeLocalYYYYMMDD()
            : agora.slice(0, 10),
        plataforma: ['Uber', '99', 'InDrive', 'Particular'].includes(entrada.plataforma)
          ? entrada.plataforma
          : 'Uber',
        regiaoOrigem,
        regiaoDestino,
        latOrigem,
        lngOrigem,
        latDestino,
        lngDestino,
        valor: Number.isFinite(valor) ? Number(valor.toFixed(2)) : 0,
        lucroLiquido: Number.isFinite(lucroLiquido) ? Number(lucroLiquido.toFixed(2)) : 0,
        distanciaKm: Number.isFinite(distanciaKm) ? Number(distanciaKm.toFixed(2)) : 0,
        capturadoPorGPS: Boolean(entrada.capturadoPorGPS),
        criadoEmISO: entrada.criadoEmISO || agora
      }
    };
  }

  /**
   * Analisa desempenho exclusivamente sobre regiões efetivamente registradas pelo motorista.
   * Nunca inventa demanda ou preços externos sem fonte verificável.
   */
  function analisarDesempenhoPorRegiao(registros) {
    const lista = Array.isArray(registros) ? registros.filter(Boolean) : [];
    const mapaRegioes = new Map();
    const mapaRotas = new Map();

    for (const r of lista) {
      const reg = String(r.regiaoOrigem || 'Sem região').trim();
      if (!mapaRegioes.has(reg)) {
        mapaRegioes.set(reg, {
          regiao: reg,
          qtdRegistros: 0,
          faturamentoCents: 0,
          lucroCents: 0,
          distanciaTotalKm: 0
        });
      }
      const g = mapaRegioes.get(reg);
      g.qtdRegistros += 1;
      g.faturamentoCents +=
        typeof paraCentavosSeguro === 'function'
          ? paraCentavosSeguro(r.valor, 0)
          : Math.round((Number(r.valor) || 0) * 100);
      g.lucroCents +=
        typeof paraCentavosSeguro === 'function'
          ? paraCentavosSeguro(r.lucroLiquido, 0)
          : Math.round((Number(r.lucroLiquido) || 0) * 100);
      g.distanciaTotalKm += Number(r.distanciaKm) || 0;

      const rotaKey = `${r.regiaoOrigem} → ${r.regiaoDestino}`;
      if (!mapaRotas.has(rotaKey)) {
        mapaRotas.set(rotaKey, { rota: rotaKey, qtd: 0, lucroCents: 0 });
      }
      const rt = mapaRotas.get(rotaKey);
      rt.qtd += 1;
      rt.lucroCents +=
        typeof paraCentavosSeguro === 'function'
          ? paraCentavosSeguro(r.lucroLiquido, 0)
          : Math.round((Number(r.lucroLiquido) || 0) * 100);
    }

    const toReais = (c) => (typeof deCentavos === 'function' ? deCentavos(c) : c / 100);

    const regioes = Array.from(mapaRegioes.values())
      .map((g) => ({
        regiao: g.regiao,
        qtdRegistros: g.qtdRegistros,
        faturamentoTotal: toReais(g.faturamentoCents),
        lucroTotal: toReais(g.lucroCents),
        mediaLucro: toReais(Math.round(g.lucroCents / g.qtdRegistros)),
        distanciaTotalKm: Number(g.distanciaTotalKm.toFixed(1))
      }))
      .sort((a, b) => b.lucroTotal - a.lucroTotal || b.qtdRegistros - a.qtdRegistros);

    const rotasFrequentes = Array.from(mapaRotas.values())
      .map((rt) => ({
        rota: rt.rota,
        qtd: rt.qtd,
        lucroTotal: toReais(rt.lucroCents)
      }))
      .sort((a, b) => b.qtd - a.qtd || b.lucroTotal - a.lucroTotal)
      .slice(0, 6);

    return {
      totalRegistros: lista.length,
      regioes,
      rotasFrequentes,
      avisoTransparencia:
        'Análise calculada exclusivamente a partir dos seus registros salvos. Não estima demanda em tempo real de terceiros.'
    };
  }

  /**
   * Solicita coordenadas via Geolocation API somente quando houver consentimento explícito.
   */
  function capturarPosicaoAtualComConsentimento(consentimentoAtivo) {
    if (!consentimentoAtivo) {
      return Promise.resolve({
        ok: false,
        erro: 'Ative o consentimento de geolocalização antes de capturar sua posição atual.'
      });
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return Promise.resolve({
        ok: false,
        erro: 'Geolocalização indisponível neste navegador/dispositivo.'
      });
    }
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            ok: true,
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            precisaoMetros: Math.round(pos.coords.accuracy || 0)
          });
        },
        (err) => {
          resolve({
            ok: false,
            erro: `Não foi possível obter localização (${err.message || 'permissão negada'}).`
          });
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
      );
    });
  }

  const MapsDomain = {
    OfflineSVGMapProvider,
    registrarProvedorMapa,
    obterProvedorMapaAtivo,
    validarECriarRegistroLocalizacao,
    analisarDesempenhoPorRegiao,
    capturarPosicaoAtualComConsentimento
  };

  if (root) {
    root.MapsDomain = MapsDomain;
    Object.assign(root, MapsDomain);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MapsDomain;
  }
})(typeof window !== 'undefined' ? window : globalThis);

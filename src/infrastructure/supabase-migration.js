/* ==========================================================================
   SRC/INFRASTRUCTURE/SUPABASE-MIGRATION.JS — MIGRAÇÃO CONTROLADA LOCAL -> CLOUD
   Requisitos B7:
     1. Backup local automático antes da migração.
     2. Validação estrita de integridade do pacote (v1/v2/v3).
     3. Exigência de autenticação Supabase confirmada (jamais auto-migra por e-mail!).
     4. Resumo transparente do que será importado.
     5. Autorização explícita obrigatória do motorista.
     6. Preservação de IDs originais + proteção contra duplicação em reimportações.
     7. Verificação de contagens remotas após persistência.
     8. Dados locais jamais são apagados em caso de falha.
   ========================================================================== */

(function (root) {
  const PREFIXO_BACKUP_PRE_CLOUD = 'compensa_rodar_pre_cloud_backup_v1';
  const PREFIXO_MIGRACAO_REGISTRO = 'compensa_rodar_cloud_migration_log_v1';

  function centsSeguro(v) {
    if (typeof paraCentavos === 'function') {
      const c = paraCentavos(v);
      return c !== null ? c : 0;
    }
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 100) : 0;
  }

  /**
   * Mapeia o pacote normalizado v3 para linhas tipadas do schema PostgreSQL
   * (dinheiro 100% em centavos inteiros BIGINT, preservando IDs locais).
   */
  function mapearPacoteLocalParaLinhasSupabase(dadosV3, supabaseUserId) {
    const uid = String(supabaseUserId);
    const agora = new Date().toISOString();

    const veiculosOrig =
      Array.isArray(dadosV3.veiculos) && dadosV3.veiculos.length > 0
        ? dadosV3.veiculos
        : [
            {
              id: 'veh_principal',
              ...(dadosV3.configVeiculo || {}),
              modelo: (dadosV3.configVeiculo && dadosV3.configVeiculo.modelo) || 'Veículo Principal'
            }
          ];

    const vehicles = veiculosOrig.map((v) => ({
      user_id: uid,
      id: String(v.id || 'veh_principal'),
      model: String(v.modelo || 'Veículo Principal').slice(0, 80),
      plate: String(v.placa || '').slice(0, 12),
      model_year: Number.isInteger(Number(v.ano)) ? Number(v.ano) : null,
      default_fuel_type: ['Gasolina', 'Etanol', 'GNV', 'Diesel', 'Elétrico'].includes(
        v.combustivelPadrao
      )
        ? v.combustivelPadrao
        : 'Gasolina',
      fuel_price_cents: Math.max(0, centsSeguro(v.precoCombustivel ?? 5.89)),
      avg_consumption_km_l: Math.max(0.1, Number(v.consumoMedio) || 11.5),
      maintenance_reserve_cents_per_km: Math.max(0, centsSeguro(v.reservaManutencaoKm ?? 0.18)),
      tires_reserve_cents_per_km: Math.max(0, centsSeguro(v.reservaPneusKm ?? 0.07)),
      depreciation_cents_per_km: Math.max(0, centsSeguro(v.depreciacaoKm ?? 0)),
      daily_km_goal: Math.max(1, Number(v.metaKmDiaria) || 200),
      min_profit_cents_per_km: Math.max(1, centsSeguro(v.metaLucroKm ?? 1.5)),
      min_profit_cents_per_hour: Math.max(1, centsSeguro(v.metaLucroHora ?? 35)),
      current_odometer_km: Math.max(0, Number(v.hodometroAtualKm) || 0),
      is_active: v.ativo !== false,
      schema_version: 3,
      client_updated_at: v.atualizadoEmISO || agora,
      deleted_at: null
    }));

    const vehIds = new Set(vehicles.map((v) => v.id));
    const defaultVehId = vehicles[0].id;
    const garantirVeh = (vid) => (vid && vehIds.has(String(vid)) ? String(vid) : defaultVehId);

    const fixed_expenses = (Array.isArray(dadosV3.despesasFixas) ? dadosV3.despesasFixas : []).map(
      (d) => ({
        user_id: uid,
        id: String(d.id),
        title: String(d.titulo || 'Despesa fixa').slice(0, 100),
        category: String(d.categoria || 'Outros').slice(0, 40),
        monthly_amount_cents: Math.max(0, centsSeguro(d.valorMensal)),
        schema_version: 3,
        client_updated_at: d.atualizadoEmISO || agora,
        deleted_at: null
      })
    );

    const rides = (Array.isArray(dadosV3.corridas) ? dadosV3.corridas : []).map((c) => {
      const real = c.realizado || null;
      const cancel = c.cancelamento || null;
      return {
        user_id: uid,
        id: String(c.id),
        vehicle_id: garantirVeh(c.veiculoId),
        platform: ['Uber', '99', 'InDrive', 'Particular'].includes(c.plataforma)
          ? c.plataforma
          : 'Uber',
        status: ['ofertada', 'aceita', 'recusada', 'concluida', 'cancelada'].includes(c.status)
          ? c.status
          : 'aceita',
        source: c.origem || (c.migradoDeLegado ? 'migracao_legada' : 'manual'),
        occurred_at: c.dataHoraISO || agora,
        concluded_at: real && real.concluidaEmISO ? real.concluidaEmISO : null,
        pending_confirmation: Boolean(c.pendenteConfirmacao),
        migrated_from_legacy: Boolean(c.migradoDeLegado),
        received_amount_cents: real ? centsSeguro(real.valorRecebido) : null,
        platform_fee_cents: real ? centsSeguro(real.taxaDescontada) : null,
        net_revenue_cents: real ? centsSeguro(real.receitaLiquida) : null,
        realized_distance_km: real && Number(real.distanciaPercorrida) > 0 ? Number(real.distanciaPercorrida) : null,
        realized_duration_min: real && Number(real.tempoUtilizadoMin) > 0 ? Number(real.tempoUtilizadoMin) : null,
        allocated_fuel_cost_cents: real ? centsSeguro(real.custoCombustivel) : null,
        allocated_maintenance_cost_cents: real ? centsSeguro(real.custoManutencao) : null,
        allocated_tires_cost_cents: real ? centsSeguro(real.custoPneus) : null,
        allocated_depreciation_cost_cents: real ? centsSeguro(real.custoDepreciacao || 0) : null,
        allocated_fixed_cost_cents: real ? centsSeguro(real.rateioCustoFixo) : null,
        allocated_total_cost_cents: real ? centsSeguro(real.custoTotal) : null,
        realized_net_profit_cents: real ? centsSeguro(real.lucroLiquido) : null,
        cancellation_cost_cents: cancel ? centsSeguro(cancel.custoCancelamento) : null,
        estimate_snapshot: c.estimativa || null,
        realized_snapshot: real || null,
        cancellation_snapshot: cancel || null,
        notes: String((real && real.observacoes) || (cancel && cancel.motivo) || '').slice(0, 300),
        schema_version: 3,
        client_updated_at: c.atualizadoEmISO || c.dataHoraISO || agora,
        deleted_at: null
      };
    });

    const rideIds = new Set(rides.map((r) => r.id));

    const offers = (Array.isArray(dadosV3.ofertas) ? dadosV3.ofertas : []).map((o) => ({
      user_id: uid,
      id: String(o.id),
      ride_id: o.corridaId && rideIds.has(String(o.corridaId)) ? String(o.corridaId) : null,
      vehicle_id: garantirVeh(o.veiculoId),
      platform: ['Uber', '99', 'InDrive', 'Particular'].includes(o.plataforma) ? o.plataforma : 'Uber',
      source: o.origem || 'manual',
      status: ['ofertada', 'aceita', 'recusada', 'concluida', 'cancelada'].includes(o.status)
        ? o.status
        : 'ofertada',
      offered_amount_cents: Math.max(1, o.valorCentavos || centsSeguro(o.valorInformado)),
      total_distance_km: Math.max(0, Number(o.distanciaTotalKm) || 0),
      total_duration_min: Math.max(0, Number(o.tempoTotalMin) || 0),
      verdict: String(o.veredito || 'aguardando'),
      estimated_profit_cents: centsSeguro(o.lucroEstimado || 0),
      origin_region: String(o.regiaoOrigem || '').slice(0, 80),
      destination_region: String(o.regiaoDestino || '').slice(0, 80),
      notes: String(o.observacoes || '').slice(0, 200),
      schema_version: 3,
      client_updated_at: o.atualizadoEmISO || o.criadoEmISO || agora,
      deleted_at: null
    }));

    const fuel_entries = (Array.isArray(dadosV3.abastecimentos) ? dadosV3.abastecimentos : []).map(
      (a) => ({
        user_id: uid,
        id: String(a.id),
        vehicle_id: garantirVeh(a.veiculoId),
        entry_date: String(a.data),
        station_name: String(a.posto || 'Posto não informado').slice(0, 80),
        fuel_type: ['Gasolina', 'Etanol', 'GNV', 'Diesel', 'Elétrico'].includes(a.combustivel)
          ? a.combustivel
          : 'Gasolina',
        liters: Math.max(0.001, Number(a.litros) || 1),
        price_per_liter: Math.max(0.001, Number(a.precoPorLitro) || 1),
        total_amount_cents: Math.max(1, a.valorTotalCentavos || centsSeguro(a.valorTotal)),
        odometer_km: Math.max(0, Number(a.hodometroKm) || 0),
        full_tank: Boolean(a.tanqueCheio),
        notes: String(a.observacoes || '').slice(0, 140),
        schema_version: 3,
        client_updated_at: a.atualizadoEmISO || a.criadoEmISO || agora,
        deleted_at: null
      })
    );

    const maintenance_entries = (Array.isArray(dadosV3.manutencoes) ? dadosV3.manutencoes : []).map(
      (m) => ({
        user_id: uid,
        id: String(m.id),
        vehicle_id: garantirVeh(m.veiculoId),
        category: m.categoria || 'outros',
        entry_date: String(m.data),
        odometer_km: Math.max(0, Number(m.hodometroKm) || 0),
        description: String(m.descricao || 'Serviço').slice(0, 120),
        amount_cents: Math.max(0, m.valorCentavos !== undefined ? m.valorCentavos : centsSeguro(m.valor)),
        next_due_date: m.proximaRevisaoData || null,
        next_due_odometer_km: m.proximaRevisaoKm ? Number(m.proximaRevisaoKm) : null,
        workshop_name: String(m.oficina || '').slice(0, 80),
        schema_version: 3,
        client_updated_at: m.atualizadoEmISO || m.criadoEmISO || agora,
        deleted_at: null
      })
    );

    const cashflow_entries = (Array.isArray(dadosV3.lancamentosCaixa) ? dadosV3.lancamentosCaixa : []).map(
      (l) => ({
        user_id: uid,
        id: String(l.id),
        vehicle_id: garantirVeh(l.veiculoId),
        entry_date: String(l.data),
        occurred_at: l.dataHoraISO || agora,
        entry_type: l.tipo === 'receita' ? 'receita' : 'despesa',
        scope: l.escopo === 'pessoal' ? 'pessoal' : 'operacional',
        category: String(l.categoria || 'outros').slice(0, 40),
        title: String(l.titulo || 'Lançamento').slice(0, 100),
        amount_cents: Math.max(1, l.valorCentavos || centsSeguro(l.valor)),
        recurrence: ['unica', 'diaria', 'semanal', 'mensal', 'anual'].includes(l.recorrencia)
          ? l.recorrencia
          : 'unica',
        accounting_origin: l.origemContabil || 'manual',
        origin_id: l.origemId ? String(l.origemId) : null,
        notes: String(l.observacoes || '').slice(0, 140),
        schema_version: 3,
        client_updated_at: l.atualizadoEmISO || l.criadoEmISO || agora,
        deleted_at: null
      })
    );

    const metasObj = dadosV3.metasPlanejamento || {};
    const financial_goals = ['diaria', 'semanal', 'mensal']
      .filter((h) => metasObj[h] && typeof metasObj[h] === 'object')
      .map((h) => ({
        user_id: uid,
        horizon: h,
        active: metasObj[h].ativa !== false,
        revenue_goal_cents: Math.max(0, centsSeguro(metasObj[h].faturamento || 0)),
        profit_goal_cents: Math.max(0, centsSeguro(metasObj[h].lucro || 0)),
        hours_goal: Math.max(0, Number(metasObj[h].horas) || 0),
        km_goal: Math.max(0, Number(metasObj[h].km) || 0),
        savings_goal_cents: Math.max(0, centsSeguro(metasObj[h].economia || 0)),
        schema_version: 3,
        client_updated_at: agora
      }));

    const location_entries = (Array.isArray(dadosV3.localizacoes) ? dadosV3.localizacoes : []).map(
      (g) => ({
        user_id: uid,
        id: String(g.id),
        ride_id: g.corridaId && rideIds.has(String(g.corridaId)) ? String(g.corridaId) : null,
        entry_date: String(g.data),
        platform: ['Uber', '99', 'InDrive', 'Particular'].includes(g.plataforma) ? g.plataforma : 'Uber',
        origin_region: String(g.regiaoOrigem || '').slice(0, 80),
        destination_region: String(g.regiaoDestino || '').slice(0, 80),
        origin_lat: g.latOrigem !== null && g.latOrigem !== undefined ? Number(g.latOrigem) : null,
        origin_lng: g.lngOrigem !== null && g.lngOrigem !== undefined ? Number(g.lngOrigem) : null,
        dest_lat: g.latDestino !== null && g.latDestino !== undefined ? Number(g.latDestino) : null,
        dest_lng: g.lngDestino !== null && g.lngDestino !== undefined ? Number(g.lngDestino) : null,
        fare_cents: centsSeguro(g.valor || 0),
        net_profit_cents: centsSeguro(g.lucroLiquido || 0),
        distance_km: Math.max(0, Number(g.distanciaKm) || 0),
        captured_via_gps: Boolean(g.capturadoPorGPS),
        schema_version: 3,
        client_updated_at: g.criadoEmISO || agora,
        deleted_at: null
      })
    );

    const cfgRateio = dadosV3.configRateio || {};
    const cfgV3 = dadosV3.configPlataformaV3 || {};
    const prefs = dadosV3.preferencias || {};
    const user_settings = [
      {
        user_id: uid,
        active_vehicle_id: garantirVeh(dadosV3.veiculoAtivoId),
        default_platform: prefs.plataformaPadrao || 'Uber',
        platform_configs: dadosV3.configPlataformas || {},
        allocation_model: ['diario', 'por_km', 'por_hora'].includes(cfgRateio.modelo)
          ? cfgRateio.modelo
          : 'diario',
        work_days_per_month: Math.min(31, Math.max(1, Number(cfgRateio.diasTrabalhadosMes) || 25)),
        estimated_monthly_km: Math.max(1, Number(cfgRateio.kmMensalEstimado) || 5000),
        estimated_monthly_hours: Math.max(1, Number(cfgRateio.horasMensaisEstimadas) || 200),
        geolocation_consent: Boolean(cfgV3.consentimentoGeolocalizacao),
        external_ai_consent: Boolean(cfgV3.consentimentoIAExterna),
        onboarding_completed: Boolean(cfgV3.onboardingConcluido),
        last_local_backup_at: prefs.ultimoBackupISO || null,
        schema_version: 3
      }
    ];

    const audit_logs = (Array.isArray(dadosV3.auditoria) ? dadosV3.auditoria : [])
      .slice(0, 200)
      .map((a) => ({
        user_id: uid,
        id: String(a.id),
        occurred_at: a.timestampISO || agora,
        entity_type: String(a.entidade || 'sistema').slice(0, 40),
        entity_id: String(a.entidadeId || '').slice(0, 80),
        action: String(a.acao || 'atualizar').slice(0, 40),
        source: String(a.origem || 'migracao_legada'),
        summary: String(a.resumo || '').slice(0, 200),
        before_state: a.antes || null,
        after_state: a.depois || null
      }));

    return {
      vehicles,
      user_settings,
      fixed_expenses,
      rides,
      offers,
      fuel_entries,
      maintenance_entries,
      cashflow_entries,
      financial_goals,
      location_entries,
      audit_logs
    };
  }

  /**
   * Etapa 1 da migração controlada: exige Supabase autenticado, valida pacote (v1/v2/v3),
   * salva backup local pré-migração e devolve resumo explícito aguardando autorização do usuário.
   */
  function prepararPlanoMigracaoLocalParaSupabase({
    localUserId,
    supabaseSession,
    backupExterno = null
  } = {}) {
    if (!supabaseSession || !supabaseSession.user || !supabaseSession.user.id) {
      return {
        ok: false,
        erro: 'Autenticação Supabase confirmada é obrigatória antes de preparar a migração.'
      };
    }

    let pacoteV3 = null;
    let versaoOrigem = 3;

    if (backupExterno) {
      let obj = backupExterno;
      if (typeof backupExterno === 'string') {
        try {
          obj = JSON.parse(backupExterno);
        } catch (_) {
          return { ok: false, erro: 'Arquivo de backup JSON inválido.' };
        }
      }
      if (typeof validarBackup === 'function') {
        const val = validarBackup(obj);
        if (!val.valido) {
          return { ok: false, erro: (val.erros || ['Backup inválido.']).join(' ') };
        }
        versaoOrigem = val.versaoOrigem;
        // Mescla normalização v1/v2 com coleções v3 se presentes
        pacoteV3 = {
          app: 'compensa-rodar',
          versaoBackup: versaoOrigem,
          versaoSchema: 3,
          exportadoEmISO: obj.exportadoEmISO || new Date().toISOString(),
          dados: {
            ...val.backupNormalizado.dados,
            ...(versaoOrigem >= 3 && obj.dados ? obj.dados : {})
          }
        };
      } else {
        pacoteV3 = obj;
      }
    } else {
      if (typeof gerarBackupCompletoV3 !== 'function') {
        return { ok: false, erro: 'Módulo de backup local v3 indisponível.' };
      }
      const uidLocal = localUserId || (typeof obterIdUsuarioAtivo === 'function' ? obterIdUsuarioAtivo() : null);
      if (!uidLocal) {
        return { ok: false, erro: 'Nenhum perfil local selecionado para migração.' };
      }
      if (typeof validarIntegridadeDadosUsuario === 'function') {
        const integ = validarIntegridadeDadosUsuario(uidLocal);
        if (!integ.valido) {
          return {
            ok: false,
            erro: `Integridade local comprometida antes da migração: ${integ.problemas.join(' ')}`
          };
        }
      }
      pacoteV3 = gerarBackupCompletoV3(uidLocal);
      versaoOrigem = pacoteV3.versaoBackup || 3;
    }

    // 1. Grava backup local pré-migração imutável de segurança
    const chaveBkp = `${PREFIXO_BACKUP_PRE_CLOUD}::${localUserId || 'externo'}::${Date.now()}`;
    try {
      localStorage.setItem(chaveBkp, JSON.stringify(pacoteV3));
    } catch (_) {
      return {
        ok: false,
        erro: 'Não foi possível criar o backup local de segurança antes da migração.'
      };
    }

    const linhas = mapearPacoteLocalParaLinhasSupabase(pacoteV3.dados, supabaseSession.user.id);
    const resumo = {
      versaoOrigem,
      veiculos: linhas.vehicles.length,
      despesasFixas: linhas.fixed_expenses.length,
      corridas: linhas.rides.length,
      ofertas: linhas.offers.length,
      abastecimentos: linhas.fuel_entries.length,
      manutencoes: linhas.maintenance_entries.length,
      lancamentosCaixa: linhas.cashflow_entries.length,
      metas: linhas.financial_goals.length,
      localizacoes: linhas.location_entries.length,
      auditoria: linhas.audit_logs.length,
      totalRegistros:
        linhas.vehicles.length +
        linhas.fixed_expenses.length +
        linhas.rides.length +
        linhas.offers.length +
        linhas.fuel_entries.length +
        linhas.maintenance_entries.length +
        linhas.cashflow_entries.length +
        linhas.financial_goals.length +
        linhas.location_entries.length
    };

    const planoId = `mig_${supabaseSession.user.id}_${
      typeof calcularChecksumSimples === 'function'
        ? calcularChecksumSimples(pacoteV3.dados)
        : Date.now()
    }`;

    return {
      ok: true,
      planoId,
      autorizado: false,
      localUserId: localUserId || null,
      supabaseUserId: supabaseSession.user.id,
      chaveBackupPreMigracao: chaveBkp,
      backupPreMigracao: pacoteV3,
      resumo,
      linhas
    };
  }

  /**
   * Etapa 2 da migração controlada: executa envio idempotente em ordem de FKs somente
   * mediante autorização explícita, verifica contagens remotas e preserva dados locais em erro.
   */
  async function executarMigracaoLocalParaSupabase({
    plano,
    autorizacaoExplicita = false,
    supabaseSession,
    client
  } = {}) {
    if (!autorizacaoExplicita) {
      return {
        ok: false,
        erro: 'Autorização explícita do motorista é obrigatória para iniciar a importação para o Supabase.'
      };
    }
    if (!plano || !plano.ok || !plano.linhas) {
      return { ok: false, erro: 'Plano de migração inválido ou não preparado.' };
    }
    if (
      !supabaseSession ||
      !supabaseSession.user ||
      supabaseSession.user.id !== plano.supabaseUserId
    ) {
      return {
        ok: false,
        erro: 'Sessão Supabase ausente ou divergente da conta autorizada no plano.'
      };
    }

    const sb =
      client || (typeof obterClienteSupabase === 'function' ? obterClienteSupabase() : null);
    if (!sb) {
      return {
        ok: false,
        erro: 'Cliente Supabase indisponível. Dados locais preservados sem alterações.'
      };
    }

    const uid = supabaseSession.user.id;
    const ordemTabelas = [
      ['vehicles', 'user_id,id'],
      ['user_settings', 'user_id'],
      ['fixed_expenses', 'user_id,id'],
      ['rides', 'user_id,id'],
      ['offers', 'user_id,id'],
      ['fuel_entries', 'user_id,id'],
      ['maintenance_entries', 'user_id,id'],
      ['cashflow_entries', 'user_id,id'],
      ['financial_goals', 'user_id,horizon'],
      ['location_entries', 'user_id,id'],
      ['audit_logs', 'user_id,id']
    ];

    const contagensEnviadas = {};
    const contagensVerificadas = {};

    try {
      // Verifica se este plano exato já foi concluído antes (idempotência de importação repetida)
      const checkPlano = await sb
        .from('sync_mutations')
        .select('mutation_id, status')
        .eq('mutation_id', plano.planoId)
        .maybeSingle();

      if (checkPlano.error) {
        throw new Error(checkPlano.error.message || 'Erro ao verificar idempotência da migração.');
      }

      const jaImportadoAntes = Boolean(checkPlano.data && checkPlano.data.mutation_id);

      for (const [tabela, onConflict] of ordemTabelas) {
        const lote = plano.linhas[tabela] || [];
        contagensEnviadas[tabela] = lote.length;
        if (lote.length === 0) {
          contagensVerificadas[tabela] = 0;
          continue;
        }

        const upRes = await sb.from(tabela).upsert(lote, { onConflict });
        if (upRes.error) {
          throw new Error(`Falha ao importar ${tabela}: ${upRes.error.message}`);
        }

        // Verifica persistência remota efetiva
        const verRes = await sb.from(tabela).select('*', { count: 'exact' }).eq('user_id', uid);
        if (verRes.error) {
          throw new Error(`Falha ao verificar contagem remota em ${tabela}: ${verRes.error.message}`);
        }
        const totalRemoto =
          typeof verRes.count === 'number'
            ? verRes.count
            : Array.isArray(verRes.data)
            ? verRes.data.length
            : 0;
        if (totalRemoto < lote.length) {
          throw new Error(
            `Divergência de integridade pós-importação em ${tabela}: enviados ${lote.length}, confirmados ${totalRemoto}.`
          );
        }
        contagensVerificadas[tabela] = totalRemoto;
      }

      if (!jaImportadoAntes) {
        const regRes = await sb.from('sync_mutations').insert({
          user_id: uid,
          mutation_id: plano.planoId,
          entity_type: 'migration_package',
          entity_id: plano.planoId,
          operation: 'import',
          payload_hash:
            typeof hashPayloadDeterministico === 'function'
              ? hashPayloadDeterministico(plano.resumo)
              : 'mig',
          status: 'applied'
        });
        if (regRes.error) {
          throw new Error(regRes.error.message || 'Falha ao registrar conclusão da migração.');
        }
      }

      const registroConclusao = {
        planoId: plano.planoId,
        supabaseUserId: uid,
        localUserId: plano.localUserId,
        concluidaEmISO: new Date().toISOString(),
        idempotente: jaImportadoAntes,
        chaveBackupPreMigracao: plano.chaveBackupPreMigracao,
        contagensEnviadas,
        contagensVerificadas
      };

      try {
        localStorage.setItem(
          `${PREFIXO_MIGRACAO_REGISTRO}::${uid}`,
          JSON.stringify(registroConclusao)
        );
      } catch (_) {}

      return {
        ok: true,
        concluida: true,
        idempotente: jaImportadoAntes,
        contagensEnviadas,
        contagensVerificadas,
        chaveBackupPreMigracao: plano.chaveBackupPreMigracao
      };
    } catch (erro) {
      // NUNCA apaga dados locais após falha; marca explicitamente como não concluída
      return {
        ok: false,
        concluida: false,
        dadosLocaisPreservados: true,
        chaveBackupPreMigracao: plano.chaveBackupPreMigracao,
        erro: erro.message || 'Falha durante a migração para o Supabase. Dados locais preservados.'
      };
    }
  }

  const SupabaseMigrationInfra = {
    PREFIXO_BACKUP_PRE_CLOUD,
    PREFIXO_MIGRACAO_REGISTRO,
    mapearPacoteLocalParaLinhasSupabase,
    prepararPlanoMigracaoLocalParaSupabase,
    executarMigracaoLocalParaSupabase
  };

  if (root) {
    root.SupabaseMigrationInfra = SupabaseMigrationInfra;
    Object.assign(root, SupabaseMigrationInfra);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SupabaseMigrationInfra;
  }
})(typeof window !== 'undefined' ? window : globalThis);

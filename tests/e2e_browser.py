import http.server
import json
import os
import socketserver
import tempfile
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT_DIR = Path(__file__).resolve().parent.parent


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def log_message(self, format, *args):
        pass


class ThreadedLocalServer(http.server.ThreadingHTTPServer):
    request_queue_size = 128
    daemon_threads = True


def start_server():
    httpd = ThreadedLocalServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def norm(txt):
    return txt.replace("\xa0", " ").strip()


def launch_browser(p):
    """Abre Chrome local quando disponível e faz fallback limpo para Chromium do Playwright (CI)."""
    forced_channel = os.environ.get("PLAYWRIGHT_CHANNEL")
    if forced_channel is not None:
        channel = forced_channel.strip().lower()
        if channel in ("", "chromium", "bundled"):
            return p.chromium.launch(headless=True)
        return p.chromium.launch(headless=True, channel=forced_channel.strip())
    try:
        return p.chromium.launch(headless=True, channel="chrome")
    except Exception:
        return p.chromium.launch(headless=True)


def run_e2e():
    httpd, port = start_server()
    base_url = f"http://127.0.0.1:{port}/index.html"
    console_errors = []
    page_errors = []

    try:
        with sync_playwright() as p:
            browser = launch_browser(p)
            context = browser.new_context(
                viewport={"width": 390, "height": 844},
                accept_downloads=True,
                locale="pt-BR",
            )
            page = context.new_page()
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error"
                else None,
            )
            page.on("pageerror", lambda exc: page_errors.append(str(exc)))
            page.on("dialog", lambda d: d.accept())

            # 1. Carregamento inicial, modo local sem senha (separado da aba Supabase) e layout mobile
            page.goto(base_url, wait_until="networkidle")
            assert page.locator("#tela-auth").is_visible(), "Tela auth deveria estar visível"
            assert page.locator('#form-registro input[type="password"], #form-login input[type="password"]').count() == 0, "Perfis locais não devem coletar nem armazenar senha"
            # Aba Conta Nuvem (Supabase) existe separada e informa modo desabilitado sem credenciais
            page.click("#tab-supabase")
            assert page.locator("#painel-supabase-auth").is_visible()
            assert "desabilitado" in page.locator("#supabase-auth-aviso").inner_text().lower()
            page.click("#tab-registro")
            overflow_mobile = page.evaluate(
                "document.documentElement.scrollWidth > document.documentElement.clientWidth + 1"
            )
            assert not overflow_mobile, "Overflow horizontal detectado em viewport mobile 390px"

            # Acessibilidade básica: labels e modais
            sem_label = page.evaluate(
                """() => {
                    const els = [...document.querySelectorAll('input, select, textarea')];
                    return els.filter(el => {
                        if (el.type === 'hidden') return false;
                        const id = el.id;
                        const hasFor = id && document.querySelector(`label[for="${id}"]`);
                        const hasAria = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
                        return !hasFor && !hasAria;
                    }).map(el => el.id || el.name);
                }"""
            )
            assert len(sem_label) == 0, f"Inputs sem label/aria: {sem_label}"

            modais_ok = page.evaluate(
                """() => ['modal-concluir-corrida', 'modal-cancelar-corrida', 'modal-restaurar-backup', 'modal-onboarding', 'modal-migracao-supabase', 'modal-conflitos-sync']
                    .every(id => {
                        const el = document.getElementById(id);
                        return el && el.getAttribute('role') === 'dialog' && el.getAttribute('aria-modal') === 'true';
                    })"""
            )
            assert modais_ok, "Modais sem role=dialog / aria-modal=true"

            # 2. Cadastro de perfil local (campos opcionais recolhidos por padrão)
            page.fill("#RegistroNome", "Motorista Auditor")
            page.fill("#RegistroEmail", "auditor@teste.com")
            page.click('#form-registro details summary')
            page.fill("#RegistroBio", "Macapá • Uber e 99")
            page.click('#form-registro button[type="submit"]')
            page.wait_for_selector("#app-logado:not(.hidden)")
            # Em modo local padrão, o badge de sync não polui o cabeçalho
            assert page.locator("#badge-status-sync").is_hidden()

            # Layout desktop também sem overflow
            page.set_viewport_size({"width": 1280, "height": 800})
            overflow_desktop = page.evaluate(
                "document.documentElement.scrollWidth > document.documentElement.clientWidth + 1"
            )
            assert not overflow_desktop, "Overflow horizontal detectado em viewport desktop 1280px"
            page.set_viewport_size({"width": 390, "height": 844})

            # 3. Simulador: vazio, negativo, taxa por plataforma e campos opcionais
            assert page.locator("#btn-aceitar-corrida").is_disabled()
            assert page.locator("#btn-recusar-corrida").is_disabled()

            page.fill("#sim-valor", "-10")
            assert page.locator("#sim-erros").is_visible(), "Entrada negativa deveria exibir #sim-erros"
            assert page.locator("#btn-aceitar-corrida").is_disabled()

            # Troca para 99 e abre seção expansível de Taxa + Deslocamento extra
            page.click('[data-plataforma="99"]')
            page.click('#sim-sec-opcoes summary')
            page.click("text=Configurar taxa")
            page.click("#btn-modo-bruto")
            page.fill("#plat-taxa-percentual", "20")
            page.fill("#plat-taxa-fixa", "1,00")

            page.fill("#sim-valor", "50,00")
            page.fill("#sim-km-embarque", "2")
            page.fill("#sim-km-viagem", "8")
            page.fill("#sim-tempo-embarque", "5")
            page.fill("#sim-tempo-viagem", "25")
            page.click("#btn-calcular-oferta")
            page.click("#sim-adicionais-label")
            page.fill("#sim-km-adicional", "0")
            page.fill("#sim-tempo-adicional", "0")

            # Abre o Raio-X expansível para conferir os valores detalhados
            page.click('#sim-sec-raiox summary')
            assert norm(page.locator("#rx-informado").inner_text()) == "R$ 50,00"
            assert norm(page.locator("#rx-taxa").inner_text()) == "- R$ 11,00"
            assert norm(page.locator("#rx-bruto").inner_text()) == "R$ 39,00"
            assert not page.locator("#btn-aceitar-corrida").is_disabled()

            # Troca para Uber (líquido): taxa deve zerar/ocultar
            page.click('[data-plataforma="Uber"]')
            assert norm(page.locator("#rx-bruto").inner_text()) == "R$ 50,00"
            assert page.locator("#rx-taxa-linha").is_hidden()

            # 4. Ciclo de vida: recusar, aceitar 2, concluir 1, cancelar 1 e recarregar
            page.click("#btn-recusar-corrida")
            page.click("#nav-historico")
            page.click("#dash-sec-detalhes summary")
            assert page.locator("#dash-qtd-recusadas").inner_text().strip() == "1"
            assert norm(page.locator("#dash-faturamento-bruto").inner_text()) == "R$ 0,00"

            # Aceita 2 corridas no simulador
            for _ in range(2):
                page.click("#nav-simulador")
                page.fill("#sim-valor", "40")
                page.fill("#sim-km-viagem", "10")
                page.fill("#sim-tempo-viagem", "30")
                page.click("#btn-aceitar-corrida")

            page.click("#nav-historico")
            assert page.locator("#dash-qtd-aceitas").inner_text().strip() == "2"
            assert norm(page.locator("#dash-faturamento-bruto").inner_text()) == "R$ 0,00"

            # Conclui a 1ª corrida aceita com valor real diferente (R$ 35,00 bruto, R$ 2,00 taxa, 12 km, 30 min)
            page.locator('button:has-text("Concluir Viagem")').first.click()
            page.wait_for_selector("#modal-concluir-corrida.flex")
            page.fill("#ConcluirValorRecebido", "35,00")
            page.fill("#ConcluirTaxaDescontada", "2,00")
            page.fill("#ConcluirDistancia", "12")
            page.fill("#ConcluirTempo", "30")
            page.fill("#ConcluirObservacoes", "Trânsito leve")
            preview_txt = norm(page.locator("#concluir-preview").inner_text())
            assert "Receita líquida:" in preview_txt and "R$ 33,00" in preview_txt, f"Prévia inesperada: {preview_txt}"
            page.click('#form-concluir-corrida button[type="submit"]')

            assert page.locator("#dash-qtd-concluidas").inner_text().strip() == "1"
            assert norm(page.locator("#dash-faturamento-bruto").inner_text()) == "R$ 35,00"
            assert "/h" in norm(page.locator("#dash-hero-ganho-hora").inner_text())
            assert "/km" in norm(page.locator("#dash-hero-ganho-km").inner_text())
            page.click("#dash-hero-composicao summary")
            assert page.locator("#dash-taxas-linha").is_visible()
            assert norm(page.locator("#dash-taxas-realizadas").inner_text()) == "R$ 2,00"
            assert norm(page.locator("#dash-faturamento-apos-taxas").inner_text()) == "R$ 33,00"

            # Overflow zero no Dashboard Financeiro (mobile 390px e desktop 1280px)
            assert not page.evaluate(
                "document.documentElement.scrollWidth > document.documentElement.clientWidth + 1"
            ), "Overflow horizontal detectado no Dashboard mobile"
            page.set_viewport_size({"width": 1280, "height": 800})
            assert not page.evaluate(
                "document.documentElement.scrollWidth > document.documentElement.clientWidth + 1"
            ), "Overflow horizontal detectado no Dashboard desktop"
            page.set_viewport_size({"width": 390, "height": 844})

            # Expande gráficos SVG nativos e valida produtividade/plataformas
            page.click("#dash-sec-graficos summary")
            for graf_id in [
                "#grafico-faturamento",
                "#grafico-lucro",
                "#grafico-faturamento-despesas",
                "#grafico-plataformas",
            ]:
                assert page.locator(f'{graf_id} svg[role="img"]').count() == 1, f"SVG ausente em {graf_id}"
            assert "/h" in page.locator("#dash-produtividade-grid").inner_text()
            assert "Uber" in page.locator("#dash-plataformas-lista").inner_text()

            # Filtros de período (estado vazio em Ontem, erro e intervalo válido em Personalizado)
            page.click('[data-filtro-periodo="ontem"]')
            assert page.locator("#dash-qtd-concluidas").inner_text().strip() == "0"
            assert norm(page.locator("#dash-faturamento-bruto").inner_text()) == "R$ 0,00"
            assert page.locator("#grafico-faturamento svg").count() == 0

            hoje_local = page.evaluate(
                """() => {
                    const d = new Date();
                    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                }"""
            )
            page.click('[data-filtro-periodo="personalizado"]')
            assert page.locator("#dash-periodo-personalizado").is_visible()
            page.fill("#filtro-data-inicio", "2026-06-10")
            page.fill("#filtro-data-fim", "2026-06-01")
            page.locator("#filtro-data-fim").dispatch_event("change")
            assert page.locator("#dash-periodo-erro").is_visible()

            page.fill("#filtro-data-inicio", hoje_local)
            page.fill("#filtro-data-fim", hoje_local)
            page.locator("#filtro-data-fim").dispatch_event("change")
            assert page.locator("#dash-periodo-erro").is_hidden()
            assert page.locator("#dash-qtd-concluidas").inner_text().strip() == "1"
            assert norm(page.locator("#dash-faturamento-bruto").inner_text()) == "R$ 35,00"
            page.click('[data-filtro-periodo="hoje"]')

            # Metas financeiras configuráveis (expansível) + persistência após recarga
            page.click("#dash-sec-metas summary")
            page.click('[onclick="alternarPainelMetas()"]')
            assert page.locator("#form-metas-financeiras").is_visible()
            page.fill("#MetaFaturamentoValor", "350,00")
            page.uncheck("#MetaLucroAtivo")
            page.click('#form-metas-financeiras button[type="submit"]')
            assert page.locator("#form-metas-financeiras").is_hidden()
            metas_txt = norm(page.locator("#dash-metas-conteudo").inner_text())
            assert "350,00" in metas_txt and "desativada" in metas_txt.lower(), f"Metas inesperadas: {metas_txt}"

            page.reload(wait_until="networkidle")
            page.click("#nav-historico")
            page.click("#dash-sec-metas summary")
            metas_txt_reload = norm(page.locator("#dash-metas-conteudo").inner_text())
            assert "350,00" in metas_txt_reload and "desativada" in metas_txt_reload.lower()

            # Cancela a 2ª corrida aceita com custo R$ 4,50
            page.locator('button:has-text("Cancelar Corrida")').first.click()
            page.wait_for_selector("#modal-cancelar-corrida.flex")
            page.fill("#CancelarCusto", "4,50")
            page.fill("#CancelarMotivo", "Passageiro não apareceu")
            page.click('#form-cancelar-corrida button[type="submit"]')

            page.click("#dash-sec-detalhes summary")
            assert page.locator("#dash-qtd-canceladas").inner_text().strip() == "1"
            assert norm(page.locator("#dash-custos-cancelamento").inner_text()) == "R$ 4,50"
            # 2 decisões aceitas (1 concluída + 1 cancelada) de 3 totais (1 recusada) = 67%
            page.click("#dash-hero-composicao summary")
            assert page.locator("#dash-taxa-aceitacao").inner_text().strip() == "67%"

            # Recarrega e valida persistência
            page.reload(wait_until="networkidle")
            page.click("#nav-historico")
            page.click("#dash-sec-detalhes summary")
            assert page.locator("#dash-qtd-concluidas").inner_text().strip() == "1"
            assert page.locator("#dash-qtd-canceladas").inner_text().strip() == "1"
            assert page.locator("#dash-qtd-recusadas").inner_text().strip() == "1"
            assert norm(page.locator("#dash-faturamento-bruto").inner_text()) == "R$ 35,00"

            # 5. Exportação CSV
            with tempfile.TemporaryDirectory() as tmpdir:
                with page.expect_download() as dl_csv:
                    page.click('button:has-text("Exportar CSV")')
                csv_path = os.path.join(tmpdir, "relatorio.csv")
                dl_csv.value.save_as(csv_path)
                csv_text = Path(csv_path).read_text(encoding="utf-8")
                assert csv_text.startswith("\ufeff")
                assert "concluida" in csv_text and "cancelada" in csv_text and "recusada" in csv_text

                # 6. Custos fixos: sincronização automática e modelos de rateio
                page.click("#nav-custos")
                custo_antes = page.locator("#header-custo-km").inner_text()
                page.fill("#DespesaTitulo", "Rastreador")
                page.fill("#DespesaValor", "100,00")
                page.click('#form-despesa button[type="submit"]')
                assert page.locator('#lista-despesas-fixas:has-text("Rastreador")').count() == 1
                custo_depois = page.locator("#header-custo-km").inner_text()
                assert custo_antes != custo_depois, "Header deveria atualizar automaticamente ao adicionar despesa"

                # Exclui Rastreador e confirma retorno
                page.locator('article:has-text("Rastreador") button[aria-label="Excluir despesa fixa"]').click()
                assert page.locator('#lista-despesas-fixas:has-text("Rastreador")').count() == 0
                assert page.locator("#header-custo-km").inner_text() == custo_antes

                # Alterna rateio para Por Hora e confere cabeçalho + aba Veículo + Dashboard
                page.click('[data-modelo-rateio="por_hora"]')
                assert "/h" in page.locator("#header-custo-km").inner_text()
                page.click("#nav-veiculo")
                assert "Modelo por Hora" in page.locator("#config-custo-fixo-sincronizado").inner_text()
                page.click("#nav-historico")
                page.click("#dash-hero-composicao summary")
                assert "hora" in page.locator("#dash-rateio-contexto").inner_text().lower()
                page.click("#nav-custos")
                page.click('[data-modelo-rateio="diario"]')

                # 7. Backup JSON + alteração + restauração
                page.click("#nav-perfil")
                with page.expect_download() as dl_bkp:
                    page.click('button:has-text("Exportar JSON")')
                bkp_path = os.path.join(tmpdir, "backup.json")
                dl_bkp.value.save_as(bkp_path)
                bkp_obj = json.loads(Path(bkp_path).read_text(encoding="utf-8"))
                assert bkp_obj["versaoBackup"] == 3
                assert "metasFinanceiras" in bkp_obj["dados"]
                assert "veiculos" in bkp_obj["dados"]
                assert "abastecimentos" in bkp_obj["dados"]
                assert "manutencoes" in bkp_obj["dados"]
                assert "lancamentosCaixa" in bkp_obj["dados"]
                assert "senha" not in json.dumps(bkp_obj)

                page.click("#nav-veiculo")
                page.fill("#ConfigModelo", "Modelo Temporário")
                page.click('#form-veiculo button[type="submit"]')
                assert page.locator("#header-modelo-veiculo").inner_text().strip() == "Modelo Temporário"

                page.click("#nav-perfil")
                page.set_input_files("#input-restaurar-backup", bkp_path)
                page.wait_for_selector("#modal-restaurar-backup.flex")
                assert "Chevrolet Onix 1.0" in page.locator("#backup-resumo-importacao").inner_text()
                page.click('button:has-text("Restaurar Dados")')
                assert page.locator("#header-modelo-veiculo").inner_text().strip() == "Chevrolet Onix 1.0"

            # 8. Service Worker ativo e funcionamento OFFLINE real
            sw_info = page.evaluate(
                """async () => {
                    const reg = await navigator.serviceWorker.ready;
                    const keys = await caches.keys();
                    return {
                        scriptURL: reg.active ? reg.active.scriptURL : '',
                        caches: keys
                    };
                }"""
            )
            assert sw_info["scriptURL"].endswith("sw.js"), f"SW inesperado: {sw_info}"
            assert "compensa-rodar-cache-v6" in sw_info["caches"], f"Cache v6 ausente: {sw_info}"

            # Simula offline real no contexto e recarrega a aplicação
            context.set_offline(True)
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("#app-logado:not(.hidden)")
            assert page.locator("#badge-status-offline").is_visible(), "Badge Offline deveria aparecer"
            assert page.locator("svg[data-lucide-rendered]").count() >= 5, "Ícones SVG locais devem renderizar offline"

            nav_display = page.evaluate(
                "getComputedStyle(document.querySelector('nav[aria-label=\"Navegação principal\"]')).display"
            )
            assert nav_display == "flex", f"Tailwind CSS offline falhou (display={nav_display})"

            # Calcula uma corrida 100% offline e navega no Dashboard offline com SVG
            page.fill("#sim-valor", "35")
            page.fill("#sim-km-viagem", "10")
            page.fill("#sim-tempo-viagem", "25")
            assert not page.locator("#btn-aceitar-corrida").is_disabled()
            page.click("#nav-historico")
            assert norm(page.locator("#dash-faturamento-bruto").inner_text()) == "R$ 35,00"
            page.click("#dash-sec-graficos summary")
            assert page.locator('#grafico-faturamento svg[role="img"]').count() == 1
            context.set_offline(False)

            # 9. Deep link do Android Companion (?oferta=...) com cálculo oficial sem registrar corrida concluída
            import urllib.parse
            qtd_antes_deeplink = page.locator("#dash-qtd-concluidas").inner_text().strip()
            oferta_payload = json.dumps({
                "origem": "android_ocr",
                "conferido": True,
                "plataforma": "99",
                "valor": 28.5,
                "kmEmbarque": 1.5,
                "kmViagem": 8.5,
                "tempoEmbarqueMin": 4,
                "tempoViagemMin": 20,
                "observacoes": ["Dinâmico + R$ 4,00"],
            })
            deep_url = f"{base_url}?oferta={urllib.parse.quote(oferta_payload)}"
            page.goto(deep_url, wait_until="networkidle")
            page.wait_for_selector("#app-logado:not(.hidden)")
            assert page.locator("#banner-oferta-ocr").is_visible(), "Banner OCR deveria aparecer"
            assert "conferidos" in page.locator("#banner-oferta-ocr-texto").inner_text().lower()
            assert page.locator("#sim-valor").input_value() == "28,5"
            assert page.locator("#sim-km-embarque").input_value() == "1,5"
            assert page.locator("#sim-km-viagem").input_value() == "8,5"
            assert page.locator("#sim-tempo-embarque").input_value() == "4"
            assert page.locator("#sim-tempo-viagem").input_value() == "20"
            assert page.locator("#veredito-titulo").inner_text().strip() != "AGUARDANDO OFERTA"
            assert "?oferta=" not in page.url, "Query string da oferta deveria ser limpa após importação"

            page.click("#nav-historico")
            assert page.locator("#dash-qtd-concluidas").inner_text().strip() == qtd_antes_deeplink, (
                "Importação via deep link não pode salvar corrida concluída automaticamente"
            )

            # 10. Fluxo integrado da Plataforma v3 na UI (Abastecimento, Manutenção, Caixa, Metas, Relatórios, Mapas, Assistente, Integrações)
            page.click('[data-modulo-nav="abastecimento"]')
            assert page.locator("#tela-abastecimento").is_visible()
            page.fill("#FuelPosto", "Posto Ipiranga")
            page.fill("#FuelLitros", "25")
            page.fill("#FuelPrecoLitro", "6,00")
            page.fill("#FuelHodometro", "30000")
            page.click('#form-abastecimento button[type="submit"]')
            assert "Posto Ipiranga" in page.locator("#fuel-lista").inner_text()

            page.click("#nav-veiculo")
            page.fill("#MntDescricao", "Troca de óleo 5W30")
            page.fill("#MntValor", "220,00")
            page.fill("#MntHodometro", "30000")
            page.fill("#MntProximaKm", "30400")
            page.click('#form-manutencao button[type="submit"]')
            assert "Troca de óleo 5W30" in page.locator("#manutencao-lista").inner_text()
            assert "30400" in page.locator("#manutencao-alertas").inner_text()

            page.click("#nav-custos")
            page.fill("#CaixaTitulo", "Lavagem operacional")
            page.fill("#CaixaValor", "40,00")
            page.click('#form-lancamento-caixa button[type="submit"]')
            assert "Lavagem operacional" in page.locator("#caixa-lista-lancamentos").inner_text()

            for nav_sel, tela_id in [
                ('[data-modulo-nav="ofertas"]', "#tela-ofertas"),
                ('[data-modulo-nav="metas"]', "#tela-metas"),
                ('[data-modulo-nav="relatorios"]', "#tela-relatorios"),
                ('[data-modulo-nav="mapas"]', "#tela-mapas"),
                ('[data-modulo-nav="assistente"]', "#tela-assistente"),
            ]:
                page.click(nav_sel)
                assert page.locator(tela_id).is_visible(), f"Tela {tela_id} não ficou visível"
                assert not page.evaluate(
                    "document.documentElement.scrollWidth > document.documentElement.clientWidth + 1"
                ), f"Overflow horizontal detectado em {tela_id}"

            # Testa exportação CSV consolidada no módulo Relatórios (sem colisão com dashboard.js)
            page.click('[data-modulo-nav="relatorios"]')
            with tempfile.TemporaryDirectory() as tmpdir_rel:
                with page.expect_download() as dl_rel:
                    page.click('#tela-relatorios button[onclick="exportarRelatorioConsolidadoCSVUI()"]')
                rel_path = os.path.join(tmpdir_rel, "relatorio-v3.csv")
                dl_rel.value.save_as(rel_path)
                rel_csv = Path(rel_path).read_text(encoding="utf-8")
                assert rel_csv.startswith("\ufeff")
                assert "Combustível Abastecido" in rel_csv and "Manutenção Registrada" in rel_csv

            # Registra localização manual e consulta Assistente local offline
            page.click('[data-modulo-nav="mapas"]')
            page.fill("#MapaOrigem", "Centro")
            page.fill("#MapaDestino", "Aeroporto")
            page.fill("#MapaValor", "45,00")
            page.fill("#MapaLucro", "30,00")
            page.click('#form-mapa-registro button[type="submit"]')
            assert "Centro" in page.locator("#mapa-regioes-lista").inner_text()

            page.click('[data-modulo-nav="assistente"]')
            page.fill("#AssistentePergunta", "Qual região dá mais lucro?")
            page.click('#form-assistente button[type="submit"]')
            assert "Centro" in page.locator("#assistente-resposta-box").inner_text()

            page.click("#nav-perfil")
            assert page.locator("#pwa-install-badge").is_visible()
            assert "KB" in page.locator("#perfil-uso-storage").inner_text()
            # Configurações avançadas ficam recolhidas por padrão (interface simplificada)
            assert page.locator("#sec-config-avancadas").get_attribute("open") is None
            page.click("#sec-config-avancadas summary")
            assert "BLOQUEADO" in page.locator("#config-plataformas-integracao").inner_text()
            assert "local offline" in page.locator("#config-sync-status").inner_text().lower()
            assert page.locator("#badge-status-sync").is_hidden()
            assert page.locator("#supabase-estado-badge").inner_text().strip() == "Local/offline"
            # Garante que chave service_role é rejeitada na UI
            page.fill("#ConfigSupabaseUrl", "https://exemplo.supabase.co")
            page.fill("#ConfigSupabaseKey", "sb_secret_chave_proibida")
            page.click('#form-supabase-config button[type="submit"]')
            assert page.locator("#supabase-estado-badge").inner_text().strip() == "Local/offline"
            assert page.evaluate("window.supabase && typeof window.supabase.createClient === 'function'")

            # Testa leitor de texto local no painel experimental do Simulador
            page.click("#nav-simulador")
            page.click("#sim-sec-captura-pwa summary")
            page.fill("#PwaTextoOfertaColada", "99Pop R$ 31,00 Até você 1,2 km 4 min Viagem 8,8 km 18 min")
            page.click('button:has-text("Ler texto e preencher simulador")')
            assert page.locator("#sim-valor").input_value() == "31"
            assert page.locator("#sim-km-embarque").input_value() == "1,2"
            assert page.locator("#sim-km-viagem").input_value() == "8,8"

            assert len(console_errors) == 0, f"Erros de console encontrados: {console_errors}"
            assert len(page_errors) == 0, f"Exceções não tratadas na página: {page_errors}"

            browser.close()
            print("E2E_BROWSER_OK: todos os fluxos v1-v3 simplificados desktop/mobile, modais, abastecimento, manutenção, caixa, mapas, assistente, CSV, backup v3, deep link Android, captura experimental PWA e PWA offline v6 aprovados (0 erros de console).")
    finally:
        httpd.shutdown()


if __name__ == "__main__":
    run_e2e()

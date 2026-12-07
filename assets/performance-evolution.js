// =========================================================
// PÁGINA DE EVOLUÇÃO DE DESEMPENHO (PERFORMANCE EVOLUTION)
// Comparação de fases salvas em db-json/historico/db-DD-MM-AAAA-hora.json
// =========================================================

const ID_FASE_ATUAL = '__ATUAL__';
const EVO_SECTIONS_STORAGE_KEY = 'pdi_evo_secoes_visiveis_v1';
const EVO_SECOES_PADRAO = {
  comparador: true,
  kpis: true,
  decisao: true,
  timeline: true,
  comparativo: true,
  detalhamento: true,
  arquivos: true
};
const EVO_SECOES_NOMES = {
  comparador: 'Comparar Fases',
  kpis: 'Indicadores (KPIs)',
  decisao: 'Quadro de Decisão',
  timeline: 'Linha do Tempo por Data',
  comparativo: 'Gráfico Comparativo',
  detalhamento: 'Detalhamento por Item',
  arquivos: 'Fases Salvas (Histórico)'
};

let secoesVisiveis = carregarPreferenciaSecoes();

let modoHistorico = 'local'; // 'servidor' | 'pasta' | 'local'
let pastaHistoricoHandle = null;
let dadosAtuaisPdi = null;
let fasesSalvas = [];

let faseBaseId = ID_FASE_ATUAL;
let faseCompId = ID_FASE_ATUAL;
let comparacaoAtual = null;

let abaTimelineAtiva = 'geral'; // 'geral' | 'skill' | 'objetivo'
let itemTimelineSelecionado = '';
let abaComparativoAtiva = 'skills'; // 'skills' | 'objetivos'

let filtroAcaoAtivo = 'todos'; // 'todos' | 'melhorar' | 'aumentar' | 'manter'
let filtroVariacaoAtivo = 'todas';
let buscaTextoAtivo = '';

let chartTimelineInstancia = null;
let chartComparativoInstancia = null;

let arquivoParaExcluir = null;
let jsonFaseVisualizado = '';
let focoAntesModal = null;

// Leitura por voz
const suporteVozEvo = 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
let vozPortuguesEvo = null;
let estaLendoEvo = false;

// Referências de DOM
const statusHistoricoSync = document.getElementById('status-historico-sync');
const btnSalvarFase = document.getElementById('btn-salvar-fase');
const btnSalvarFaseSecundario = document.getElementById('btn-salvar-fase-secundario');
const btnVincularPasta = document.getElementById('btn-vincular-pasta');
const labelVincularPasta = document.getElementById('label-vincular-pasta');
const btnImportarFases = document.getElementById('btn-importar-fases');
const inputImportarFases = document.getElementById('input-importar-fases');
const btnOuvirEvolucao = document.getElementById('btn-ouvir-evolucao');
const labelOuvirEvolucao = document.getElementById('label-ouvir-evolucao');

const btnMenuSecoes = document.getElementById('btn-menu-secoes');
const menuSecoesDropdown = document.getElementById('menu-secoes-dropdown');
const badgeSecoesVisiveis = document.getElementById('badge-secoes-visiveis');
const btnSecoesTodas = document.getElementById('btn-secoes-todas');
const btnSecoesSoTimeline = document.getElementById('btn-secoes-so-timeline');
const evoEmptySections = document.getElementById('evo-empty-sections');
const btnEmptyMostrarTodas = document.getElementById('btn-empty-mostrar-todas');
const btnEmptySoTimeline = document.getElementById('btn-empty-so-timeline');

const selectFaseBase = document.getElementById('select-fase-base');
const selectFaseComparada = document.getElementById('select-fase-comparada');
const metaFaseBase = document.getElementById('meta-fase-base');
const metaFaseComparada = document.getElementById('meta-fase-comparada');
const btnInverterFases = document.getElementById('btn-inverter-fases');
const btnPresetAnteriorAtual = document.getElementById('btn-preset-anterior-atual');
const btnPresetPrimeiraAtual = document.getElementById('btn-preset-primeira-atual');
const avisoPoucasFases = document.getElementById('aviso-poucas-fases');

const kpiMediaSkills = document.getElementById('kpi-media-skills');
const kpiMediaSkillsDelta = document.getElementById('kpi-media-skills-delta');
const kpiMediaSkillsDetalhe = document.getElementById('kpi-media-skills-detalhe');
const kpiProgressoObj = document.getElementById('kpi-progresso-obj');
const kpiProgressoObjDelta = document.getElementById('kpi-progresso-obj-delta');
const kpiProgressoObjDetalhe = document.getElementById('kpi-progresso-obj-detalhe');
const kpiMelhorarCount = document.getElementById('kpi-melhorar-count');
const kpiAumentarCount = document.getElementById('kpi-aumentar-count');
const kpiManterCount = document.getElementById('kpi-manter-count');
const kpiPlanoDetalhe = document.getElementById('kpi-plano-detalhe');
const kpiTotalFases = document.getElementById('kpi-total-fases');
const kpiPeriodoFases = document.getElementById('kpi-periodo-fases');

const countAcaoMelhorar = document.getElementById('count-acao-melhorar');
const countAcaoAumentar = document.getElementById('count-acao-aumentar');
const countAcaoManter = document.getElementById('count-acao-manter');
const listaAcaoMelhorar = document.getElementById('lista-acao-melhorar');
const listaAcaoAumentar = document.getElementById('lista-acao-aumentar');
const listaAcaoManter = document.getElementById('lista-acao-manter');

const selectItemTimeline = document.getElementById('select-item-timeline');
const timelineEmpty = document.getElementById('timeline-empty');
const timelineCanvasWrap = document.getElementById('timeline-canvas-wrap');
const comparativoEmpty = document.getElementById('comparativo-empty');
const comparativoCanvasWrap = document.getElementById('comparativo-canvas-wrap');

const filtroVariacaoSelect = document.getElementById('filtro-variacao');
const buscaItensInput = document.getElementById('busca-itens-evolucao');
const listaComparacaoSkills = document.getElementById('lista-comparacao-skills');
const listaComparacaoObjetivos = document.getElementById('lista-comparacao-objetivos');
const listaFasesArquivos = document.getElementById('lista-fases-arquivos');

// Modais
const modalSalvarFase = document.getElementById('modal-salvar-fase');
const formSalvarFase = document.getElementById('form-salvar-fase');
const inputFaseRotulo = document.getElementById('fase-rotulo');
const inputFaseData = document.getElementById('fase-data');
const inputFaseHora = document.getElementById('fase-hora');
const inputFaseObservacao = document.getElementById('fase-observacao');
const previewNomeArquivo = document.getElementById('preview-nome-arquivo');
const previewDestinoArquivo = document.getElementById('preview-destino-arquivo');
const btnFecharModalSalvarFase = document.getElementById('btn-fechar-modal-salvar-fase');
const btnCancelarSalvarFase = document.getElementById('btn-cancelar-salvar-fase');

const modalJsonFase = document.getElementById('modal-json-fase');
const modalJsonFaseTitulo = document.getElementById('modal-json-fase-titulo');
const jsonFaseCode = document.getElementById('json-fase-code');
const btnCopiarJsonFase = document.getElementById('btn-copiar-json-fase');
const btnFecharModalJsonFase = document.getElementById('btn-fechar-modal-json-fase');

const modalConfirmacaoFase = document.getElementById('modal-confirmacao-fase');
const modalConfirmFaseMsg = document.getElementById('modal-confirm-fase-msg');
const btnCancelarConfirmFase = document.getElementById('btn-cancelar-confirm-fase');
const btnConfirmarExclusaoFase = document.getElementById('btn-confirmar-exclusao-fase');

// =========================================================
// CONFIGURAÇÃO DE EXIBIÇÃO / OCULTAÇÃO DE SEÇÕES
// =========================================================

function carregarPreferenciaSecoes() {
  const resultado = { ...EVO_SECOES_PADRAO };
  try {
    const salvo = localStorage.getItem(EVO_SECTIONS_STORAGE_KEY);
    if (salvo) {
      const parsed = JSON.parse(salvo);
      if (parsed && typeof parsed === 'object') {
        Object.keys(EVO_SECOES_PADRAO).forEach((chave) => {
          if (typeof parsed[chave] === 'boolean') {
            resultado[chave] = parsed[chave];
          }
        });
      }
    }
  } catch (err) {
    // Fallback para configuração padrão
  }
  return resultado;
}

function salvarPreferenciaSecoes() {
  try {
    localStorage.setItem(EVO_SECTIONS_STORAGE_KEY, JSON.stringify(secoesVisiveis));
  } catch (err) {
    // Ignora caso localStorage esteja indisponível
  }
}

function abrirMenuSecoes() {
  if (!menuSecoesDropdown || !btnMenuSecoes) return;
  menuSecoesDropdown.hidden = false;
  btnMenuSecoes.setAttribute('aria-expanded', 'true');
}

function fecharMenuSecoes(restaurarFoco = false) {
  if (!menuSecoesDropdown || !btnMenuSecoes) return;
  if (menuSecoesDropdown.hidden) return;
  menuSecoesDropdown.hidden = true;
  btnMenuSecoes.setAttribute('aria-expanded', 'false');
  if (restaurarFoco) btnMenuSecoes.focus();
}

function aplicarVisibilidadeSecoes({ atualizarGraficos = true } = {}) {
  const chaves = Object.keys(EVO_SECOES_PADRAO);
  let totalVisiveis = 0;

  chaves.forEach((chave) => {
    const visivel = Boolean(secoesVisiveis[chave]);
    if (visivel) totalVisiveis += 1;

    const secaoEl = document.querySelector(`[data-evo-section="${chave}"]`);
    if (secaoEl) secaoEl.hidden = !visivel;

    const checkboxEl = document.querySelector(`[data-evo-section-toggle="${chave}"]`);
    if (checkboxEl) checkboxEl.checked = visivel;
  });

  // Quando apenas um dos dois gráficos está visível, expande para largura total
  const timelineEl = document.querySelector('[data-evo-section="timeline"]');
  const comparativoEl = document.querySelector('[data-evo-section="comparativo"]');
  const timelineVisivel = Boolean(secoesVisiveis.timeline);
  const comparativoVisivel = Boolean(secoesVisiveis.comparativo);
  timelineEl?.classList.toggle('is-solo-chart', timelineVisivel && !comparativoVisivel);
  comparativoEl?.classList.toggle('is-solo-chart', comparativoVisivel && !timelineVisivel);

  if (badgeSecoesVisiveis) {
    badgeSecoesVisiveis.textContent = `${totalVisiveis}/${chaves.length}`;
  }
  btnMenuSecoes?.classList.toggle('is-filtered', totalVisiveis < chaves.length);

  if (evoEmptySections) {
    evoEmptySections.hidden = totalVisiveis > 0;
  }

  if (atualizarGraficos && dadosAtuaisPdi) {
    requestAnimationFrame(() => {
      if (timelineVisivel) {
        renderizarGraficoTimeline();
      }
      if (comparativoVisivel && comparacaoAtual) {
        renderizarGraficoComparativo(comparacaoAtual);
      }
    });
  }
}

function exibirTodasSecoes() {
  Object.keys(EVO_SECOES_PADRAO).forEach((chave) => {
    secoesVisiveis[chave] = true;
  });
  salvarPreferenciaSecoes();
  aplicarVisibilidadeSecoes({ atualizarGraficos: true });
  anunciarStatus('Todas as seções da evolução de desempenho estão visíveis.');
}

function exibirSomenteSecao(chaveAlvo) {
  if (!Object.prototype.hasOwnProperty.call(EVO_SECOES_PADRAO, chaveAlvo)) return;
  Object.keys(EVO_SECOES_PADRAO).forEach((chave) => {
    secoesVisiveis[chave] = chave === chaveAlvo;
  });
  salvarPreferenciaSecoes();
  aplicarVisibilidadeSecoes({ atualizarGraficos: true });
  anunciarStatus(`Exibindo somente a seção ${EVO_SECOES_NOMES[chaveAlvo] || chaveAlvo}.`);
}

// =========================================================
// UTILITÁRIOS
// =========================================================

function normalizarChaveTexto(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function obterHojeIsoLocal() {
  const agora = new Date();
  return `${agora.getFullYear()}-${pad2Numero(agora.getMonth() + 1)}-${pad2Numero(agora.getDate())}`;
}

function dadosPdiIguais(a, b) {
  if (!a || !b) return false;
  return JSON.stringify({ skills: a.skills || [], objetivos: a.objetivos || [] }) ===
    JSON.stringify({ skills: b.skills || [], objetivos: b.objetivos || [] });
}

function atualizarIndicadorHistorico(texto, estado = 'local') {
  if (!statusHistoricoSync) return;
  statusHistoricoSync.textContent = texto;
  statusHistoricoSync.classList.remove('is-connected', 'is-saving', 'is-error');
  if (estado === 'connected') statusHistoricoSync.classList.add('is-connected');
  if (estado === 'saving') statusHistoricoSync.classList.add('is-saving');
  if (estado === 'error') statusHistoricoSync.classList.add('is-error');
}

function atualizarBotaoPasta() {
  if (!btnVincularPasta) return;
  if (modoHistorico === 'servidor') {
    btnVincularPasta.hidden = true;
    return;
  }
  btnVincularPasta.hidden = false;
  if (modoHistorico === 'pasta' && pastaHistoricoHandle) {
    if (labelVincularPasta) {
      labelVincularPasta.textContent = `Desvincular pasta (${pastaHistoricoHandle.name})`;
    }
    btnVincularPasta.classList.add('is-linked');
  } else {
    if (labelVincularPasta) {
      labelVincularPasta.textContent = 'Vincular pasta histórico';
    }
    btnVincularPasta.classList.remove('is-linked');
  }
}

function formatarDeltaNumero(valor, sufixo = '', casas = 1) {
  const num = Number(valor) || 0;
  const arredondado = Number(num.toFixed(casas));
  if (arredondado === 0) return `= 0${casas > 0 ? ',0' : ''}${sufixo}`;
  const sinal = arredondado > 0 ? '+' : '-';
  const abs = Math.abs(arredondado);
  const textoNum = casas > 0 ? abs.toFixed(casas).replace('.', ',') : String(abs);
  return `${sinal}${textoNum}${sufixo}`;
}

function criarFaseVirtualAtual() {
  const info = construirInfoDataSnapshot();
  const dados = dadosAtuaisPdi || obterDados();
  return {
    id: ID_FASE_ATUAL,
    arquivo: 'db.json (Estado Atual)',
    virtual: true,
    dataIso: info.dataIso,
    dataBr: info.dataBr,
    horaBr: info.horaBr.slice(0, 5),
    timestamp: Date.now(),
    rotulo: 'Estado Atual do PDI (db.json)',
    observacao: 'Dados em andamento no painel principal.',
    origem: 'atual',
    skills: JSON.parse(JSON.stringify(dados.skills || [])),
    objetivos: JSON.parse(JSON.stringify(dados.objetivos || []))
  };
}

function obterFasePorId(id) {
  if (id === ID_FASE_ATUAL) return criarFaseVirtualAtual();
  const encontrada = fasesSalvas.find((f) => f.arquivo === id);
  return encontrada ? { ...encontrada, id: encontrada.arquivo, virtual: false } : criarFaseVirtualAtual();
}

function descreverFaseCurta(fase) {
  if (!fase) return '';
  if (fase.virtual) return 'Estado Atual (db.json)';
  const horaCurta = String(fase.horaBr || '').slice(0, 5);
  const dataHora = horaCurta ? `${fase.dataBr} ${horaCurta}` : fase.dataBr;
  return fase.rotulo ? `${dataHora} — ${fase.rotulo}` : `${dataHora} (${fase.arquivo})`;
}

// =========================================================
// CARREGAMENTO DE DADOS E PERSISTÊNCIA DE FASES
// =========================================================

function lerPayloadNavegacaoEvo() {
  if (!window.name) return null;
  try {
    const parsed = JSON.parse(window.name);
    if (parsed && (parsed.__pdiEvolutionPayload || parsed.__pdiPresentationPayload) && dadosValidos(parsed.dados)) {
      return parsed.dados;
    }
  } catch (err) {
    // Ignora
  }
  return null;
}

async function carregarDadosEHistorico() {
  const payloadNav = lerPayloadNavegacaoEvo();
  const ehHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';

  if (ehHttp) {
    try {
      const [respDb, respHist] = await Promise.all([
        fetch('/api/db', { cache: 'no-store' }),
        fetch('/api/historico', { cache: 'no-store' })
      ]);

      if (respDb.ok) {
        const dadosSrv = await respDb.json();
        if (dadosValidos(dadosSrv)) {
          dadosAtuaisPdi = dadosSrv;
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(dadosSrv));
          } catch (err) {
            // Ignora
          }
        }
      }

      if (respHist.ok) {
        const histSrv = await respHist.json();
        if (histSrv && Array.isArray(histSrv.fases)) {
          modoHistorico = 'servidor';
          fasesSalvas = histSrv.fases
            .map((f) => normalizarFaseSnapshot(f))
            .filter(Boolean)
            .sort((a, b) => (a.timestamp - b.timestamp) || a.arquivo.localeCompare(b.arquivo));
          atualizarIndicadorHistorico('db-json/historico (servidor)', 'connected');
          atualizarBotaoPasta();
        }
      }
    } catch (err) {
      // Fallback para modo local
    }
  }

  if (!dadosAtuaisPdi) {
    dadosAtuaisPdi = payloadNav || obterDados();
  }

  if (modoHistorico !== 'servidor') {
    fasesSalvas = obterHistoricoLocal();
    atualizarIndicadorHistorico('Histórico local (navegador)', 'local');
    atualizarBotaoPasta();
  }

  definirSelecaoPadraoFases();
  renderizarTudoEvolucao();
}

function definirSelecaoPadraoFases() {
  const atual = criarFaseVirtualAtual();
  if (fasesSalvas.length >= 2) {
    const ultima = fasesSalvas[fasesSalvas.length - 1];
    const penultima = fasesSalvas[fasesSalvas.length - 2];
    if (!dadosPdiIguais(ultima, atual)) {
      faseBaseId = ultima.arquivo;
      faseCompId = ID_FASE_ATUAL;
    } else {
      faseBaseId = penultima.arquivo;
      faseCompId = ultima.arquivo;
    }
  } else if (fasesSalvas.length === 1) {
    faseBaseId = fasesSalvas[0].arquivo;
    faseCompId = ID_FASE_ATUAL;
  } else {
    faseBaseId = ID_FASE_ATUAL;
    faseCompId = ID_FASE_ATUAL;
  }
}

async function lerArquivosDaPastaVinculada() {
  if (!pastaHistoricoHandle) return;
  const carregadas = [];
  for await (const [nome, handle] of pastaHistoricoHandle.entries()) {
    if (handle.kind !== 'file' || !nome.toLowerCase().endsWith('.json')) continue;
    try {
      const arquivo = await handle.getFile();
      const texto = await arquivo.text();
      const parsed = JSON.parse(texto);
      const fase = normalizarFaseSnapshot(parsed, nome, arquivo.lastModified);
      if (fase) {
        fase.arquivo = nome;
        carregadas.push(fase);
      }
    } catch (err) {
      console.warn(`Ignorando arquivo inválido na pasta (${nome}):`, err.message);
    }
  }
  carregadas.sort((a, b) => (a.timestamp - b.timestamp) || a.arquivo.localeCompare(b.arquivo));
  fasesSalvas = carregadas;
  salvarHistoricoLocal(fasesSalvas);
}

async function vincularOuDesvincularPastaHistorico() {
  if (modoHistorico === 'pasta' && pastaHistoricoHandle) {
    const nome = pastaHistoricoHandle.name;
    pastaHistoricoHandle = null;
    modoHistorico = 'local';
    atualizarBotaoPasta();
    atualizarIndicadorHistorico('Histórico local (navegador)', 'local');
    anunciarStatus(`Pasta ${nome} desvinculada.`);
    return;
  }

  if (typeof window.showDirectoryPicker !== 'function') {
    alert(
      'Este navegador não suporta vinculação direta de pastas locais.\n\n' +
      'Você pode usar "Importar fases (.json)" ou rodar "node run/server.js" e abrir http://localhost:3000/pages/performance-evolution.html.'
    );
    return;
  }

  try {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    if (typeof handle.requestPermission === 'function') {
      const perm = await handle.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        alert('É necessário permitir leitura e gravação na pasta para gerenciar os arquivos de histórico.');
        return;
      }
    }
    pastaHistoricoHandle = handle;
    modoHistorico = 'pasta';
    atualizarIndicadorHistorico(`Lendo pasta ${handle.name}...`, 'saving');
    await lerArquivosDaPastaVinculada();
    atualizarBotaoPasta();
    atualizarIndicadorHistorico(`Pasta vinculada (${handle.name})`, 'connected');
    definirSelecaoPadraoFases();
    renderizarTudoEvolucao();
    anunciarStatus(`Pasta ${handle.name} vinculada com ${fasesSalvas.length} fase(s) carregada(s).`);
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    console.error('Erro ao vincular pasta:', err);
    atualizarIndicadorHistorico('Erro ao vincular pasta', 'error');
    alert('Não foi possível vincular a pasta: ' + err.message);
  }
}

function baixarArquivoSnapshot(fase) {
  const payload = {
    meta: {
      arquivo: fase.arquivo,
      registradoEm: new Date(fase.timestamp || Date.now()).toISOString(),
      data: fase.dataBr,
      hora: fase.horaBr,
      rotulo: fase.rotulo || '',
      observacao: fase.observacao || '',
      origem: fase.origem || 'manual'
    },
    skills: fase.skills || [],
    objetivos: fase.objetivos || []
  };
  const json = JSON.stringify(payload, null, 2) + '\n';
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fase.arquivo.endsWith('.json') ? fase.arquivo : `${fase.arquivo}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function salvarNovaFase({ rotulo, observacao, dataIso, hora }) {
  const dadosBase = dadosAtuaisPdi || obterDados();
  const anteriorUltima = fasesSalvas.length ? fasesSalvas[fasesSalvas.length - 1].arquivo : null;

  if (modoHistorico === 'servidor') {
    atualizarIndicadorHistorico('Salvando fase...', 'saving');
    const resp = await fetch('/api/historico', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        skills: dadosBase.skills,
        objetivos: dadosBase.objetivos,
        rotulo,
        observacao,
        dataIso,
        hora,
        origem: 'manual'
      })
    });
    if (!resp.ok) {
      const erro = await resp.json().catch(() => ({}));
      throw new Error(erro.erro || `HTTP ${resp.status}`);
    }
    const { fase } = await resp.json();
    const faseNorm = normalizarFaseSnapshot(fase);
    fasesSalvas.push(faseNorm);
    fasesSalvas.sort((a, b) => (a.timestamp - b.timestamp) || a.arquivo.localeCompare(b.arquivo));
    atualizarIndicadorHistorico('db-json/historico (servidor)', 'connected');
    if (anteriorUltima) {
      faseBaseId = anteriorUltima;
      faseCompId = faseNorm.arquivo;
    } else {
      faseBaseId = faseNorm.arquivo;
      faseCompId = ID_FASE_ATUAL;
    }
    renderizarTudoEvolucao();
    anunciarStatus(`Fase salva com sucesso em db-json/historico/${faseNorm.arquivo}.`);
    return faseNorm;
  }

  // Modo pasta vinculada ou modo local
  const { arquivo: nomeBase, conteudo } = criarPayloadArquivoSnapshot(dadosBase, {
    rotulo,
    observacao,
    dataIso,
    hora,
    origem: 'manual'
  });

  // Garante nome único
  let nomeFinal = nomeBase;
  let contador = 2;
  const nomesExistentes = new Set(fasesSalvas.map((f) => f.arquivo));
  while (nomesExistentes.has(nomeFinal)) {
    nomeFinal = nomeBase.replace(/\.json$/i, `-${contador}.json`);
    contador += 1;
  }
  conteudo.meta.arquivo = nomeFinal;

  if (modoHistorico === 'pasta' && pastaHistoricoHandle) {
    atualizarIndicadorHistorico(`Salvando ${nomeFinal}...`, 'saving');
    const fileHandle = await pastaHistoricoHandle.getFileHandle(nomeFinal, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(JSON.stringify(conteudo, null, 2) + '\n');
    await writable.close();
    atualizarIndicadorHistorico(`Pasta vinculada (${pastaHistoricoHandle.name})`, 'connected');
  }

  const faseNorm = normalizarFaseSnapshot(conteudo, nomeFinal);
  fasesSalvas.push(faseNorm);
  fasesSalvas.sort((a, b) => (a.timestamp - b.timestamp) || a.arquivo.localeCompare(b.arquivo));
  salvarHistoricoLocal(fasesSalvas);

  if (modoHistorico === 'local') {
    baixarArquivoSnapshot(faseNorm);
  }

  if (anteriorUltima) {
    faseBaseId = anteriorUltima;
    faseCompId = faseNorm.arquivo;
  } else {
    faseBaseId = faseNorm.arquivo;
    faseCompId = ID_FASE_ATUAL;
  }
  renderizarTudoEvolucao();
  anunciarStatus(`Fase ${nomeFinal} salva com sucesso.`);
  return faseNorm;
}

async function excluirFaseSalva(nomeArquivo) {
  if (modoHistorico === 'servidor') {
    atualizarIndicadorHistorico('Removendo fase...', 'saving');
    const resp = await fetch(`/api/historico/${encodeURIComponent(nomeArquivo)}`, {
      method: 'DELETE'
    });
    if (!resp.ok) {
      const erro = await resp.json().catch(() => ({}));
      throw new Error(erro.erro || `HTTP ${resp.status}`);
    }
    atualizarIndicadorHistorico('db-json/historico (servidor)', 'connected');
  } else if (modoHistorico === 'pasta' && pastaHistoricoHandle) {
    await pastaHistoricoHandle.removeEntry(nomeArquivo);
  }

  fasesSalvas = fasesSalvas.filter((f) => f.arquivo !== nomeArquivo);
  if (modoHistorico !== 'servidor') {
    salvarHistoricoLocal(fasesSalvas);
  }

  if (faseBaseId === nomeArquivo || faseCompId === nomeArquivo) {
    definirSelecaoPadraoFases();
  }
  renderizarTudoEvolucao();
  anunciarStatus(`Fase ${nomeArquivo} removida.`);
}

async function importarArquivosFases(fileList) {
  const arquivos = Array.from(fileList || []);
  if (!arquivos.length) return;

  let importados = 0;
  let erros = 0;

  for (const file of arquivos) {
    try {
      const texto = await file.text();
      const parsed = JSON.parse(texto);
      if (!dadosValidos(parsed)) {
        throw new Error('Estrutura inválida');
      }
      const faseNorm = normalizarFaseSnapshot(parsed, file.name, file.lastModified);

      if (modoHistorico === 'servidor') {
        const resp = await fetch('/api/historico', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            skills: faseNorm.skills,
            objetivos: faseNorm.objetivos,
            rotulo: faseNorm.rotulo || `Importado (${file.name})`,
            observacao: faseNorm.observacao || '',
            dataIso: faseNorm.dataIso,
            hora: faseNorm.horaBr,
            origem: 'importado'
          })
        });
        if (!resp.ok) throw new Error('Falha ao salvar no servidor');
        const { fase } = await resp.json();
        fasesSalvas.push(normalizarFaseSnapshot(fase));
      } else {
        if (modoHistorico === 'pasta' && pastaHistoricoHandle) {
          const handle = await pastaHistoricoHandle.getFileHandle(faseNorm.arquivo, { create: true });
          const writable = await handle.createWritable();
          await writable.write(JSON.stringify(parsed, null, 2) + '\n');
          await writable.close();
        }
        const existenteIdx = fasesSalvas.findIndex((f) => f.arquivo === faseNorm.arquivo);
        if (existenteIdx >= 0) {
          fasesSalvas[existenteIdx] = faseNorm;
        } else {
          fasesSalvas.push(faseNorm);
        }
      }
      importados += 1;
    } catch (err) {
      console.error(`Erro ao importar ${file.name}:`, err);
      erros += 1;
    }
  }

  fasesSalvas.sort((a, b) => (a.timestamp - b.timestamp) || a.arquivo.localeCompare(b.arquivo));
  if (modoHistorico !== 'servidor') {
    salvarHistoricoLocal(fasesSalvas);
  }
  if (importados > 0) {
    definirSelecaoPadraoFases();
    renderizarTudoEvolucao();
  }

  const msg = erros > 0
    ? `${importados} fase(s) importada(s), ${erros} arquivo(s) ignorado(s) por formato inválido.`
    : `${importados} fase(s) importada(s) com sucesso!`;
  anunciarStatus(msg);
  if (erros > 0) alert(msg);
}

// =========================================================
// MOTOR DE COMPARAÇÃO E DIAGNÓSTICO (MELHORAR / AUMENTAR / MANTER)
// =========================================================

function parearColecao(listaBase, listaComp, campoNome) {
  const pares = [];
  const compUsados = new Set();

  listaBase.forEach((itemBase) => {
    const chaveBase = normalizarChaveTexto(itemBase[campoNome]);
    let idxComp = listaComp.findIndex(
      (c, i) => !compUsados.has(i) && Number(c.id) === Number(itemBase.id)
    );
    if (idxComp === -1) {
      idxComp = listaComp.findIndex(
        (c, i) => !compUsados.has(i) && normalizarChaveTexto(c[campoNome]) === chaveBase
      );
    }
    if (idxComp >= 0) {
      compUsados.add(idxComp);
      pares.push({ base: itemBase, comp: listaComp[idxComp] });
    } else {
      pares.push({ base: itemBase, comp: null });
    }
  });

  listaComp.forEach((itemComp, idx) => {
    if (!compUsados.has(idx)) {
      pares.push({ base: null, comp: itemComp });
    }
  });

  return pares;
}

function classificarSkill(base, comp, mesmaFase) {
  if (!comp && base) {
    return {
      tipo: 'skill',
      nome: base.nome,
      presenteBase: true,
      presenteComp: false,
      atualBase: Number(base.nivelAtual) || 0,
      metaBase: Number(base.nivelMeta) || 0,
      atualComp: null,
      metaComp: null,
      deltaAtual: 0,
      gapComp: 0,
      tendencia: 'removida',
      acao: 'removida',
      motivo: 'Esta competência constava na fase base e não está presente na fase comparada.'
    };
  }

  const atualComp = Number(comp.nivelAtual) || 0;
  const metaComp = Number(comp.nivelMeta) || 0;
  const gapComp = Math.max(0, metaComp - atualComp);
  const atualBase = base ? (Number(base.nivelAtual) || 0) : null;
  const metaBase = base ? (Number(base.nivelMeta) || 0) : null;
  const deltaAtual = base ? (atualComp - atualBase) : 0;

  let tendencia = 'estavel';
  if (!base) {
    tendencia = 'nova';
  } else if (deltaAtual > 0) {
    tendencia = 'evoluiu';
  } else if (deltaAtual < 0) {
    tendencia = 'regrediu';
  }

  let acao = 'aumentar';
  let motivo = '';

  if (base && deltaAtual < 0) {
    acao = 'melhorar';
    motivo = `Caiu ${Math.abs(deltaAtual)} ponto(s) em relação à fase base (${atualBase}/5 → ${atualComp}/5). Retome a prática para recuperar o nível.`;
  } else if (gapComp === 0) {
    acao = 'manter';
    if (base && deltaAtual > 0) {
      motivo = `Evoluiu +${deltaAtual} ponto(s) e atingiu a meta (${atualComp}/${metaComp}). Mantenha esse nível consistente!`;
    } else {
      motivo = `Meta atingida (${atualComp}/${metaComp}). Continue aplicando no dia a dia para manter o domínio.`;
    }
  } else if (gapComp >= 2 && (!base || deltaAtual <= 0)) {
    acao = 'melhorar';
    if (base && !mesmaFase && deltaAtual === 0) {
      motivo = `Permaneceu estagnada em ${atualComp}/5 com gap de ${gapComp} pontos até a meta (${metaComp}/5). Prioridade de melhoria.`;
    } else {
      motivo = `Distância de ${gapComp} pontos para a meta (${atualComp}/${metaComp}). Defina um plano intensivo para melhorar.`;
    }
  } else if (base && deltaAtual > 0) {
    acao = 'aumentar';
    motivo = `Evoluiu +${deltaAtual} ponto(s) (${atualBase}/5 → ${atualComp}/5) e falta(m) ${gapComp} ponto(s) para a meta. Continue aumentando!`;
  } else {
    acao = 'aumentar';
    motivo = `Falta ${gapComp} ponto para a meta (${atualComp}/${metaComp}). Aumente o ritmo com entregas práticas para concluir.`;
  }

  return {
    tipo: 'skill',
    nome: comp.nome,
    presenteBase: Boolean(base),
    presenteComp: true,
    atualBase,
    metaBase,
    atualComp,
    metaComp,
    deltaAtual,
    gapComp,
    tendencia,
    acao,
    motivo
  };
}

function classificarObjetivo(base, comp, mesmaFase, hojeIso) {
  if (!comp && base) {
    return {
      tipo: 'objetivo',
      nome: base.titulo,
      presenteBase: true,
      presenteComp: false,
      progressoBase: Number(base.progresso) || 0,
      prazoBase: base.prazo || '',
      progressoComp: null,
      prazoComp: '',
      deltaProgresso: 0,
      prazoVencido: false,
      tendencia: 'removida',
      acao: 'removida',
      motivo: 'Este objetivo existia na fase base e foi removido na fase comparada.'
    };
  }

  const progressoComp = Math.max(0, Math.min(100, Number(comp.progresso) || 0));
  const prazoComp = comp.prazo || '';
  const progressoBase = base ? Math.max(0, Math.min(100, Number(base.progresso) || 0)) : null;
  const deltaProgresso = base ? (progressoComp - progressoBase) : 0;
  const prazoVencido = Boolean(prazoComp && progressoComp < 100 && prazoComp < hojeIso);

  let tendencia = 'estavel';
  if (!base) {
    tendencia = 'nova';
  } else if (deltaProgresso > 0) {
    tendencia = 'evoluiu';
  } else if (deltaProgresso < 0) {
    tendencia = 'regrediu';
  }

  let acao = 'aumentar';
  let motivo = '';

  if (progressoComp >= 100) {
    acao = 'manter';
    motivo = base && deltaProgresso > 0
      ? `Avançou +${deltaProgresso}% e concluiu o objetivo (100%)! Mantenha os resultados obtidos.`
      : 'Objetivo concluído (100%). Mantenha os ganhos e defina o próximo desafio.';
  } else if (base && deltaProgresso < 0) {
    acao = 'melhorar';
    motivo = `Progresso recuou ${Math.abs(deltaProgresso)}% (${progressoBase}% → ${progressoComp}%). Revise impedimentos imediatamente.`;
  } else if (prazoVencido) {
    acao = 'melhorar';
    motivo = `Prazo vencido (${formatarDataBr(prazoComp)}) com progresso em ${progressoComp}%. Priorize destravar ou replanejar.`;
  } else if (progressoComp < 50 && (!base || deltaProgresso <= 0)) {
    acao = 'melhorar';
    if (base && !mesmaFase && deltaProgresso === 0) {
      motivo = `Estagnado em ${progressoComp}% entre as fases. Quebre em marcos menores para melhorar o avanço.`;
    } else {
      motivo = `Progresso inicial (${progressoComp}%). Precisa de foco estruturado para ganhar tração.`;
    }
  } else if (base && deltaProgresso > 0) {
    acao = 'aumentar';
    motivo = `Evoluiu +${deltaProgresso}% (${progressoBase}% → ${progressoComp}%). Faltam ${100 - progressoComp}% — continue aumentando o ritmo!`;
  } else {
    acao = 'aumentar';
    motivo = `Em ${progressoComp}% (faltam ${100 - progressoComp}%). Aumente a constância para fechar dentro do prazo (${formatarDataBr(prazoComp)}).`;
  }

  return {
    tipo: 'objetivo',
    nome: comp.titulo,
    presenteBase: Boolean(base),
    presenteComp: true,
    progressoBase,
    prazoBase: base ? (base.prazo || '') : '',
    progressoComp,
    prazoComp,
    deltaProgresso,
    prazoVencido,
    tendencia,
    acao,
    motivo
  };
}

function compararFases(faseBase, faseComp) {
  const mesmaFase = faseBase.id === faseComp.id;
  const hojeIso = obterHojeIsoLocal();

  const metricasBase = calcularMetricasPDI(faseBase);
  const metricasComp = calcularMetricasPDI(faseComp);

  const paresSkills = parearColecao(faseBase.skills || [], faseComp.skills || [], 'nome');
  const paresObjetivos = parearColecao(faseBase.objetivos || [], faseComp.objetivos || [], 'titulo');

  const skills = paresSkills.map(({ base, comp }) => classificarSkill(base, comp, mesmaFase));
  const objetivos = paresObjetivos.map(({ base, comp }) => classificarObjetivo(base, comp, mesmaFase, hojeIso));

  const todosAtivos = [...skills, ...objetivos].filter((item) => item.acao !== 'removida');
  const melhorar = todosAtivos.filter((i) => i.acao === 'melhorar');
  const aumentar = todosAtivos.filter((i) => i.acao === 'aumentar');
  const manter = todosAtivos.filter((i) => i.acao === 'manter');

  return {
    faseBase,
    faseComp,
    mesmaFase,
    metricasBase,
    metricasComp,
    deltaMediaSkills: metricasComp.mediaAtual - metricasBase.mediaAtual,
    deltaProgressoObj: metricasComp.progressoMedio - metricasBase.progressoMedio,
    skills,
    objetivos,
    grupos: { melhorar, aumentar, manter }
  };
}

// =========================================================
// RENDERIZAÇÃO DA INTERFACE
// =========================================================

function preencherSeletoresFases() {
  const opcoes = [
    ...fasesSalvas.map((f) => ({
      id: f.arquivo,
      texto: descreverFaseCurta({ ...f, virtual: false })
    })),
    {
      id: ID_FASE_ATUAL,
      texto: 'Estado Atual do PDI (db.json)'
    }
  ];

  const htmlOpcoes = opcoes
    .map((o) => `<option value="${escaparHtml(o.id)}">${escaparHtml(o.texto)}</option>`)
    .join('');

  selectFaseBase.innerHTML = htmlOpcoes;
  selectFaseComparada.innerHTML = htmlOpcoes;

  if (!opcoes.some((o) => o.id === faseBaseId)) faseBaseId = opcoes[0].id;
  if (!opcoes.some((o) => o.id === faseCompId)) faseCompId = ID_FASE_ATUAL;

  selectFaseBase.value = faseBaseId;
  selectFaseComparada.value = faseCompId;

  const base = obterFasePorId(faseBaseId);
  const comp = obterFasePorId(faseCompId);

  metaFaseBase.textContent = base.virtual
    ? `Live · ${base.skills.length} skill(s), ${base.objetivos.length} objetivo(s)`
    : `${base.arquivo}${base.observacao ? ` · ${base.observacao}` : ''}`;

  metaFaseComparada.textContent = comp.virtual
    ? `Live · ${comp.skills.length} skill(s), ${comp.objetivos.length} objetivo(s)`
    : `${comp.arquivo}${comp.observacao ? ` · ${comp.observacao}` : ''}`;

  if (fasesSalvas.length === 0) {
    avisoPoucasFases.hidden = false;
    avisoPoucasFases.innerHTML =
      '<strong>Nenhuma fase salva ainda:</strong> clique em <em>"Salvar fase agora"</em> para gerar o primeiro arquivo <code>db-DD-MM-AAAA-hora.json</code> e iniciar seu histórico de comparação.';
  } else if (faseBaseId === faseCompId) {
    avisoPoucasFases.hidden = false;
    avisoPoucasFases.innerHTML =
      'Você está visualizando o diagnóstico de uma única fase. Edite seu PDI em outra data ou selecione duas fases diferentes acima para ver os ganhos e variações (<code>+</code> / <code>=</code> / <code>-</code>).';
  } else {
    avisoPoucasFases.hidden = true;
  }
}

function aplicarEstiloDeltaPill(el, valor, sufixo = '', casas = 1) {
  el.textContent = formatarDeltaNumero(valor, sufixo, casas);
  el.classList.remove('is-positive', 'is-negative', 'is-neutral');
  const arred = Number((Number(valor) || 0).toFixed(casas));
  if (arred > 0) el.classList.add('is-positive');
  else if (arred < 0) el.classList.add('is-negative');
  else el.classList.add('is-neutral');
}

function renderizarKpis(comp) {
  kpiMediaSkills.textContent = `${comp.metricasComp.mediaAtualFormatada} / 5`;
  aplicarEstiloDeltaPill(kpiMediaSkillsDelta, comp.deltaMediaSkills, ' pt', 1);
  kpiMediaSkillsDetalhe.textContent =
    `Base: ${comp.metricasBase.mediaAtualFormatada} · ${comp.metricasComp.skillsNaMeta} de ${comp.metricasComp.totalSkills} na meta`;

  kpiProgressoObj.textContent = `${comp.metricasComp.progressoMedio}%`;
  aplicarEstiloDeltaPill(kpiProgressoObjDelta, comp.deltaProgressoObj, '%', 0);
  kpiProgressoObjDetalhe.textContent =
    `Base: ${comp.metricasBase.progressoMedio}% · ${comp.metricasComp.objetivosConcluidos} de ${comp.metricasComp.totalObjetivos} concluído(s)`;

  kpiMelhorarCount.textContent = String(comp.grupos.melhorar.length);
  kpiAumentarCount.textContent = String(comp.grupos.aumentar.length);
  kpiManterCount.textContent = String(comp.grupos.manter.length);
  const totalAtivos = comp.grupos.melhorar.length + comp.grupos.aumentar.length + comp.grupos.manter.length;
  kpiPlanoDetalhe.textContent = `${totalAtivos} item(ns) avaliado(s) nesta fase`;

  kpiTotalFases.textContent = String(fasesSalvas.length);
  if (fasesSalvas.length >= 2) {
    kpiPeriodoFases.textContent = `De ${fasesSalvas[0].dataBr} até ${fasesSalvas[fasesSalvas.length - 1].dataBr}`;
  } else if (fasesSalvas.length === 1) {
    kpiPeriodoFases.textContent = `Último registro em ${fasesSalvas[0].dataBr} às ${fasesSalvas[0].horaBr.slice(0, 5)}`;
  } else {
    kpiPeriodoFases.textContent = 'Salve fases em datas diferentes para histórico completo';
  }
}

function renderizarColunaDecisao(ulEl, countEl, itens, mensagemVazia) {
  countEl.textContent = String(itens.length);
  if (!itens.length) {
    ulEl.innerHTML = `<li class="evo-decision-empty">${escaparHtml(mensagemVazia)}</li>`;
    return;
  }

  ulEl.innerHTML = itens.map((item) => {
    const tipoBadge = item.tipo === 'skill' ? 'Skill' : 'Objetivo';
    const metrica = item.tipo === 'skill'
      ? `${item.atualComp}/${item.metaComp}`
      : `${item.progressoComp}%`;
    const deltaTexto = item.tipo === 'skill'
      ? (item.presenteBase ? formatarDeltaNumero(item.deltaAtual, ' pt', 0) : 'Nova')
      : (item.presenteBase ? formatarDeltaNumero(item.deltaProgresso, '%', 0) : 'Novo');
    const deltaClass = item.tendencia === 'evoluiu'
      ? 'is-positive'
      : item.tendencia === 'regrediu'
        ? 'is-negative'
        : item.tendencia === 'nova'
          ? 'is-info'
          : 'is-neutral';

    return `
      <li class="evo-decision-item">
        <div class="evo-decision-item-top">
          <span class="evo-item-kind">${tipoBadge}</span>
          <span class="evo-delta-pill ${deltaClass}">${escaparHtml(deltaTexto)}</span>
        </div>
        <strong class="evo-decision-item-name">${escaparHtml(item.nome)}</strong>
        <div class="evo-decision-item-metric">Atual: <strong>${escaparHtml(metrica)}</strong></div>
        <p class="evo-decision-item-reason">${escaparHtml(item.motivo)}</p>
      </li>
    `;
  }).join('');
}

function renderizarQuadroDecisao(comp) {
  renderizarColunaDecisao(
    listaAcaoMelhorar,
    countAcaoMelhorar,
    comp.grupos.melhorar,
    'Nenhum ponto crítico para melhorar agora. Ótimo trabalho!'
  );
  renderizarColunaDecisao(
    listaAcaoAumentar,
    countAcaoAumentar,
    comp.grupos.aumentar,
    'Nenhum item pendente para acelerar no momento.'
  );
  renderizarColunaDecisao(
    listaAcaoManter,
    countAcaoManter,
    comp.grupos.manter,
    'Ainda não há itens na meta/concluídos para consolidar.'
  );
}

function badgeAcaoHtml(acao) {
  if (acao === 'melhorar') return '<span class="evo-action-badge is-improve">Tem que melhorar</span>';
  if (acao === 'aumentar') return '<span class="evo-action-badge is-increase">Aumentar</span>';
  if (acao === 'manter') return '<span class="evo-action-badge is-maintain">Manter</span>';
  return '<span class="evo-action-badge is-removed">Removido</span>';
}

function badgeTendenciaHtml(item) {
  if (item.tendencia === 'nova') return '<span class="evo-delta-pill is-info">Novo na fase</span>';
  if (item.tendencia === 'removida') return '<span class="evo-delta-pill is-neutral">Removido</span>';
  if (item.tipo === 'skill') {
    const cls = item.deltaAtual > 0 ? 'is-positive' : item.deltaAtual < 0 ? 'is-negative' : 'is-neutral';
    const txt = item.deltaAtual === 0 ? '= Manteve' : formatarDeltaNumero(item.deltaAtual, ' pt', 0);
    return `<span class="evo-delta-pill ${cls}">${escaparHtml(txt)}</span>`;
  }
  const cls = item.deltaProgresso > 0 ? 'is-positive' : item.deltaProgresso < 0 ? 'is-negative' : 'is-neutral';
  const txt = item.deltaProgresso === 0 ? '= Manteve' : formatarDeltaNumero(item.deltaProgresso, '%', 0);
  return `<span class="evo-delta-pill ${cls}">${escaparHtml(txt)}</span>`;
}

function passaNosFiltros(item) {
  if (filtroAcaoAtivo !== 'todos' && item.acao !== filtroAcaoAtivo) return false;
  if (filtroVariacaoAtivo !== 'todas' && item.tendencia !== filtroVariacaoAtivo) return false;
  if (buscaTextoAtivo) {
    const alvo = normalizarChaveTexto(`${item.nome} ${item.motivo}`);
    if (!alvo.includes(normalizarChaveTexto(buscaTextoAtivo))) return false;
  }
  return true;
}

function renderizarDetalhamento(comp) {
  const skillsFiltradas = comp.skills.filter(passaNosFiltros);
  const objetivosFiltrados = comp.objetivos.filter(passaNosFiltros);

  if (!skillsFiltradas.length) {
    listaComparacaoSkills.innerHTML =
      '<div class="evo-empty-inline">Nenhuma competência corresponde aos filtros selecionados.</div>';
  } else {
    listaComparacaoSkills.innerHTML = skillsFiltradas.map((s) => {
      const antes = s.presenteBase ? `${s.atualBase}/5` : '—';
      const depois = s.presenteComp ? `${s.atualComp}/5` : '—';
      const meta = s.presenteComp ? `Meta: ${s.metaComp}/5` : `Meta anterior: ${s.metaBase}/5`;
      const pctAtual = s.presenteComp ? Math.round((s.atualComp / 5) * 100) : 0;
      const pctMeta = s.presenteComp ? Math.round((s.metaComp / 5) * 100) : 0;

      return `
        <article class="evo-compare-row is-${escaparHtml(s.acao)}">
          <div class="evo-compare-main">
            <div class="evo-compare-title-line">
              <strong>${escaparHtml(s.nome)}</strong>
              <div class="evo-compare-badges">
                ${badgeTendenciaHtml(s)}
                ${badgeAcaoHtml(s.acao)}
              </div>
            </div>
            <p class="evo-compare-reason">${escaparHtml(s.motivo)}</p>
          </div>
          <div class="evo-compare-metrics">
            <div class="evo-compare-transition">
              <span class="evo-phase-val">${antes}</span>
              <span class="evo-arrow" aria-hidden="true">→</span>
              <strong class="evo-phase-val is-now">${depois}</strong>
              <span class="evo-phase-meta">${meta}</span>
            </div>
            ${s.presenteComp ? `
              <div class="item-progress-track" aria-hidden="true">
                <div class="item-progress-meta" style="width: ${pctMeta}%"></div>
                <div class="item-progress-fill is-skill" style="width: ${pctAtual}%"></div>
              </div>
            ` : ''}
          </div>
        </article>
      `;
    }).join('');
  }

  if (!objetivosFiltrados.length) {
    listaComparacaoObjetivos.innerHTML =
      '<div class="evo-empty-inline">Nenhum objetivo corresponde aos filtros selecionados.</div>';
  } else {
    listaComparacaoObjetivos.innerHTML = objetivosFiltrados.map((o) => {
      const antes = o.presenteBase ? `${o.progressoBase}%` : '—';
      const depois = o.presenteComp ? `${o.progressoComp}%` : '—';
      const prazo = o.presenteComp
        ? `Prazo: ${formatarDataBr(o.prazoComp)}${o.prazoVencido ? ' (Vencido)' : ''}`
        : `Prazo anterior: ${formatarDataBr(o.prazoBase)}`;
      const pct = o.presenteComp ? o.progressoComp : 0;

      return `
        <article class="evo-compare-row is-${escaparHtml(o.acao)}">
          <div class="evo-compare-main">
            <div class="evo-compare-title-line">
              <strong>${escaparHtml(o.nome)}</strong>
              <div class="evo-compare-badges">
                ${badgeTendenciaHtml(o)}
                ${badgeAcaoHtml(o.acao)}
              </div>
            </div>
            <p class="evo-compare-reason">${escaparHtml(o.motivo)}</p>
          </div>
          <div class="evo-compare-metrics">
            <div class="evo-compare-transition">
              <span class="evo-phase-val">${antes}</span>
              <span class="evo-arrow" aria-hidden="true">→</span>
              <strong class="evo-phase-val is-now">${depois}</strong>
              <span class="evo-phase-meta ${o.prazoVencido ? 'is-overdue' : ''}">${escaparHtml(prazo)}</span>
            </div>
            ${o.presenteComp ? `
              <div class="item-progress-track" aria-hidden="true">
                <div class="item-progress-fill is-obj" style="width: ${pct}%"></div>
              </div>
            ` : ''}
          </div>
        </article>
      `;
    }).join('');
  }
}

// =========================================================
// GRÁFICOS (CHART.JS): LINHA DO TEMPO E COMPARATIVO
// =========================================================

function construirSerieHistoricaCompleta() {
  const serie = fasesSalvas.map((f) => ({ ...f, virtual: false }));
  const atual = criarFaseVirtualAtual();
  if (!serie.length || !dadosPdiIguais(serie[serie.length - 1], atual)) {
    serie.push(atual);
  }
  return serie;
}

function atualizarSeletorItemTimeline(serie) {
  if (abaTimelineAtiva === 'geral') {
    selectItemTimeline.hidden = true;
    return;
  }

  const mapaNomes = new Map();
  serie.forEach((fase) => {
    const lista = abaTimelineAtiva === 'skill' ? (fase.skills || []) : (fase.objetivos || []);
    const campo = abaTimelineAtiva === 'skill' ? 'nome' : 'titulo';
    lista.forEach((item) => {
      const chave = normalizarChaveTexto(item[campo]);
      if (chave && !mapaNomes.has(chave)) {
        mapaNomes.set(chave, item[campo]);
      }
    });
  });

  const opcoes = Array.from(mapaNomes.entries());
  selectItemTimeline.hidden = opcoes.length === 0;
  selectItemTimeline.innerHTML = opcoes
    .map(([chave, label]) => `<option value="${escaparHtml(chave)}">${escaparHtml(label)}</option>`)
    .join('');

  if (!mapaNomes.has(itemTimelineSelecionado)) {
    itemTimelineSelecionado = opcoes.length ? opcoes[0][0] : '';
  }
  selectItemTimeline.value = itemTimelineSelecionado;
}

function renderizarGraficoTimeline() {
  if (chartTimelineInstancia) {
    chartTimelineInstancia.destroy();
    chartTimelineInstancia = null;
  }

  const serie = construirSerieHistoricaCompleta();
  atualizarSeletorItemTimeline(serie);

  if (!serie.length || typeof Chart === 'undefined') {
    timelineEmpty.hidden = false;
    timelineCanvasWrap.hidden = true;
    return;
  }

  timelineEmpty.hidden = true;
  timelineCanvasWrap.hidden = false;

  const labels = serie.map((f) => {
    if (f.virtual) return 'Atual (db.json)';
    const hora = String(f.horaBr || '').slice(0, 5);
    return hora ? [f.dataBr, hora] : f.dataBr;
  });

  const ctx = document.getElementById('chart-timeline');
  let config = null;

  if (abaTimelineAtiva === 'geral') {
    const mediasSkills = serie.map((f) => Number(calcularMetricasPDI(f).mediaAtual.toFixed(2)));
    const metasSkills = serie.map((f) => Number(calcularMetricasPDI(f).mediaMeta.toFixed(2)));
    const progressosObj = serie.map((f) => calcularMetricasPDI(f).progressoMedio);

    config = {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Média Skills (0–5)',
            data: mediasSkills,
            yAxisID: 'ySkills',
            borderColor: '#2563eb',
            backgroundColor: 'rgba(37, 99, 235, 0.14)',
            fill: true,
            tension: 0.25,
            pointRadius: 5,
            pointHoverRadius: 7,
            borderWidth: 2.5
          },
          {
            label: 'Meta Média Skills (0–5)',
            data: metasSkills,
            yAxisID: 'ySkills',
            borderColor: '#94a3b8',
            borderDash: [6, 4],
            fill: false,
            tension: 0.15,
            pointRadius: 3.5,
            borderWidth: 2
          },
          {
            label: 'Progresso Objetivos (%)',
            data: progressosObj,
            yAxisID: 'yObjetivos',
            borderColor: '#10b981',
            backgroundColor: 'rgba(16, 185, 129, 0.10)',
            fill: false,
            tension: 0.25,
            pointRadius: 5,
            pointHoverRadius: 7,
            borderWidth: 2.5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', labels: { usePointStyle: true, font: { weight: '600' } } }
        },
        scales: {
          ySkills: {
            type: 'linear',
            position: 'left',
            min: 0,
            max: 5,
            ticks: { stepSize: 1 },
            title: { display: true, text: 'Nível Skills (0–5)' }
          },
          yObjetivos: {
            type: 'linear',
            position: 'right',
            min: 0,
            max: 100,
            grid: { drawOnChartArea: false },
            ticks: { stepSize: 20, callback: (v) => `${v}%` },
            title: { display: true, text: 'Objetivos (%)' }
          }
        }
      }
    };
  } else if (abaTimelineAtiva === 'skill') {
    const valoresAtual = serie.map((f) => {
      const item = (f.skills || []).find((s) => normalizarChaveTexto(s.nome) === itemTimelineSelecionado);
      return item ? Number(item.nivelAtual) : null;
    });
    const valoresMeta = serie.map((f) => {
      const item = (f.skills || []).find((s) => normalizarChaveTexto(s.nome) === itemTimelineSelecionado);
      return item ? Number(item.nivelMeta) : null;
    });

    config = {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Nível Atual',
            data: valoresAtual,
            borderColor: '#2563eb',
            backgroundColor: 'rgba(37, 99, 235, 0.16)',
            fill: true,
            spanGaps: true,
            tension: 0.2,
            pointRadius: 5,
            borderWidth: 2.5
          },
          {
            label: 'Meta',
            data: valoresMeta,
            borderColor: '#10b981',
            borderDash: [6, 4],
            fill: false,
            spanGaps: true,
            tension: 0.1,
            pointRadius: 4,
            borderWidth: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top', labels: { usePointStyle: true, font: { weight: '600' } } }
        },
        scales: {
          y: { min: 0, max: 5, ticks: { stepSize: 1 } }
        }
      }
    };
  } else {
    const valoresProgresso = serie.map((f) => {
      const item = (f.objetivos || []).find((o) => normalizarChaveTexto(o.titulo) === itemTimelineSelecionado);
      return item ? Number(item.progresso) : null;
    });

    config = {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Progresso (%)',
            data: valoresProgresso,
            borderColor: '#10b981',
            backgroundColor: 'rgba(16, 185, 129, 0.18)',
            fill: true,
            spanGaps: true,
            tension: 0.2,
            pointRadius: 5,
            borderWidth: 2.5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top', labels: { usePointStyle: true, font: { weight: '600' } } }
        },
        scales: {
          y: { min: 0, max: 100, ticks: { stepSize: 20, callback: (v) => `${v}%` } }
        }
      }
    };
  }

  chartTimelineInstancia = new Chart(ctx, config);
}

function renderizarGraficoComparativo(comp) {
  if (chartComparativoInstancia) {
    chartComparativoInstancia.destroy();
    chartComparativoInstancia = null;
  }

  if (typeof Chart === 'undefined') return;

  const itens = abaComparativoAtiva === 'skills'
    ? comp.skills.filter((s) => s.presenteBase || s.presenteComp)
    : comp.objetivos.filter((o) => o.presenteBase || o.presenteComp);

  if (!itens.length) {
    comparativoEmpty.hidden = false;
    comparativoCanvasWrap.hidden = true;
    return;
  }

  comparativoEmpty.hidden = true;
  comparativoCanvasWrap.hidden = false;

  const labels = itens.map((i) => truncarRotuloGrafico(i.nome, 24));
  const nomeBase = comp.faseBase.virtual ? 'Atual' : comp.faseBase.dataBr;
  const nomeComp = comp.faseComp.virtual ? 'Atual (db.json)' : comp.faseComp.dataBr;

  const ctx = document.getElementById('chart-comparativo');

  if (abaComparativoAtiva === 'skills') {
    chartComparativoInstancia = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: `Fase Base (${nomeBase})`,
            data: itens.map((i) => i.presenteBase ? i.atualBase : 0),
            backgroundColor: 'rgba(148, 163, 184, 0.72)',
            borderColor: '#64748b',
            borderWidth: 1,
            borderRadius: 5
          },
          {
            label: `Fase Comparada (${nomeComp})`,
            data: itens.map((i) => i.presenteComp ? i.atualComp : 0),
            backgroundColor: 'rgba(37, 99, 235, 0.85)',
            borderColor: '#1d4ed8',
            borderWidth: 1,
            borderRadius: 5
          },
          {
            label: 'Meta',
            data: itens.map((i) => i.presenteComp ? i.metaComp : (i.metaBase || 0)),
            backgroundColor: 'rgba(16, 185, 129, 0.45)',
            borderColor: '#059669',
            borderWidth: 1.5,
            borderRadius: 5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top', labels: { usePointStyle: true, font: { weight: '600' } } }
        },
        scales: {
          y: { min: 0, max: 5, ticks: { stepSize: 1 } }
        }
      }
    });
  } else {
    chartComparativoInstancia = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: `Fase Base (${nomeBase})`,
            data: itens.map((i) => i.presenteBase ? i.progressoBase : 0),
            backgroundColor: 'rgba(148, 163, 184, 0.72)',
            borderColor: '#64748b',
            borderWidth: 1,
            borderRadius: 5
          },
          {
            label: `Fase Comparada (${nomeComp})`,
            data: itens.map((i) => i.presenteComp ? i.progressoComp : 0),
            backgroundColor: 'rgba(16, 185, 129, 0.85)',
            borderColor: '#059669',
            borderWidth: 1,
            borderRadius: 5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top', labels: { usePointStyle: true, font: { weight: '600' } } }
        },
        scales: {
          y: { min: 0, max: 100, ticks: { stepSize: 20, callback: (v) => `${v}%` } }
        }
      }
    });
  }
}

// =========================================================
// LISTA DE ARQUIVOS DE FASES (db-json/historico/)
// =========================================================

function renderizarListaArquivos() {
  if (!fasesSalvas.length) {
    listaFasesArquivos.innerHTML =
      '<div class="evo-empty-inline">Nenhuma fase salva ainda. Clique em <strong>"Salvar fase agora"</strong> para criar o primeiro arquivo <code>db-DD-MM-AAAA-HH-MM-SS.json</code>.</div>';
    return;
  }

  const ordenadasRecentePrimeiro = [...fasesSalvas].reverse();
  listaFasesArquivos.innerHTML = ordenadasRecentePrimeiro.map((fase) => {
    const m = calcularMetricasPDI(fase);
    const ehBase = faseBaseId === fase.arquivo;
    const ehComp = faseCompId === fase.arquivo;
    const selTags = [
      ehBase ? '<span class="evo-selected-tag is-base">Fase Base</span>' : '',
      ehComp ? '<span class="evo-selected-tag is-comp">Fase Comparada</span>' : ''
    ].filter(Boolean).join('');

    return `
      <article class="evo-file-card ${(ehBase || ehComp) ? 'is-selected' : ''}">
        <div class="evo-file-info">
          <div class="evo-file-top">
            <code class="evo-file-name">${escaparHtml(fase.arquivo)}</code>
            ${selTags}
          </div>
          <div class="evo-file-meta">
            <span><strong>Data:</strong> ${escaparHtml(fase.dataBr)} às ${escaparHtml(fase.horaBr)}</span>
            ${fase.rotulo ? `<span>· <strong>${escaparHtml(fase.rotulo)}</strong></span>` : ''}
            <span>· Média skills: <strong>${m.mediaAtualFormatada}/5</strong></span>
            <span>· Objetivos: <strong>${m.progressoMedio}%</strong></span>
          </div>
          ${fase.observacao ? `<p class="evo-file-note">${escaparHtml(fase.observacao)}</p>` : ''}
        </div>
        <div class="evo-file-actions">
          <button
            type="button"
            class="evo-file-btn"
            data-action="set-base"
            data-arquivo="${escaparHtml(fase.arquivo)}"
          >
            Usar Base
          </button>
          <button
            type="button"
            class="evo-file-btn"
            data-action="set-comp"
            data-arquivo="${escaparHtml(fase.arquivo)}"
          >
            Usar Comparação
          </button>
          <button
            type="button"
            class="evo-file-btn"
            data-action="ver-json"
            data-arquivo="${escaparHtml(fase.arquivo)}"
          >
            Ver JSON
          </button>
          <button
            type="button"
            class="evo-file-btn"
            data-action="baixar"
            data-arquivo="${escaparHtml(fase.arquivo)}"
          >
            Baixar
          </button>
          <button
            type="button"
            class="evo-file-btn is-danger"
            data-action="excluir"
            data-arquivo="${escaparHtml(fase.arquivo)}"
          >
            Excluir
          </button>
        </div>
      </article>
    `;
  }).join('');
}

function renderizarTudoEvolucao() {
  preencherSeletoresFases();
  const base = obterFasePorId(faseBaseId);
  const comp = obterFasePorId(faseCompId);
  comparacaoAtual = compararFases(base, comp);

  renderizarKpis(comparacaoAtual);
  renderizarQuadroDecisao(comparacaoAtual);
  if (secoesVisiveis.timeline) {
    renderizarGraficoTimeline();
  }
  if (secoesVisiveis.comparativo) {
    renderizarGraficoComparativo(comparacaoAtual);
  }
  renderizarDetalhamento(comparacaoAtual);
  renderizarListaArquivos();
}

// =========================================================
// MODAIS (SALVAR FASE, VER JSON, EXCLUIR)
// =========================================================

function atualizarPreviewNomeArquivoModal() {
  const info = construirInfoDataSnapshot(inputFaseData.value, inputFaseHora.value);
  previewNomeArquivo.textContent = info.arquivo;
  if (modoHistorico === 'servidor') {
    previewDestinoArquivo.textContent = `Será gravado diretamente em db-json/historico/${info.arquivo}`;
  } else if (modoHistorico === 'pasta' && pastaHistoricoHandle) {
    previewDestinoArquivo.textContent = `Será gravado diretamente na pasta vinculada (${pastaHistoricoHandle.name}/${info.arquivo})`;
  } else {
    previewDestinoArquivo.textContent = `Será salvo no histórico local do navegador e baixado como ${info.arquivo}`;
  }
}

function abrirModalSalvarFase() {
  fecharMenuSecoes(false);
  focoAntesModal = document.activeElement;
  const agora = construirInfoDataSnapshot();
  inputFaseRotulo.value = '';
  inputFaseObservacao.value = '';
  inputFaseData.value = agora.dataIso;
  inputFaseHora.value = agora.horaBr;
  atualizarPreviewNomeArquivoModal();
  modalSalvarFase.hidden = false;
  inputFaseRotulo.focus();
}

function fecharModalSalvarFase() {
  modalSalvarFase.hidden = true;
  if (focoAntesModal && typeof focoAntesModal.focus === 'function') {
    focoAntesModal.focus();
  }
}

function abrirModalJsonFase(fase) {
  fecharMenuSecoes(false);
  focoAntesModal = document.activeElement;
  const payload = {
    meta: {
      arquivo: fase.arquivo,
      data: fase.dataBr,
      hora: fase.horaBr,
      rotulo: fase.rotulo || '',
      observacao: fase.observacao || '',
      origem: fase.origem || 'arquivo'
    },
    skills: fase.skills || [],
    objetivos: fase.objetivos || []
  };
  jsonFaseVisualizado = JSON.stringify(payload, null, 2);
  modalJsonFaseTitulo.textContent = `Arquivo: ${fase.arquivo}`;
  jsonFaseCode.textContent = jsonFaseVisualizado;
  modalJsonFase.hidden = false;
  jsonFaseCode.focus();
}

function fecharModalJsonFase() {
  modalJsonFase.hidden = true;
  if (focoAntesModal && typeof focoAntesModal.focus === 'function') {
    focoAntesModal.focus();
  }
}

function abrirModalConfirmarExclusao(nomeArquivo) {
  fecharMenuSecoes(false);
  focoAntesModal = document.activeElement;
  arquivoParaExcluir = nomeArquivo;
  modalConfirmFaseMsg.textContent = `Deseja excluir permanentemente o arquivo "${nomeArquivo}" do histórico de fases?`;
  modalConfirmacaoFase.hidden = false;
  btnCancelarConfirmFase.focus();
}

function fecharModalConfirmarExclusao() {
  modalConfirmacaoFase.hidden = true;
  arquivoParaExcluir = null;
  if (focoAntesModal && typeof focoAntesModal.focus === 'function') {
    focoAntesModal.focus();
  }
}

// =========================================================
// LEITURA POR VOZ DO RESUMO DE EVOLUÇÃO
// =========================================================

function carregarVozPtEvo() {
  if (!suporteVozEvo) return;
  const vozes = window.speechSynthesis.getVoices();
  vozPortuguesEvo =
    vozes.find((v) => v.lang && v.lang.toLowerCase() === 'pt-br') ||
    vozes.find((v) => v.lang && v.lang.toLowerCase().startsWith('pt')) ||
    null;
}

function gerarTextoResumoVoz() {
  if (!comparacaoAtual) return 'Nenhum dado disponível para leitura.';
  const c = comparacaoAtual;
  const partes = [
    `Resumo da evolução de desempenho. Comparando ${descreverFaseCurta(c.faseBase)} com ${descreverFaseCurta(c.faseComp)}.`,
    `Média de competências em ${c.metricasComp.mediaAtualFormatada} de 5, variação de ${formatarDeltaNumero(c.deltaMediaSkills, ' pontos', 1)}.`,
    `Progresso médio dos objetivos em ${c.metricasComp.progressoMedio} por cento, variação de ${formatarDeltaNumero(c.deltaProgressoObj, ' por cento', 0)}.`,
    `Plano de ação: ${c.grupos.melhorar.length} itens para melhorar, ${c.grupos.aumentar.length} para aumentar, e ${c.grupos.manter.length} para manter.`
  ];
  if (c.grupos.melhorar.length) {
    partes.push(`Prioridades para melhorar: ${c.grupos.melhorar.map((i) => i.nome).join(', ')}.`);
  }
  if (c.grupos.aumentar.length) {
    partes.push(`Itens para aumentar: ${c.grupos.aumentar.map((i) => i.nome).join(', ')}.`);
  }
  if (c.grupos.manter.length) {
    partes.push(`Itens para manter: ${c.grupos.manter.map((i) => i.nome).join(', ')}.`);
  }
  return partes.join(' ');
}

function alternarLeituraVozResumo() {
  if (!suporteVozEvo) {
    alert('Seu navegador não suporta leitura por voz (Web Speech API).');
    return;
  }

  if (estaLendoEvo) {
    window.speechSynthesis.cancel();
    estaLendoEvo = false;
    btnOuvirEvolucao.classList.remove('is-speaking');
    if (labelOuvirEvolucao) labelOuvirEvolucao.textContent = 'Ouvir resumo';
    return;
  }

  window.speechSynthesis.cancel();
  const texto = gerarTextoResumoVoz();
  const utterance = new SpeechSynthesisUtterance(texto);
  utterance.lang = 'pt-BR';
  if (vozPortuguesEvo) utterance.voice = vozPortuguesEvo;
  try {
    const vel = Number(localStorage.getItem(VOICE_RATE_KEY));
    if (Number.isFinite(vel) && vel > 0) utterance.rate = vel;
  } catch (err) {
    // Ignora
  }

  utterance.onstart = () => {
    estaLendoEvo = true;
    btnOuvirEvolucao.classList.add('is-speaking');
    if (labelOuvirEvolucao) labelOuvirEvolucao.textContent = 'Parar leitura';
  };
  utterance.onend = utterance.onerror = () => {
    estaLendoEvo = false;
    btnOuvirEvolucao.classList.remove('is-speaking');
    if (labelOuvirEvolucao) labelOuvirEvolucao.textContent = 'Ouvir resumo';
  };

  window.speechSynthesis.speak(utterance);
}

// =========================================================
// EVENTOS E INICIALIZAÇÃO
// =========================================================

function inicializarEventos() {
  btnSalvarFase?.addEventListener('click', abrirModalSalvarFase);
  btnSalvarFaseSecundario?.addEventListener('click', abrirModalSalvarFase);
  btnVincularPasta?.addEventListener('click', vincularOuDesvincularPastaHistorico);
  btnImportarFases?.addEventListener('click', () => inputImportarFases?.click());
  inputImportarFases?.addEventListener('change', async (e) => {
    await importarArquivosFases(e.target.files);
    e.target.value = '';
  });
  btnOuvirEvolucao?.addEventListener('click', alternarLeituraVozResumo);

  // Dropdown de exibição/ocultação de seções
  btnMenuSecoes?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (menuSecoesDropdown.hidden) {
      abrirMenuSecoes();
    } else {
      fecharMenuSecoes(false);
    }
  });

  document.addEventListener('click', (e) => {
    if (
      menuSecoesDropdown &&
      !menuSecoesDropdown.hidden &&
      !e.target.closest('.evo-sections-menu-wrapper')
    ) {
      fecharMenuSecoes(false);
    }
  });

  document.querySelectorAll('[data-evo-section-toggle]').forEach((checkbox) => {
    checkbox.addEventListener('change', () => {
      const chave = checkbox.dataset.evoSectionToggle;
      if (!Object.prototype.hasOwnProperty.call(EVO_SECOES_PADRAO, chave)) return;
      secoesVisiveis[chave] = checkbox.checked;
      salvarPreferenciaSecoes();
      aplicarVisibilidadeSecoes({ atualizarGraficos: true });
      const estado = checkbox.checked ? 'exibida' : 'ocultada';
      anunciarStatus(`Seção ${EVO_SECOES_NOMES[chave] || chave} ${estado}.`);
    });
  });

  document.querySelectorAll('[data-evo-section-only]').forEach((btn) => {
    btn.addEventListener('click', () => {
      exibirSomenteSecao(btn.dataset.evoSectionOnly);
    });
  });

  btnSecoesTodas?.addEventListener('click', exibirTodasSecoes);
  btnSecoesSoTimeline?.addEventListener('click', () => exibirSomenteSecao('timeline'));
  btnEmptyMostrarTodas?.addEventListener('click', exibirTodasSecoes);
  btnEmptySoTimeline?.addEventListener('click', () => exibirSomenteSecao('timeline'));

  selectFaseBase?.addEventListener('change', () => {
    faseBaseId = selectFaseBase.value;
    renderizarTudoEvolucao();
  });

  selectFaseComparada?.addEventListener('change', () => {
    faseCompId = selectFaseComparada.value;
    renderizarTudoEvolucao();
  });

  btnInverterFases?.addEventListener('click', () => {
    const tmp = faseBaseId;
    faseBaseId = faseCompId;
    faseCompId = tmp;
    renderizarTudoEvolucao();
  });

  btnPresetAnteriorAtual?.addEventListener('click', () => {
    if (fasesSalvas.length >= 1) {
      const ultima = fasesSalvas[fasesSalvas.length - 1];
      const atual = criarFaseVirtualAtual();
      if (!dadosPdiIguais(ultima, atual) || fasesSalvas.length === 1) {
        faseBaseId = ultima.arquivo;
        faseCompId = ID_FASE_ATUAL;
      } else {
        faseBaseId = fasesSalvas[fasesSalvas.length - 2].arquivo;
        faseCompId = ultima.arquivo;
      }
      renderizarTudoEvolucao();
    }
  });

  btnPresetPrimeiraAtual?.addEventListener('click', () => {
    if (fasesSalvas.length >= 1) {
      faseBaseId = fasesSalvas[0].arquivo;
      faseCompId = ID_FASE_ATUAL;
      renderizarTudoEvolucao();
    }
  });

  document.querySelectorAll('[data-timeline-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      abaTimelineAtiva = btn.dataset.timelineTab;
      document.querySelectorAll('[data-timeline-tab]').forEach((b) => {
        const ativo = b === btn;
        b.classList.toggle('is-active', ativo);
        b.setAttribute('aria-selected', String(ativo));
      });
      renderizarGraficoTimeline();
    });
  });

  selectItemTimeline?.addEventListener('change', () => {
    itemTimelineSelecionado = selectItemTimeline.value;
    renderizarGraficoTimeline();
  });

  document.querySelectorAll('[data-compare-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      abaComparativoAtiva = btn.dataset.compareTab;
      document.querySelectorAll('[data-compare-tab]').forEach((b) => {
        const ativo = b === btn;
        b.classList.toggle('is-active', ativo);
        b.setAttribute('aria-selected', String(ativo));
      });
      if (comparacaoAtual) renderizarGraficoComparativo(comparacaoAtual);
    });
  });

  document.querySelectorAll('[data-filter-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      filtroAcaoAtivo = btn.dataset.filterAction;
      document.querySelectorAll('[data-filter-action]').forEach((b) => {
        b.classList.toggle('is-active', b === btn);
      });
      if (comparacaoAtual) renderizarDetalhamento(comparacaoAtual);
    });
  });

  filtroVariacaoSelect?.addEventListener('change', () => {
    filtroVariacaoAtivo = filtroVariacaoSelect.value;
    if (comparacaoAtual) renderizarDetalhamento(comparacaoAtual);
  });

  buscaItensInput?.addEventListener('input', () => {
    buscaTextoAtivo = buscaItensInput.value;
    if (comparacaoAtual) renderizarDetalhamento(comparacaoAtual);
  });

  listaFasesArquivos?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const acao = btn.dataset.action;
    const arquivo = btn.dataset.arquivo;
    const fase = fasesSalvas.find((f) => f.arquivo === arquivo);
    if (!fase) return;

    if (acao === 'set-base') {
      faseBaseId = fase.arquivo;
      renderizarTudoEvolucao();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (acao === 'set-comp') {
      faseCompId = fase.arquivo;
      renderizarTudoEvolucao();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (acao === 'ver-json') {
      abrirModalJsonFase(fase);
    } else if (acao === 'baixar') {
      baixarArquivoSnapshot(fase);
    } else if (acao === 'excluir') {
      abrirModalConfirmarExclusao(fase.arquivo);
    }
  });

  // Modal Salvar Fase
  inputFaseData?.addEventListener('input', atualizarPreviewNomeArquivoModal);
  inputFaseHora?.addEventListener('input', atualizarPreviewNomeArquivoModal);
  btnFecharModalSalvarFase?.addEventListener('click', fecharModalSalvarFase);
  btnCancelarSalvarFase?.addEventListener('click', fecharModalSalvarFase);
  modalSalvarFase?.addEventListener('click', (e) => {
    if (e.target === modalSalvarFase) fecharModalSalvarFase();
  });

  formSalvarFase?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await salvarNovaFase({
        rotulo: inputFaseRotulo.value,
        observacao: inputFaseObservacao.value,
        dataIso: inputFaseData.value,
        hora: inputFaseHora.value
      });
      fecharModalSalvarFase();
    } catch (err) {
      console.error('Erro ao salvar fase:', err);
      atualizarIndicadorHistorico('Erro ao salvar fase', 'error');
      alert('Não foi possível salvar a fase: ' + err.message);
    }
  });

  // Modal Ver JSON
  btnFecharModalJsonFase?.addEventListener('click', fecharModalJsonFase);
  modalJsonFase?.addEventListener('click', (e) => {
    if (e.target === modalJsonFase) fecharModalJsonFase();
  });
  btnCopiarJsonFase?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(jsonFaseVisualizado);
      const original = btnCopiarJsonFase.textContent;
      btnCopiarJsonFase.textContent = 'Copiado!';
      setTimeout(() => { btnCopiarJsonFase.textContent = original; }, 1500);
    } catch (err) {
      alert('Não foi possível copiar automaticamente.');
    }
  });

  // Modal Confirmar Exclusão
  btnCancelarConfirmFase?.addEventListener('click', fecharModalConfirmarExclusao);
  modalConfirmacaoFase?.addEventListener('click', (e) => {
    if (e.target === modalConfirmacaoFase) fecharModalConfirmarExclusao();
  });
  btnConfirmarExclusaoFase?.addEventListener('click', async () => {
    if (!arquivoParaExcluir) return;
    const alvo = arquivoParaExcluir;
    fecharModalConfirmarExclusao();
    try {
      await excluirFaseSalva(alvo);
    } catch (err) {
      console.error('Erro ao excluir fase:', err);
      alert('Não foi possível excluir a fase: ' + err.message);
    }
  });

  // Tecla Escape fecha dropdown, modais ou para leitura
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (menuSecoesDropdown && !menuSecoesDropdown.hidden) {
      fecharMenuSecoes(true);
    } else if (!modalSalvarFase.hidden) {
      fecharModalSalvarFase();
    } else if (!modalJsonFase.hidden) {
      fecharModalJsonFase();
    } else if (!modalConfirmacaoFase.hidden) {
      fecharModalConfirmarExclusao();
    } else if (estaLendoEvo && suporteVozEvo) {
      window.speechSynthesis.cancel();
      estaLendoEvo = false;
      btnOuvirEvolucao.classList.remove('is-speaking');
      if (labelOuvirEvolucao) labelOuvirEvolucao.textContent = 'Ouvir resumo';
    }
  });

  if (suporteVozEvo) {
    carregarVozPtEvo();
    window.speechSynthesis.addEventListener?.('voiceschanged', carregarVozPtEvo);
  }
}

aplicarVisibilidadeSecoes({ atualizarGraficos: false });
inicializarEventos();
carregarDadosEHistorico();

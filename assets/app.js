const STORAGE_KEY = 'pdi_local_v1';
const VOICE_RATE_KEY = 'pdi_voz_velocidade_v1';
const CHART_TYPE_KEY = 'pdi_grafico_tipo_v1';

let chartInstancia = null;
let chartSlideInstancia = null;
let chartSlideObjetivosInstancia = null;
let abaGraficoAtiva = 'competencias'; // 'competencias' | 'objetivos'
let tipoGraficoPreferido = localStorage.getItem(CHART_TYPE_KEY) === 'barras' ? 'barras' : 'radar'; // 'radar' | 'barras'
let revealInstancia = null;
let apresentacaoAberta = false;
let elementoFocoAnterior = null;
let focoAntesConfirmacao = null;
let focoFallbackConfirmacao = null;
let acaoConfirmacaoPendente = null;
let mensagemCancelamentoConfirmacao = 'Ação cancelada.';
let focoAntesApresentacao = null;
let focoAntesBarraVoz = null;
let focoAntesModalSkill = null;
let focoAntesModalObjetivo = null;

// Estado da síntese de voz (Web Speech API)
const suporteVoz = 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
let vozPortugues = null;
let utteranceAtual = null;
let elementoEmLeitura = null;
let estaLendo = false;
let estaPausado = false;
let modoLeituraInterativa = false;
let ultimaLeituraInterativa = { texto: '', instante: 0 };

// Estado da persistência com db.json (servidor local ou File System Access API)
const suporteFilePicker = typeof window.showOpenFilePicker === 'function';
let modoPersistencia = 'local'; // 'local' | 'servidor' | 'arquivo'
let arquivoDbHandle = null;
let filaPersistencia = Promise.resolve();

const btnMenuDados = document.getElementById('btn-menu-dados');
const menuDadosDropdown = document.getElementById('menu-dados-dropdown');
const btnVincularDb = document.getElementById('btn-vincular-db');
const labelVincularDb = document.getElementById('label-vincular-db');
const statusDbSync = document.getElementById('status-db-sync');

function abrirMenuDados() {
  if (!menuDadosDropdown || !btnMenuDados) return;
  fecharMenuApresentar(false);
  menuDadosDropdown.hidden = false;
  btnMenuDados.setAttribute('aria-expanded', 'true');
  const primeiroVisivel = menuDadosDropdown.querySelector('.topbar-dropdown-item:not([hidden])');
  if (primeiroVisivel) primeiroVisivel.focus();
}

function fecharMenuDados(restaurarFoco = false) {
  if (!menuDadosDropdown || !btnMenuDados) return;
  if (menuDadosDropdown.hidden) return;
  menuDadosDropdown.hidden = true;
  btnMenuDados.setAttribute('aria-expanded', 'false');
  if (restaurarFoco) btnMenuDados.focus();
}

function atualizarIndicadorDb(texto, estado = 'local') {
  if (!statusDbSync) return;
  statusDbSync.textContent = texto;
  statusDbSync.classList.remove('is-connected', 'is-saving', 'is-error');
  if (estado === 'connected') statusDbSync.classList.add('is-connected');
  if (estado === 'saving') statusDbSync.classList.add('is-saving');
  if (estado === 'error') statusDbSync.classList.add('is-error');
}

function atualizarBotaoVincularDb() {
  if (!btnVincularDb) return;
  if (modoPersistencia === 'servidor') {
    btnVincularDb.hidden = true;
    return;
  }
  btnVincularDb.hidden = false;
  if (modoPersistencia === 'arquivo' && arquivoDbHandle) {
    if (labelVincularDb) {
      labelVincularDb.textContent = `Desvincular ${arquivoDbHandle.name}`;
    } else {
      btnVincularDb.textContent = `Desvincular ${arquivoDbHandle.name}`;
    }
    btnVincularDb.classList.add('is-linked');
    btnVincularDb.setAttribute('aria-label', `Desvincular arquivo ${arquivoDbHandle.name}`);
  } else {
    if (labelVincularDb) {
      labelVincularDb.textContent = 'Vincular db.json';
    } else {
      btnVincularDb.textContent = 'Vincular db.json';
    }
    btnVincularDb.classList.remove('is-linked');
    btnVincularDb.setAttribute('aria-label', 'Selecionar o arquivo db.json para salvar automaticamente');
  }
}

function dadosValidos(obj) {
  return Boolean(obj && Array.isArray(obj.skills) && Array.isArray(obj.objetivos));
}

function obterDados() {
  const salvo = localStorage.getItem(STORAGE_KEY);
  if (salvo) {
    try {
      const parsed = JSON.parse(salvo);
      if (dadosValidos(parsed)) return parsed;
    } catch (err) {
      // Fallback para DADOS_INICIAIS abaixo
    }
  }
  const inicial = JSON.parse(JSON.stringify(DADOS_INICIAIS));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(inicial));
  return inicial;
}

function enfileirarGravacaoDbJson(dados) {
  if (modoPersistencia === 'local') return;
  const copia = JSON.parse(JSON.stringify({ skills: dados.skills, objetivos: dados.objetivos }));

  filaPersistencia = filaPersistencia
    .catch(() => {})
    .then(async () => {
      if (modoPersistencia === 'servidor') {
        atualizarIndicadorDb('Salvando db.json...', 'saving');
        const resp = await fetch('/api/db', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(copia)
        });
        if (!resp.ok) {
          const detalhe = await resp.text().catch(() => '');
          throw new Error(detalhe || `HTTP ${resp.status}`);
        }
        atualizarIndicadorDb('db.json: Sincronizado (servidor)', 'connected');
      } else if (modoPersistencia === 'arquivo' && arquivoDbHandle) {
        atualizarIndicadorDb(`Salvando ${arquivoDbHandle.name}...`, 'saving');
        if (typeof arquivoDbHandle.queryPermission === 'function') {
          let perm = await arquivoDbHandle.queryPermission({ mode: 'readwrite' });
          if (perm !== 'granted' && typeof arquivoDbHandle.requestPermission === 'function') {
            perm = await arquivoDbHandle.requestPermission({ mode: 'readwrite' });
          }
          if (perm !== 'granted') {
            throw new Error('Permissão de escrita negada no arquivo.');
          }
        }
        const writable = await arquivoDbHandle.createWritable();
        await writable.write(JSON.stringify(copia, null, 2) + '\n');
        await writable.close();
        atualizarIndicadorDb(`db.json: Salvo (${arquivoDbHandle.name})`, 'connected');
      }
    })
    .catch((err) => {
      console.error('Erro ao salvar db.json:', err);
      atualizarIndicadorDb('Erro ao salvar db.json', 'error');
      anunciarStatus('Não foi possível gravar as alterações no arquivo db.json.');
    });
}

function salvarDados(dados, sincronizarArquivo = true) {
  const normalizado = {
    skills: Array.isArray(dados.skills) ? dados.skills : [],
    objetivos: Array.isArray(dados.objetivos) ? dados.objetivos : []
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizado));
  renderizarTudo();
  if (sincronizarArquivo) {
    enfileirarGravacaoDbJson(normalizado);
  }
}

async function vincularOuDesvincularArquivoDb() {
  fecharMenuDados(false);
  if (modoPersistencia === 'arquivo' && arquivoDbHandle) {
    const nome = arquivoDbHandle.name;
    arquivoDbHandle = null;
    modoPersistencia = 'local';
    atualizarBotaoVincularDb();
    atualizarIndicadorDb('Armazenamento local', 'local');
    anunciarStatus(`Arquivo ${nome} desvinculado. Alterações serão salvas apenas no navegador.`);
    return;
  }

  if (!suporteFilePicker) {
    alert(
      'Este navegador não suporta edição direta de arquivos locais.\n\n' +
      'Para salvar automaticamente em db-json/db.json, use Chrome/Edge ou execute "node run/server.js" na pasta do projeto e abra http://localhost:3000.'
    );
    return;
  }

  try {
    const [handle] = await window.showOpenFilePicker({
      multiple: false,
      types: [
        {
          description: 'Arquivo JSON (db.json)',
          accept: { 'application/json': ['.json'] }
        }
      ]
    });

    if (typeof handle.requestPermission === 'function') {
      const perm = await handle.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        alert('É necessário permitir leitura e gravação para atualizar o db.json automaticamente.');
        return;
      }
    }

    const arquivo = await handle.getFile();
    const texto = await arquivo.text();
    const conteudo = JSON.parse(texto);
    if (!dadosValidos(conteudo)) {
      throw new Error('O arquivo selecionado não contém as listas "skills" e "objetivos".');
    }

    arquivoDbHandle = handle;
    modoPersistencia = 'arquivo';
    salvarDados(conteudo, false);
    atualizarBotaoVincularDb();
    atualizarIndicadorDb(`db.json: Vinculado (${handle.name})`, 'connected');
    anunciarStatus(`Arquivo ${handle.name} vinculado. Novas adições e edições serão gravadas automaticamente.`);
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    console.error('Erro ao vincular db.json:', err);
    alert('Não foi possível vincular o arquivo: ' + err.message);
  }
}

async function inicializarPersistencia() {
  atualizarBotaoVincularDb();
  btnVincularDb?.addEventListener('click', vincularOuDesvincularArquivoDb);

  btnMenuDados?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (menuDadosDropdown.hidden) {
      abrirMenuDados();
    } else {
      fecharMenuDados(false);
    }
  });

  document.addEventListener('click', (e) => {
    if (menuDadosDropdown && !menuDadosDropdown.hidden && !e.target.closest('.data-menu-wrapper')) {
      fecharMenuDados(false);
    }
  });

  const ehHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';
  if (!ehHttp) {
    atualizarIndicadorDb('Armazenamento local', 'local');
    return;
  }

  try {
    const resp = await fetch('/api/db', { cache: 'no-store' });
    if (!resp.ok) return;
    const dadosServidor = await resp.json();
    if (!dadosValidos(dadosServidor)) return;

    modoPersistencia = 'servidor';
    salvarDados(dadosServidor, false);
    atualizarBotaoVincularDb();
    atualizarIndicadorDb('db.json: Sincronizado (servidor)', 'connected');
  } catch (err) {
    atualizarIndicadorDb('Armazenamento local', 'local');
  }
}

// =========================================================
// CAMADA 1: ACESSIBILIDADE SEMÂNTICA E DESCRIÇÕES TEXTUAIS
// =========================================================

function escaparHtml(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatarDataBr(dataIso) {
  if (!dataIso || !/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) return dataIso || 'não definido';
  const [ano, mes, dia] = dataIso.split('-');
  const data = new Date(Number(ano), Number(mes) - 1, Number(dia));
  if (Number.isNaN(data.getTime())) return dataIso;
  return `${dia}/${mes}/${ano}`;
}

function formatarDataPorExtenso(dataIso) {
  if (!dataIso || !/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) return dataIso || 'não definido';
  const [ano, mes, dia] = dataIso.split('-').map(Number);
  const data = new Date(ano, mes - 1, dia);
  if (Number.isNaN(data.getTime())) return dataIso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(data);
}

function anunciarStatus(mensagem) {
  const regiaoStatus = document.getElementById('status-acessibilidade');
  if (!regiaoStatus) return;
  regiaoStatus.textContent = '';
  setTimeout(() => {
    regiaoStatus.textContent = mensagem;
  }, 50);
}

function gerarDescricaoSkill(skill) {
  const diferenca = skill.nivelMeta - skill.nivelAtual;
  let situacao = 'meta atingida';
  if (diferenca === 1) {
    situacao = 'falta 1 ponto para atingir a meta';
  } else if (diferenca > 1) {
    situacao = `faltam ${diferenca} pontos para atingir a meta`;
  }
  return `${skill.nome}: nível atual ${skill.nivelAtual} de 5, meta ${skill.nivelMeta} de 5, ${situacao}.`;
}

function gerarDescricaoObjetivo(obj) {
  const prazoExtenso = formatarDataPorExtenso(obj.prazo);
  return `${obj.titulo}: progresso de ${obj.progresso} por cento, com prazo em ${prazoExtenso}.`;
}

const MIN_SKILLS_RADAR = 3;
const MIN_OBJETIVOS_RADAR = 3;

function modoBarrasAutomaticoCompetencias(skills) {
  return Array.isArray(skills) && skills.length > 0 && skills.length < MIN_SKILLS_RADAR && tipoGraficoPreferido === 'radar';
}

function modoBarrasAutomaticoObjetivos(objetivos) {
  return Array.isArray(objetivos) && objetivos.length > 0 && objetivos.length < MIN_OBJETIVOS_RADAR && tipoGraficoPreferido === 'radar';
}

function usarModoBarrasCompetencias(skills) {
  return Array.isArray(skills) && skills.length > 0 && (tipoGraficoPreferido === 'barras' || skills.length < MIN_SKILLS_RADAR);
}

function usarModoBarrasObjetivos(objetivos) {
  return Array.isArray(objetivos) && objetivos.length > 0 && (tipoGraficoPreferido === 'barras' || objetivos.length < MIN_OBJETIVOS_RADAR);
}

function gerarDescricaoRadar(skills) {
  if (!skills.length) {
    return 'Gráfico de competências sem habilidades cadastradas no momento.';
  }
  const total = skills.length;
  const rotuloTotal = total === 1 ? '1 competência cadastrada' : `${total} competências cadastradas`;
  const mediaAtual = skills.reduce((acc, s) => acc + Math.max(0, Math.min(5, Number(s.nivelAtual) || 0)), 0) / total;
  const mediaMeta = skills.reduce((acc, s) => acc + Math.max(0, Math.min(5, Number(s.nivelMeta) || 0)), 0) / total;
  const gapMedio = skills.reduce((acc, s) => acc + Math.max(0, (Number(s.nivelMeta) || 0) - (Number(s.nivelAtual) || 0)), 0) / total;
  const resumoMedia = `Média atual ${formatarNumeroPtBr(mediaAtual)} de 5 e meta média ${formatarNumeroPtBr(mediaMeta)} de 5, com gap médio de ${formatarNumeroPtBr(gapMedio)} pontos.`;
  const detalhes = skills.map(gerarDescricaoSkill).join(' ');
  if (usarModoBarrasCompetencias(skills)) {
    const complemento = modoBarrasAutomaticoCompetencias(skills)
      ? ` O formato radar é exibido automaticamente a partir de ${MIN_SKILLS_RADAR} competências.`
      : '';
    return `Gráfico de barras de progresso comparando nível atual e meta de ${rotuloTotal}. ${resumoMedia}${complemento} ${detalhes}`;
  }
  return `Gráfico radar comparando nível atual e meta de ${rotuloTotal}. ${resumoMedia} ${detalhes}`;
}

function gerarDescricaoRadarObjetivos(objetivos) {
  if (!objetivos.length) {
    return 'Gráfico de objetivos e metas sem objetivos cadastrados no momento.';
  }
  const total = objetivos.length;
  const rotuloTotal = total === 1 ? '1 objetivo cadastrado' : `${total} objetivos cadastrados`;
  const progressoMedio = Math.round(
    objetivos.reduce((acc, o) => acc + Math.max(0, Math.min(100, Number(o.progresso) || 0)), 0) / total
  );
  const resumoMedia = `Progresso médio de ${progressoMedio} por cento na evolução dos objetivos.`;
  const detalhes = objetivos.map(gerarDescricaoObjetivo).join(' ');
  if (usarModoBarrasObjetivos(objetivos)) {
    const complemento = modoBarrasAutomaticoObjetivos(objetivos)
      ? ` O formato radar é exibido automaticamente a partir de ${MIN_OBJETIVOS_RADAR} objetivos.`
      : '';
    return `Gráfico de barras de progresso mostrando o andamento de ${rotuloTotal}. ${resumoMedia}${complemento} ${detalhes}`;
  }
  return `Gráfico radar comparando o progresso atual e a meta de 100 por cento de ${rotuloTotal}. ${resumoMedia} ${detalhes}`;
}

function gerarDescricaoGraficoAtivo(dados) {
  const origem = dados && typeof dados === 'object' && !Array.isArray(dados)
    ? dados
    : obterDados();
  if (abaGraficoAtiva === 'objetivos') {
    return gerarDescricaoRadarObjetivos(origem.objetivos || []);
  }
  return gerarDescricaoRadar(origem.skills || []);
}

function gerarResumoSkills(skills) {
  if (!skills.length) {
    return 'Seção de competências vazia. Nenhuma skill cadastrada.';
  }
  const total = skills.length;
  const rotulo = total === 1 ? '1 competência' : `${total} competências`;
  return `Seção de Skills e Competências. Você possui ${rotulo}: ${skills.map(gerarDescricaoSkill).join(' ')}`;
}

function gerarResumoObjetivos(objetivos) {
  if (!objetivos.length) {
    return 'Seção de objetivos e metas vazia. Nenhum objetivo cadastrado.';
  }
  const total = objetivos.length;
  const rotulo = total === 1 ? '1 objetivo' : `${total} objetivos`;
  return `Seção de Objetivos e Metas. Você possui ${rotulo}: ${objetivos.map(gerarDescricaoObjetivo).join(' ')}`;
}

function gerarResumoCompletoPDI(dados) {
  return [
    'Resumo do seu Plano de Desenvolvimento Individual.',
    gerarDescricaoRadar(dados.skills),
    gerarResumoObjetivos(dados.objetivos)
  ].join(' ');
}

function atualizarDescricaoGrafico(dados) {
  const origem = Array.isArray(dados)
    ? { skills: dados, objetivos: obterDados().objetivos }
    : (dados || obterDados());
  const canvas = document.getElementById('radar-skills');
  const descSr = document.getElementById('descricao-radar');
  const descVisivel = document.getElementById('descricao-radar-visivel');
  const btnOuvirRadar = document.getElementById('btn-ouvir-radar');
  const ehObjetivos = abaGraficoAtiva === 'objetivos';
  const texto = gerarDescricaoGraficoAtivo(origem);

  if (canvas) {
    if (ehObjetivos) {
      const objetivos = origem.objetivos || [];
      const qtd = objetivos.length;
      let resumoCurto = 'Gráfico de objetivos e metas vazio';
      if (usarModoBarrasObjetivos(objetivos)) {
        resumoCurto = `Gráfico de barras de progresso com ${qtd} ${qtd === 1 ? 'objetivo' : 'objetivos'}`;
      } else if (qtd >= MIN_OBJETIVOS_RADAR) {
        resumoCurto = `Gráfico radar de objetivos e metas com ${qtd} objetivos`;
      }
      canvas.setAttribute('aria-label', resumoCurto);
    } else {
      const skills = origem.skills || [];
      const qtd = skills.length;
      let resumoCurto = 'Gráfico de competências vazio';
      if (usarModoBarrasCompetencias(skills)) {
        resumoCurto = `Gráfico de barras comparativo de competências com ${qtd} ${qtd === 1 ? 'habilidade' : 'habilidades'}`;
      } else if (qtd >= MIN_SKILLS_RADAR) {
        resumoCurto = `Gráfico radar de competências com ${qtd} habilidades`;
      }
      canvas.setAttribute('aria-label', resumoCurto);
    }
  }
  if (btnOuvirRadar) {
    const modoBarras = ehObjetivos
      ? usarModoBarrasObjetivos(origem.objetivos || [])
      : usarModoBarrasCompetencias(origem.skills || []);
    const tipoTexto = modoBarras ? 'Barras de progresso' : 'Radar';
    btnOuvirRadar.setAttribute(
      'aria-label',
      ehObjetivos
        ? `Ouvir descrição textual do gráfico ${tipoTexto} de Objetivos e Metas`
        : `Ouvir descrição textual do gráfico ${tipoTexto} de Competências`
    );
  }
  if (descSr) descSr.textContent = texto;
  if (descVisivel) descVisivel.textContent = texto;
}

// =========================================================
// CAMADA 2: LEITURA POR VOZ NO NAVEGADOR (WEB SPEECH API)
// =========================================================

const barraLeituraVoz = document.getElementById('barra-leitura-voz');
const btnToggleVoz = document.getElementById('btn-toggle-voz');
const btnFecharVoz = document.getElementById('btn-fechar-voz');
const btnLerTudo = document.getElementById('btn-ler-tudo');
const btnPausarVoz = document.getElementById('btn-pausar-voz');
const btnPararVoz = document.getElementById('btn-parar-voz');
const btnModoLeitura = document.getElementById('btn-modo-leitura');
const selectVelocidade = document.getElementById('velocidade-voz');
const indicadorVoz = document.getElementById('indicador-voz');

function atualizarEspacoBarraVoz() {
  if (!barraLeituraVoz || barraLeituraVoz.hidden) {
    document.body.style.removeProperty('--a11y-bar-height');
    return;
  }
  const altura = Math.ceil(barraLeituraVoz.getBoundingClientRect().height);
  if (altura > 0) {
    document.body.style.setProperty('--a11y-bar-height', `${altura + 16}px`);
  }
}

function definirFundoBarraVozInerte(ativo) {
  const regioesFundo = [
    document.querySelector('.topbar'),
    document.getElementById('conteudo-principal')
  ];
  regioesFundo.forEach(el => {
    if (!el) return;
    if (ativo) {
      el.setAttribute('aria-hidden', 'true');
      el.setAttribute('inert', '');
    } else {
      el.removeAttribute('aria-hidden');
      el.removeAttribute('inert');
    }
  });
}

function algumModalAberto() {
  return Boolean(
    (modalJson && !modalJson.hidden) ||
    (modalConfirmacao && !modalConfirmacao.hidden) ||
    (modalSkill && !modalSkill.hidden) ||
    (modalObjetivo && !modalObjetivo.hidden)
  );
}

function barraVozEstaAtiva() {
  return Boolean(
    barraLeituraVoz &&
    !barraLeituraVoz.hidden &&
    !apresentacaoAberta &&
    !algumModalAberto()
  );
}

function obterFocaveisBarraVoz() {
  if (!barraLeituraVoz) return [];
  return Array.from(
    barraLeituraVoz.querySelectorAll(
      'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
    )
  );
}

function manterFocoNaBarraVoz() {
  if (!barraVozEstaAtiva()) return;
  if (!barraLeituraVoz.contains(document.activeElement)) {
    barraLeituraVoz.focus({ preventScroll: true });
  }
}

function abrirBarraVoz(moverFoco = true) {
  if (!barraLeituraVoz) return;
  const jaEstavaAberta = !barraLeituraVoz.hidden;
  if (!jaEstavaAberta) {
    focoAntesBarraVoz = document.activeElement;
    fecharMenuDados(false);
    fecharMenuApresentar(false);
    barraLeituraVoz.hidden = false;
    document.body.classList.add('voz-barra-aberta');
    definirFundoBarraVozInerte(true);
    if (btnToggleVoz) btnToggleVoz.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(atualizarEspacoBarraVoz);
    if (moverFoco) {
      barraLeituraVoz.focus({ preventScroll: true });
    }
  }
}

function fecharBarraVoz(restaurarFoco = true) {
  if (!barraLeituraVoz || barraLeituraVoz.hidden) return;
  barraLeituraVoz.hidden = true;
  document.body.classList.remove('voz-barra-aberta');
  document.body.style.removeProperty('--a11y-bar-height');
  definirFundoBarraVozInerte(false);
  if (btnToggleVoz) btnToggleVoz.setAttribute('aria-expanded', 'false');
  if (restaurarFoco) {
    const destinoFoco = (focoAntesBarraVoz && document.contains(focoAntesBarraVoz) && typeof focoAntesBarraVoz.focus === 'function')
      ? focoAntesBarraVoz
      : btnToggleVoz;
    if (destinoFoco) destinoFoco.focus();
  }
  focoAntesBarraVoz = null;
}

function alternarBarraVoz() {
  if (!barraLeituraVoz) return;
  if (barraLeituraVoz.hidden) {
    abrirBarraVoz(true);
    anunciarStatus('Controles de leitura por voz exibidos na parte inferior. Use o botão Fechar para sair.');
  } else {
    fecharBarraVoz(true);
    anunciarStatus('Controles de leitura por voz fechados.');
  }
}

function carregarVozPortugues() {
  if (!suporteVoz) return;
  const vozes = window.speechSynthesis.getVoices();
  if (!vozes.length) return;
  vozPortugues =
    vozes.find(v => v.lang && v.lang.toLowerCase() === 'pt-br') ||
    vozes.find(v => v.lang && v.lang.toLowerCase().startsWith('pt')) ||
    null;
}

function obterVelocidadeVoz() {
  if (!selectVelocidade) return 1;
  const valor = Number(selectVelocidade.value);
  return Number.isFinite(valor) && valor > 0 ? valor : 1;
}

function limparDestaqueLeitura() {
  if (elementoEmLeitura) {
    elementoEmLeitura.classList.remove('lendo-agora');
    elementoEmLeitura = null;
  }
}

function atualizarControlesVoz() {
  if (!suporteVoz) return;
  if (btnToggleVoz) {
    btnToggleVoz.classList.toggle('is-speaking', estaLendo && !estaPausado);
    btnToggleVoz.classList.toggle('is-interactive', modoLeituraInterativa);
  }
  const focoEstavaEmControleDesabilitado =
    !estaLendo && (document.activeElement === btnPausarVoz || document.activeElement === btnPararVoz);
  if (btnPausarVoz) {
    btnPausarVoz.disabled = !estaLendo;
    btnPausarVoz.textContent = estaPausado ? 'Retomar' : 'Pausar';
  }
  if (btnPararVoz) {
    btnPararVoz.disabled = !estaLendo;
  }
  if (focoEstavaEmControleDesabilitado) {
    manterFocoNaBarraVoz();
  }
  if (indicadorVoz) {
    indicadorVoz.classList.toggle('is-speaking', estaLendo && !estaPausado);
    if (!estaLendo) {
      indicadorVoz.textContent = modoLeituraInterativa
        ? 'Modo ler ao focar/clicar ativo'
        : 'Pronto para leitura';
    } else if (estaPausado) {
      indicadorVoz.textContent = 'Leitura pausada';
    } else {
      indicadorVoz.textContent = 'Lendo em voz alta...';
    }
  }
}

function pararLeituraVoz(anunciar = false) {
  if (!suporteVoz) return;
  window.speechSynthesis.cancel();
  utteranceAtual = null;
  estaLendo = false;
  estaPausado = false;
  limparDestaqueLeitura();
  atualizarControlesVoz();
  if (anunciar) anunciarStatus('Leitura por voz interrompida.');
}

function falarTexto(texto, elementoDestaque = null, abrirBarra = true) {
  if (!suporteVoz) {
    anunciarStatus('Seu navegador não oferece suporte à leitura por voz.');
    return;
  }
  const limpo = String(texto || '').replace(/\s+/g, ' ').trim();
  if (!limpo) return;

  if (abrirBarra && !apresentacaoAberta && !algumModalAberto()) {
    abrirBarraVoz(true);
  }

  window.speechSynthesis.cancel();
  limparDestaqueLeitura();

  if (!vozPortugues) carregarVozPortugues();

  const utterance = new SpeechSynthesisUtterance(limpo);
  utterance.lang = vozPortugues?.lang || 'pt-BR';
  if (vozPortugues) utterance.voice = vozPortugues;
  utterance.rate = obterVelocidadeVoz();
  utterance.pitch = 1;

  utteranceAtual = utterance;

  utterance.onstart = () => {
    if (utteranceAtual !== utterance) return;
    estaLendo = true;
    estaPausado = false;
    if (elementoDestaque) {
      elementoEmLeitura = elementoDestaque;
      elementoEmLeitura.classList.add('lendo-agora');
    }
    atualizarControlesVoz();
  };

  utterance.onpause = () => {
    if (utteranceAtual !== utterance) return;
    estaPausado = true;
    atualizarControlesVoz();
  };

  utterance.onresume = () => {
    if (utteranceAtual !== utterance) return;
    estaPausado = false;
    atualizarControlesVoz();
  };

  utterance.onend = () => {
    if (utteranceAtual !== utterance) return;
    utteranceAtual = null;
    estaLendo = false;
    estaPausado = false;
    limparDestaqueLeitura();
    atualizarControlesVoz();
  };

  utterance.onerror = () => {
    if (utteranceAtual !== utterance) return;
    utteranceAtual = null;
    estaLendo = false;
    estaPausado = false;
    limparDestaqueLeitura();
    atualizarControlesVoz();
  };

  estaLendo = true;
  estaPausado = false;
  atualizarControlesVoz();
  window.speechSynthesis.speak(utterance);
}

function alternarPausaVoz() {
  if (!suporteVoz || !estaLendo) return;
  if (estaPausado) {
    window.speechSynthesis.resume();
    estaPausado = false;
    atualizarControlesVoz();
    anunciarStatus('Leitura retomada.');
  } else {
    window.speechSynthesis.pause();
    estaPausado = true;
    atualizarControlesVoz();
    anunciarStatus('Leitura pausada.');
  }
}

function obterTextoAcessivelElemento(el) {
  if (!el) return '';

  if (el.id === 'radar-skills') {
    return gerarDescricaoGraficoAtivo(obterDados());
  }

  if (el.matches('input, select, textarea')) {
    const label = el.id ? document.querySelector(`label[for="${el.id}"]`) : null;
    const nomeCampo = label ? label.textContent.trim() : (el.getAttribute('aria-label') || el.placeholder || 'Campo');
    const valor = el.tagName === 'SELECT'
      ? (el.options[el.selectedIndex]?.text || el.value)
      : el.value;
    return valor ? `${nomeCampo}. Valor atual: ${valor}.` : `${nomeCampo}. Campo vazio.`;
  }

  const itemLista = el.closest('li[data-descricao-voz]');
  if (itemLista && !el.closest('button')) {
    return itemLista.dataset.descricaoVoz;
  }

  const ariaLabel = el.getAttribute('aria-label');
  if (ariaLabel) return ariaLabel.trim();

  const texto = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  return texto;
}

function tratarLeituraInterativa(alvo) {
  if (!modoLeituraInterativa || !suporteVoz || !alvo) return;

  // Não sobrescreve os botões que já executam ou interrompem leitura por voz
  if (alvo === barraLeituraVoz || alvo.closest('#btn-toggle-voz, #btn-fechar-voz, #btn-ler-tudo, #btn-pausar-voz, #btn-parar-voz, #btn-modo-leitura, #btn-ouvir-radar, #btn-ouvir-skills, #btn-ouvir-objetivos, #btn-ouvir-json, #btn-ouvir-slide, .btn-ouvir-item')) {
    return;
  }

  const elementoAlvo = alvo.closest(
    'button, a, input, select, textarea, summary, canvas, h1, h2, li[data-descricao-voz], .chart-description-text'
  );
  if (!elementoAlvo) return;

  const texto = obterTextoAcessivelElemento(elementoAlvo);
  if (!texto) return;

  const agora = Date.now();
  if (ultimaLeituraInterativa.texto === texto && agora - ultimaLeituraInterativa.instante < 400) {
    return;
  }
  ultimaLeituraInterativa = { texto, instante: agora };

  falarTexto(texto, elementoAlvo, false);
}

function inicializarControlesVoz() {
  btnToggleVoz?.addEventListener('click', alternarBarraVoz);
  btnFecharVoz?.addEventListener('click', () => {
    fecharBarraVoz(true);
    anunciarStatus('Controles de leitura por voz fechados.');
  });
  window.addEventListener('resize', atualizarEspacoBarraVoz);

  // Mantém o foco preso na section de leitura por voz até o usuário clicar em Fechar
  document.addEventListener('mousedown', (e) => {
    if (barraVozEstaAtiva() && !barraLeituraVoz.contains(e.target)) {
      e.preventDefault();
      manterFocoNaBarraVoz();
    }
  }, true);

  document.addEventListener('focusin', (e) => {
    if (barraVozEstaAtiva() && !barraLeituraVoz.contains(e.target)) {
      barraLeituraVoz.focus({ preventScroll: true });
    }
  }, true);

  barraLeituraVoz?.addEventListener('focusout', (e) => {
    if (e.relatedTarget && barraLeituraVoz.contains(e.relatedTarget)) return;
    setTimeout(manterFocoNaBarraVoz, 0);
  });

  if (!suporteVoz) {
    [btnLerTudo, btnPausarVoz, btnPararVoz, btnModoLeitura, selectVelocidade,
      document.getElementById('btn-ouvir-radar'),
      document.getElementById('btn-ouvir-skills'),
      document.getElementById('btn-ouvir-objetivos'),
      document.getElementById('btn-ouvir-json'),
      document.getElementById('btn-ouvir-slide')
    ].forEach(el => {
      if (el) el.disabled = true;
    });
    if (indicadorVoz) indicadorVoz.textContent = 'Leitura por voz indisponível neste navegador';
    return;
  }

  carregarVozPortugues();
  if (typeof window.speechSynthesis.addEventListener === 'function') {
    window.speechSynthesis.addEventListener('voiceschanged', carregarVozPortugues);
  } else {
    window.speechSynthesis.onvoiceschanged = carregarVozPortugues;
  }

  const velocidadeSalva = localStorage.getItem(VOICE_RATE_KEY);
  if (velocidadeSalva && selectVelocidade) {
    selectVelocidade.value = velocidadeSalva;
  }

  if (selectVelocidade) {
    selectVelocidade.addEventListener('change', () => {
      localStorage.setItem(VOICE_RATE_KEY, selectVelocidade.value);
      anunciarStatus(`Velocidade da leitura alterada para ${selectVelocidade.value} vezes.`);
    });
  }

  if (btnLerTudo) {
    btnLerTudo.addEventListener('click', () => {
      falarTexto(gerarResumoCompletoPDI(obterDados()), document.getElementById('conteudo-principal'));
    });
  }

  if (btnPausarVoz) {
    btnPausarVoz.addEventListener('click', alternarPausaVoz);
  }

  if (btnPararVoz) {
    btnPararVoz.addEventListener('click', () => pararLeituraVoz(true));
  }

  if (btnModoLeitura) {
    btnModoLeitura.addEventListener('click', () => {
      modoLeituraInterativa = !modoLeituraInterativa;
      btnModoLeitura.setAttribute('aria-pressed', String(modoLeituraInterativa));
      btnModoLeitura.textContent = modoLeituraInterativa
        ? 'Ler ao focar/clicar: Ativado'
        : 'Ler ao focar/clicar: Desativado';
      atualizarControlesVoz();
      const msg = modoLeituraInterativa
        ? 'Modo ler ao focar ou clicar ativado. Clique ou navegue com Tab para ouvir os elementos.'
        : 'Modo ler ao focar ou clicar desativado.';
      anunciarStatus(msg);
      if (modoLeituraInterativa) {
        falarTexto(msg);
      } else {
        pararLeituraVoz(false);
      }
    });
  }

  document.getElementById('btn-ouvir-radar')?.addEventListener('click', () => {
    const secao = document.querySelector('.chart-section');
    falarTexto(gerarDescricaoGraficoAtivo(obterDados()), secao);
  });

  document.getElementById('btn-ouvir-skills')?.addEventListener('click', () => {
    const secao = document.getElementById('lista-skills')?.closest('.card');
    falarTexto(gerarResumoSkills(obterDados().skills), secao);
  });

  document.getElementById('btn-ouvir-objetivos')?.addEventListener('click', () => {
    const secao = document.getElementById('lista-objetivos')?.closest('.card');
    falarTexto(gerarResumoObjetivos(obterDados().objetivos), secao);
  });

  document.getElementById('btn-ouvir-json')?.addEventListener('click', () => {
    const dados = obterDados();
    const resumo = `Visualização do arquivo de dados. ${gerarResumoSkills(dados.skills)} ${gerarResumoObjetivos(dados.objetivos)}`;
    falarTexto(resumo, document.getElementById('json-viewer-code'));
  });

  document.addEventListener('focusin', (e) => tratarLeituraInterativa(e.target));
  document.addEventListener('click', (e) => tratarLeituraInterativa(e.target));
  window.addEventListener('beforeunload', () => pararLeituraVoz(false));

  atualizarControlesVoz();
}

function ouvirSkill(id, botao) {
  const skill = obterDados().skills.find(s => s.id === id);
  if (!skill) return;
  const item = botao ? botao.closest('li') : null;
  falarTexto(`Competência ${gerarDescricaoSkill(skill)}`, item);
}

function ouvirObjetivo(id, botao) {
  const obj = obterDados().objetivos.find(o => o.id === id);
  if (!obj) return;
  const item = botao ? botao.closest('li') : null;
  falarTexto(`Objetivo ${gerarDescricaoObjetivo(obj)}`, item);
}

// =========================================================
// ÍCONES SVG PARA BOTÕES DE AÇÃO (SKILLS E OBJETIVOS)
// =========================================================

const ICONES = {
  adicionar: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14"/></svg>',
  atualizar: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 6 9 17l-5-5"/></svg>',
  ouvir: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
  editar: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>',
  excluir: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>'
};

// =========================================================
// MODAL E CRUD DE SKILLS
// =========================================================

const modalSkill = document.getElementById('modal-skill');
const modalSkillTitulo = document.getElementById('modal-skill-titulo');
const formSkill = document.getElementById('form-skill');
const skillIdInput = document.getElementById('skill-id');
const skillNomeInput = document.getElementById('skill-nome');
const skillAtualInput = document.getElementById('skill-atual');
const skillAtualRange = document.getElementById('skill-atual-range');
const skillMetaInput = document.getElementById('skill-meta');
const skillMetaRange = document.getElementById('skill-meta-range');
const btnSalvarSkill = document.getElementById('btn-salvar-skill');
const btnNovaSkill = document.getElementById('btn-nova-skill');
const btnFecharModalSkill = document.getElementById('btn-fechar-modal-skill');
const btnCancelarSkill = document.getElementById('btn-cancelar-skill');
const skillPreviewTexto = document.getElementById('skill-preview-texto');
const skillPreviewBadge = document.getElementById('skill-preview-badge');
const skillPreviewMetaBar = document.getElementById('skill-preview-meta-bar');
const skillPreviewAtualBar = document.getElementById('skill-preview-atual-bar');

function limitarNumero(valor, min, max, padrao) {
  const num = Number(valor);
  if (!Number.isFinite(num)) return padrao;
  return Math.max(min, Math.min(max, num));
}

function atualizarPreviewSkill() {
  const atual = limitarNumero(skillAtualInput?.value, 1, 5, 1);
  const meta = limitarNumero(skillMetaInput?.value, 1, 5, 1);
  const diff = meta - atual;
  const pctAtual = Math.round((atual / 5) * 100);
  const pctMeta = Math.round((meta / 5) * 100);

  if (skillPreviewTexto) {
    skillPreviewTexto.textContent = `Nível atual: ${atual}/5 | Meta: ${meta}/5`;
  }
  if (skillPreviewBadge) {
    skillPreviewBadge.classList.remove('badge-success', 'badge-progress', 'badge-warning');
    if (diff <= 0) {
      skillPreviewBadge.classList.add('badge-success');
      skillPreviewBadge.textContent = 'Meta atingida';
    } else if (diff === 1) {
      skillPreviewBadge.classList.add('badge-progress');
      skillPreviewBadge.textContent = 'Falta 1 pt';
    } else {
      skillPreviewBadge.classList.add('badge-warning');
      skillPreviewBadge.textContent = `Faltam ${diff} pts`;
    }
  }
  if (skillPreviewMetaBar) skillPreviewMetaBar.style.width = `${pctMeta}%`;
  if (skillPreviewAtualBar) skillPreviewAtualBar.style.width = `${pctAtual}%`;
}

function abrirModalSkill(id = null) {
  if (!modalSkill || !formSkill) return;
  fecharMenuDados(false);
  fecharMenuApresentar(false);
  focoAntesModalSkill = document.activeElement;

  const editando = id !== null && id !== undefined;
  if (editando) {
    const skill = obterDados().skills.find(s => s.id === id);
    if (!skill) return;
    skillIdInput.value = skill.id;
    skillNomeInput.value = skill.nome;
    skillAtualInput.value = skill.nivelAtual;
    if (skillAtualRange) skillAtualRange.value = skill.nivelAtual;
    skillMetaInput.value = skill.nivelMeta;
    if (skillMetaRange) skillMetaRange.value = skill.nivelMeta;
    if (modalSkillTitulo) modalSkillTitulo.textContent = 'Editar competência';
    if (btnSalvarSkill) btnSalvarSkill.textContent = 'Salvar alterações';
  } else {
    formSkill.reset();
    skillIdInput.value = '';
    skillAtualInput.value = 3;
    if (skillAtualRange) skillAtualRange.value = 3;
    skillMetaInput.value = 5;
    if (skillMetaRange) skillMetaRange.value = 5;
    if (modalSkillTitulo) modalSkillTitulo.textContent = 'Nova competência';
    if (btnSalvarSkill) btnSalvarSkill.textContent = 'Adicionar competência';
  }

  atualizarPreviewSkill();
  modalSkill.hidden = false;
  definirFundoInerte(true);
  skillNomeInput.focus();
  anunciarStatus(
    editando
      ? `Janela aberta para editar competência ${skillNomeInput.value}.`
      : 'Janela aberta para adicionar nova competência.'
  );
}

function fecharModalSkill(anunciarCancelamento = false, focoDestino = null) {
  if (!modalSkill || modalSkill.hidden) return;
  modalSkill.hidden = true;
  formSkill.reset();
  skillIdInput.value = '';
  definirFundoInerte(false);

  const destino =
    (focoDestino && document.contains(focoDestino) && typeof focoDestino.focus === 'function')
      ? focoDestino
      : (focoAntesModalSkill && document.contains(focoAntesModalSkill) && typeof focoAntesModalSkill.focus === 'function')
        ? focoAntesModalSkill
        : btnNovaSkill;
  focoAntesModalSkill = null;
  if (destino && typeof destino.focus === 'function') {
    destino.focus();
  }
  if (anunciarCancelamento) {
    anunciarStatus('Edição de competência cancelada.');
  }
}

skillAtualRange?.addEventListener('input', () => {
  skillAtualInput.value = skillAtualRange.value;
  atualizarPreviewSkill();
});

skillAtualInput?.addEventListener('input', () => {
  if (skillAtualInput.value !== '' && skillAtualRange) {
    skillAtualRange.value = limitarNumero(skillAtualInput.value, 1, 5, 1);
  }
  atualizarPreviewSkill();
});

skillMetaRange?.addEventListener('input', () => {
  skillMetaInput.value = skillMetaRange.value;
  atualizarPreviewSkill();
});

skillMetaInput?.addEventListener('input', () => {
  if (skillMetaInput.value !== '' && skillMetaRange) {
    skillMetaRange.value = limitarNumero(skillMetaInput.value, 1, 5, 1);
  }
  atualizarPreviewSkill();
});

btnNovaSkill?.addEventListener('click', () => abrirModalSkill());
btnFecharModalSkill?.addEventListener('click', () => fecharModalSkill(true));
btnCancelarSkill?.addEventListener('click', () => fecharModalSkill(true));
modalSkill?.addEventListener('click', (e) => {
  if (e.target === modalSkill) fecharModalSkill(true);
});

formSkill.addEventListener('submit', (e) => {
  e.preventDefault();
  const dados = obterDados();
  const id = skillIdInput.value;
  const nome = skillNomeInput.value.trim();
  if (!nome) {
    skillNomeInput.focus();
    return;
  }
  const nivelAtual = limitarNumero(skillAtualInput.value, 1, 5, 1);
  const nivelMeta = limitarNumero(skillMetaInput.value, 1, 5, 1);

  const editando = Boolean(id);
  const idSalvo = editando ? Number(id) : Date.now();
  if (editando) {
    const idx = dados.skills.findIndex(s => s.id === idSalvo);
    if (idx !== -1) dados.skills[idx] = { id: idSalvo, nome, nivelAtual, nivelMeta };
  } else {
    dados.skills.push({ id: idSalvo, nome, nivelAtual, nivelMeta });
  }

  salvarDados(dados);
  const botaoFoco = editando
    ? document.querySelector(`[data-edit-skill="${idSalvo}"]`)
    : btnNovaSkill;
  fecharModalSkill(false, botaoFoco);
  anunciarStatus(
    editando
      ? `Competência ${nome} atualizada. Nível atual ${nivelAtual} de 5, meta ${nivelMeta} de 5.`
      : `Competência ${nome} adicionada. Nível atual ${nivelAtual} de 5, meta ${nivelMeta} de 5.`
  );
});

function editarSkill(id) {
  abrirModalSkill(id);
}

function excluirSkillConfirmada(id) {
  const dados = obterDados();
  const removida = dados.skills.find(s => s.id === id);
  dados.skills = dados.skills.filter(s => s.id !== id);
  if (skillIdInput.value === String(id)) {
    fecharModalSkill(false, btnNovaSkill);
  }
  salvarDados(dados);
  if (removida) {
    anunciarStatus(`Competência ${removida.nome} excluída.`);
  }
}

function removerSkill(id) {
  const skill = obterDados().skills.find(s => s.id === id);
  if (!skill) return;
  abrirModalConfirmacao({
    titulo: 'Excluir competência',
    mensagem: 'Tem certeza de que deseja remover esta competência? Esta ação não pode ser desfeita.',
    detalhe: skill.nome,
    textoConfirmar: 'Sim, excluir',
    mensagemCancelamento: 'Exclusão cancelada.',
    focoFallback: btnNovaSkill,
    aoConfirmar: () => excluirSkillConfirmada(id)
  });
}

// =========================================================
// MODAL E CRUD DE OBJETIVOS E METAS
// =========================================================

const modalObjetivo = document.getElementById('modal-objetivo');
const modalObjetivoTitulo = document.getElementById('modal-objetivo-titulo');
const formObjetivo = document.getElementById('form-objetivo');
const objIdInput = document.getElementById('obj-id');
const objTituloInput = document.getElementById('obj-titulo');
const objProgressoInput = document.getElementById('obj-progresso');
const objProgressoRange = document.getElementById('obj-progresso-range');
const objPrazoInput = document.getElementById('obj-prazo');
const btnSalvarObj = document.getElementById('btn-salvar-obj');
const btnNovoObjetivo = document.getElementById('btn-novo-objetivo');
const btnFecharModalObjetivo = document.getElementById('btn-fechar-modal-objetivo');
const btnCancelarObjetivo = document.getElementById('btn-cancelar-objetivo');
const objPreviewTexto = document.getElementById('obj-preview-texto');
const objPreviewBadge = document.getElementById('obj-preview-badge');
const objPreviewBar = document.getElementById('obj-preview-bar');

function atualizarPreviewObjetivo() {
  const progresso = limitarNumero(objProgressoInput?.value, 0, 100, 0);
  const prazoFormatado = formatarDataBr(objPrazoInput?.value);

  if (objPreviewTexto) {
    objPreviewTexto.textContent = `Progresso: ${progresso}% | Prazo: ${prazoFormatado}`;
  }
  if (objPreviewBadge) {
    objPreviewBadge.classList.remove('badge-success', 'badge-progress', 'badge-warning');
    if (progresso >= 100) {
      objPreviewBadge.classList.add('badge-success');
      objPreviewBadge.textContent = 'Concluído';
    } else if (progresso >= 30) {
      objPreviewBadge.classList.add('badge-progress');
      objPreviewBadge.textContent = 'Em andamento';
    } else {
      objPreviewBadge.classList.add('badge-warning');
      objPreviewBadge.textContent = 'Iniciando';
    }
  }
  if (objPreviewBar) objPreviewBar.style.width = `${progresso}%`;
}

function abrirModalObjetivo(id = null) {
  if (!modalObjetivo || !formObjetivo) return;
  fecharMenuDados(false);
  fecharMenuApresentar(false);
  focoAntesModalObjetivo = document.activeElement;

  const editando = id !== null && id !== undefined;
  if (editando) {
    const obj = obterDados().objetivos.find(o => o.id === id);
    if (!obj) return;
    objIdInput.value = obj.id;
    objTituloInput.value = obj.titulo;
    objProgressoInput.value = obj.progresso;
    if (objProgressoRange) objProgressoRange.value = obj.progresso;
    objPrazoInput.value = obj.prazo;
    if (modalObjetivoTitulo) modalObjetivoTitulo.textContent = 'Editar objetivo e meta';
    if (btnSalvarObj) btnSalvarObj.textContent = 'Salvar alterações';
  } else {
    formObjetivo.reset();
    objIdInput.value = '';
    objProgressoInput.value = 0;
    if (objProgressoRange) objProgressoRange.value = 0;
    if (modalObjetivoTitulo) modalObjetivoTitulo.textContent = 'Novo objetivo e meta';
    if (btnSalvarObj) btnSalvarObj.textContent = 'Adicionar objetivo';
  }

  atualizarPreviewObjetivo();
  modalObjetivo.hidden = false;
  definirFundoInerte(true);
  objTituloInput.focus();
  anunciarStatus(
    editando
      ? `Janela aberta para editar objetivo ${objTituloInput.value}.`
      : 'Janela aberta para adicionar novo objetivo ou meta.'
  );
}

function fecharModalObjetivo(anunciarCancelamento = false, focoDestino = null) {
  if (!modalObjetivo || modalObjetivo.hidden) return;
  modalObjetivo.hidden = true;
  formObjetivo.reset();
  objIdInput.value = '';
  definirFundoInerte(false);

  const destino =
    (focoDestino && document.contains(focoDestino) && typeof focoDestino.focus === 'function')
      ? focoDestino
      : (focoAntesModalObjetivo && document.contains(focoAntesModalObjetivo) && typeof focoAntesModalObjetivo.focus === 'function')
        ? focoAntesModalObjetivo
        : btnNovoObjetivo;
  focoAntesModalObjetivo = null;
  if (destino && typeof destino.focus === 'function') {
    destino.focus();
  }
  if (anunciarCancelamento) {
    anunciarStatus('Edição de objetivo cancelada.');
  }
}

objProgressoRange?.addEventListener('input', () => {
  objProgressoInput.value = objProgressoRange.value;
  atualizarPreviewObjetivo();
});

objProgressoInput?.addEventListener('input', () => {
  if (objProgressoInput.value !== '' && objProgressoRange) {
    objProgressoRange.value = limitarNumero(objProgressoInput.value, 0, 100, 0);
  }
  atualizarPreviewObjetivo();
});

objPrazoInput?.addEventListener('input', atualizarPreviewObjetivo);
objPrazoInput?.addEventListener('change', atualizarPreviewObjetivo);

btnNovoObjetivo?.addEventListener('click', () => abrirModalObjetivo());
btnFecharModalObjetivo?.addEventListener('click', () => fecharModalObjetivo(true));
btnCancelarObjetivo?.addEventListener('click', () => fecharModalObjetivo(true));
modalObjetivo?.addEventListener('click', (e) => {
  if (e.target === modalObjetivo) fecharModalObjetivo(true);
});

formObjetivo.addEventListener('submit', (e) => {
  e.preventDefault();
  const dados = obterDados();
  const id = objIdInput.value;
  const titulo = objTituloInput.value.replace(/\s+/g, ' ').trim();
  if (!titulo) {
    objTituloInput.focus();
    return;
  }
  const progresso = limitarNumero(objProgressoInput.value, 0, 100, 0);
  const prazo = objPrazoInput.value;

  const editando = Boolean(id);
  const idSalvo = editando ? Number(id) : Date.now();
  if (editando) {
    const idx = dados.objetivos.findIndex(o => o.id === idSalvo);
    if (idx !== -1) dados.objetivos[idx] = { id: idSalvo, titulo, progresso, prazo };
  } else {
    dados.objetivos.push({ id: idSalvo, titulo, progresso, prazo });
  }

  salvarDados(dados);
  const botaoFoco = editando
    ? document.querySelector(`[data-edit-obj="${idSalvo}"]`)
    : btnNovoObjetivo;
  fecharModalObjetivo(false, botaoFoco);
  anunciarStatus(
    editando
      ? `Objetivo ${titulo} atualizado com ${progresso} por cento de progresso.`
      : `Objetivo ${titulo} adicionado com ${progresso} por cento de progresso.`
  );
});

function editarObjetivo(id) {
  abrirModalObjetivo(id);
}

function excluirObjetivoConfirmado(id) {
  const dados = obterDados();
  const removido = dados.objetivos.find(o => o.id === id);
  dados.objetivos = dados.objetivos.filter(o => o.id !== id);
  if (objIdInput.value === String(id)) {
    fecharModalObjetivo(false, btnNovoObjetivo);
  }
  salvarDados(dados);
  if (removido) {
    anunciarStatus(`Objetivo ${removido.titulo} excluído.`);
  }
}

function removerObjetivo(id) {
  const obj = obterDados().objetivos.find(o => o.id === id);
  if (!obj) return;
  abrirModalConfirmacao({
    titulo: 'Excluir objetivo',
    mensagem: 'Tem certeza de que deseja remover este objetivo? Esta ação não pode ser desfeita.',
    detalhe: obj.titulo,
    textoConfirmar: 'Sim, excluir',
    mensagemCancelamento: 'Exclusão cancelada.',
    focoFallback: btnNovoObjetivo,
    aoConfirmar: () => excluirObjetivoConfirmado(id)
  });
}

// =========================================================
// RENDERIZAÇÃO DA INTERFACE E GRÁFICO
// =========================================================

function renderizarTudo() {
  const dados = obterDados();

  const ulSkills = document.getElementById('lista-skills');
  if (!dados.skills.length) {
    ulSkills.innerHTML = '<li class="empty-list-message">Nenhuma competência cadastrada.</li>';
  } else {
    ulSkills.innerHTML = dados.skills.map(s => {
      const nomeSeguro = escaparHtml(s.nome);
      const atual = Math.max(0, Math.min(5, Number(s.nivelAtual) || 0));
      const meta = Math.max(0, Math.min(5, Number(s.nivelMeta) || 0));
      const diff = meta - atual;
      const pctAtual = Math.round((atual / 5) * 100);
      const pctMeta = Math.round((meta / 5) * 100);
      let badgeClass = 'badge-success';
      let badgeTexto = 'Meta atingida';
      if (diff === 1) {
        badgeClass = 'badge-progress';
        badgeTexto = 'Falta 1 pt';
      } else if (diff > 1) {
        badgeClass = 'badge-warning';
        badgeTexto = `Faltam ${diff} pts`;
      }
      const descVoz = escaparHtml(`Competência ${gerarDescricaoSkill(s)}`);
      return `
        <li data-descricao-voz="${descVoz}">
          <div class="item-info">
            <div class="item-title-row">
              <strong>${nomeSeguro}</strong>
              <span class="item-status-badge ${badgeClass}">${badgeTexto}</span>
            </div>
            <small class="item-details">
              Nível Atual: <span aria-hidden="true">${atual}/5</span><span class="sr-only">${atual} de 5</span>
              | Meta: <span aria-hidden="true">${meta}/5</span><span class="sr-only">${meta} de 5</span>
            </small>
            <div
              class="item-progress-track"
              role="progressbar"
              aria-label="Evolução da competência ${nomeSeguro}"
              aria-valuemin="0"
              aria-valuemax="5"
              aria-valuenow="${atual}"
              aria-valuetext="Nível atual ${atual} de 5, meta ${meta} de 5"
              title="Nível atual: ${atual}/5 | Meta: ${meta}/5"
            >
              <div class="item-progress-meta" style="width: ${pctMeta}%"></div>
              <div class="item-progress-fill is-skill" style="width: ${pctAtual}%"></div>
            </div>
          </div>
          <div class="item-actions">
            <button type="button" class="btn-listen-sm btn-ouvir-item btn-icon" onclick="ouvirSkill(${s.id}, this)" aria-label="Ouvir detalhes da competência ${nomeSeguro}" data-tooltip="Ouvir" ${suporteVoz ? '' : 'disabled'}>
              ${ICONES.ouvir}
            </button>
            <button type="button" class="btn-edit btn-icon" data-edit-skill="${s.id}" onclick="editarSkill(${s.id})" aria-label="Editar competência ${nomeSeguro}" data-tooltip="Editar">
              ${ICONES.editar}
            </button>
            <button type="button" class="btn-danger btn-icon" onclick="removerSkill(${s.id})" aria-label="Excluir competência ${nomeSeguro}" data-tooltip="Excluir">
              ${ICONES.excluir}
            </button>
          </div>
        </li>
      `;
    }).join('');
  }

  const ulObj = document.getElementById('lista-objetivos');
  if (!dados.objetivos.length) {
    ulObj.innerHTML = '<li class="empty-list-message">Nenhum objetivo cadastrado.</li>';
  } else {
    ulObj.innerHTML = dados.objetivos.map(o => {
      const tituloSeguro = escaparHtml(o.titulo);
      const progresso = Math.max(0, Math.min(100, Number(o.progresso) || 0));
      const prazoSeguro = escaparHtml(formatarDataBr(o.prazo));
      const prazoExtenso = escaparHtml(formatarDataPorExtenso(o.prazo));
      let badgeClass = 'badge-warning';
      let badgeTexto = 'Iniciando';
      if (progresso >= 100) {
        badgeClass = 'badge-success';
        badgeTexto = 'Concluído';
      } else if (progresso >= 30) {
        badgeClass = 'badge-progress';
        badgeTexto = 'Em andamento';
      }
      const descVoz = escaparHtml(`Objetivo ${gerarDescricaoObjetivo(o)}`);
      return `
        <li data-descricao-voz="${descVoz}">
          <div class="item-info">
            <div class="item-title-row">
              <strong>${tituloSeguro}</strong>
              <span class="item-status-badge ${badgeClass}">${badgeTexto}</span>
            </div>
            <small class="item-details">
              Progresso: ${progresso}% | Prazo: <span aria-hidden="true">${prazoSeguro}</span><span class="sr-only">${prazoExtenso}</span>
            </small>
            <div
              class="item-progress-track"
              role="progressbar"
              aria-label="Progresso do objetivo ${tituloSeguro}"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow="${progresso}"
              aria-valuetext="${progresso} por cento concluído"
              title="Progresso: ${progresso}%"
            >
              <div class="item-progress-fill is-obj" style="width: ${progresso}%"></div>
            </div>
          </div>
          <div class="item-actions">
            <button type="button" class="btn-listen-sm btn-ouvir-item btn-icon" onclick="ouvirObjetivo(${o.id}, this)" aria-label="Ouvir detalhes do objetivo ${tituloSeguro}" data-tooltip="Ouvir" ${suporteVoz ? '' : 'disabled'}>
              ${ICONES.ouvir}
            </button>
            <button type="button" class="btn-edit btn-icon" data-edit-obj="${o.id}" onclick="editarObjetivo(${o.id})" aria-label="Editar objetivo ${tituloSeguro}" data-tooltip="Editar">
              ${ICONES.editar}
            </button>
            <button type="button" class="btn-danger btn-icon" onclick="removerObjetivo(${o.id})" aria-label="Excluir objetivo ${tituloSeguro}" data-tooltip="Excluir">
              ${ICONES.excluir}
            </button>
          </div>
        </li>
      `;
    }).join('');
  }

  atualizarGrafico(dados);
  atualizarDescricaoGrafico(dados);
}

function truncarRotuloGrafico(texto, maxCaracteres = 32) {
  const limpo = String(texto || '').replace(/\s+/g, ' ').trim();
  if (limpo.length <= maxCaracteres) return limpo;
  const corte = limpo.slice(0, maxCaracteres - 1);
  const ultimoEspaco = corte.lastIndexOf(' ');
  const base = ultimoEspaco >= Math.floor(maxCaracteres * 0.55)
    ? corte.slice(0, ultimoEspaco)
    : corte;
  return `${base.trimEnd()}…`;
}

function quebrarRotuloGrafico(texto, limiteLinha = 18) {
  const limpo = String(texto || '').trim();
  if (limpo.length <= limiteLinha) return limpo;

  const palavras = limpo.split(/\s+/);
  const linhas = [];
  let atual = '';

  palavras.forEach(palavra => {
    if (!atual) {
      atual = palavra;
    } else if ((atual + ' ' + palavra).length <= limiteLinha) {
      atual += ' ' + palavra;
    } else {
      linhas.push(atual);
      atual = palavra;
    }
  });
  if (atual) linhas.push(atual);
  return linhas.length > 1 ? linhas : limpo;
}

function criarPluginTrilhoBarras(corTrilho, raio = 6) {
  return {
    id: 'trilhoBarrasProgresso',
    beforeDatasetsDraw(chart) {
      if (chart.config.type !== 'bar' || chart.options.indexAxis !== 'y') return;
      const { ctx, chartArea } = chart;
      if (!chartArea) return;
      const larguraTotal = chartArea.right - chartArea.left;
      if (larguraTotal <= 0) return;

      ctx.save();
      ctx.fillStyle = corTrilho;
      chart.data.datasets.forEach((_, datasetIndex) => {
        if (!chart.isDatasetVisible(datasetIndex)) return;
        const meta = chart.getDatasetMeta(datasetIndex);
        meta.data.forEach(barra => {
          const altura = barra.height || 0;
          if (altura <= 0) return;
          const y = barra.y - altura / 2;
          const r = Math.min(raio, altura / 2, larguraTotal / 2);
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(chartArea.left, y, larguraTotal, altura, r);
          } else {
            ctx.rect(chartArea.left, y, larguraTotal, altura);
          }
          ctx.fill();
        });
      });
      ctx.restore();
    }
  };
}

function criarPluginRotulosBarra(corTexto, tamanhoFonte = 12, formatadorValor = (valor) => `${valor}/5`) {
  return {
    id: 'rotulosValoresBarra',
    afterDatasetsDraw(chart) {
      if (chart.config.type !== 'bar') return;
      const { ctx } = chart;
      ctx.save();
      ctx.font = `600 ${tamanhoFonte}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = corTexto;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      chart.data.datasets.forEach((dataset, datasetIndex) => {
        if (!chart.isDatasetVisible(datasetIndex)) return;
        const meta = chart.getDatasetMeta(datasetIndex);
        meta.data.forEach((barra, index) => {
          const valor = dataset.data[index];
          if (valor === null || valor === undefined) return;
          ctx.fillText(formatadorValor(valor), barra.x + 8, barra.y);
        });
      });

      ctx.restore();
    }
  };
}

function criarConfiguracaoGraficoCompetencias(skills, { tema = 'claro', animar = true, responsivo = true } = {}) {
  const escuro = tema === 'escuro';
  const modoBarras = usarModoBarrasCompetencias(skills);
  const nomesCompletos = skills.map(s => String(s.nome || ''));
  const labels = nomesCompletos.map(nome => quebrarRotuloGrafico(nome, modoBarras ? 24 : 18));
  const dadosAtual = skills.map(s => Math.max(0, Math.min(5, Number(s.nivelAtual) || 0)));
  const dadosMeta = skills.map(s => Math.max(0, Math.min(5, Number(s.nivelMeta) || 0)));

  const corTextoPrincipal = escuro ? '#f8fafc' : '#1e293b';
  const corTextoSecundario = escuro ? '#cbd5e1' : '#475569';
  const corGrade = escuro ? 'rgba(148, 163, 184, 0.25)' : 'rgba(148, 163, 184, 0.32)';
  const corBordaPonto = escuro ? '#0f172a' : '#ffffff';

  const tooltipConfig = {
    backgroundColor: escuro ? 'rgba(15, 23, 42, 0.95)' : 'rgba(15, 23, 42, 0.92)',
    titleColor: '#f8fafc',
    bodyColor: '#e2e8f0',
    padding: 10,
    cornerRadius: 8,
    callbacks: {
      title(items) {
        if (!items.length) return '';
        return nomesCompletos[items[0].dataIndex] || items[0].label;
      },
      label(context) {
        const valor = modoBarras ? context.parsed.x : context.parsed.r;
        return ` ${context.dataset.label}: ${valor}/5`;
      }
    }
  };

  if (modoBarras) {
    return {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Nível Atual',
            data: dadosAtual,
            backgroundColor: escuro ? 'rgba(56, 189, 248, 0.88)' : 'rgba(37, 99, 235, 0.86)',
            borderColor: escuro ? '#38bdf8' : '#1d4ed8',
            borderWidth: 1.5,
            borderRadius: 6,
            borderSkipped: false,
            maxBarThickness: escuro ? 34 : 26,
            barPercentage: 0.78,
            categoryPercentage: skills.length === 1 ? 0.55 : 0.66
          },
          {
            label: 'Meta',
            data: dadosMeta,
            backgroundColor: escuro ? 'rgba(52, 211, 153, 0.82)' : 'rgba(16, 185, 129, 0.78)',
            borderColor: escuro ? '#34d399' : '#059669',
            borderWidth: 1.5,
            borderRadius: 6,
            borderSkipped: false,
            maxBarThickness: escuro ? 34 : 26,
            barPercentage: 0.78,
            categoryPercentage: skills.length === 1 ? 0.55 : 0.66
          }
        ]
      },
      options: {
        indexAxis: 'y',
        responsive: responsivo,
        maintainAspectRatio: false,
        devicePixelRatio: (!responsivo && !animar) ? 2 : undefined,
        animation: animar ? { duration: 350 } : false,
        layout: {
          padding: {
            top: escuro ? 12 : 4,
            bottom: escuro ? 18 : 6,
            left: escuro ? 10 : 4,
            right: escuro ? 48 : 42
          }
        },
        plugins: {
          legend: {
            position: 'top',
            labels: {
              color: corTextoPrincipal,
              usePointStyle: true,
              pointStyle: 'rectRounded',
              font: { size: escuro ? 14 : 13, weight: '600' },
              padding: 16
            }
          },
          tooltip: tooltipConfig
        },
        scales: {
          x: {
            min: 0,
            max: 5,
            border: { display: false },
            grid: { color: corGrade },
            ticks: {
              stepSize: 1,
              color: corTextoSecundario,
              font: { size: escuro ? 13 : 12, weight: '500' }
            }
          },
          y: {
            border: { display: false },
            grid: { display: false },
            ticks: {
              color: corTextoPrincipal,
              padding: 8,
              font: { size: escuro ? 14 : 13, weight: '600' }
            }
          }
        }
      },
      plugins: [
        criarPluginTrilhoBarras(escuro ? 'rgba(148, 163, 184, 0.14)' : 'rgba(226, 232, 240, 0.65)', 6),
        criarPluginRotulosBarra(corTextoPrincipal, escuro ? 13 : 12)
      ]
    };
  }

  return {
    type: 'radar',
    data: {
      labels,
      datasets: [
        {
          label: 'Nível Atual',
          data: dadosAtual,
          backgroundColor: escuro ? 'rgba(56, 189, 248, 0.28)' : 'rgba(37, 99, 235, 0.24)',
          borderColor: escuro ? '#38bdf8' : '#2563eb',
          pointBackgroundColor: escuro ? '#38bdf8' : '#2563eb',
          pointBorderColor: corBordaPonto,
          pointBorderWidth: escuro ? 2 : 1.5,
          pointRadius: escuro ? 5 : 4.5,
          pointHoverRadius: escuro ? 7 : 6.5,
          borderWidth: escuro ? 3 : 2.5
        },
        {
          label: 'Meta',
          data: dadosMeta,
          backgroundColor: escuro ? 'rgba(52, 211, 153, 0.14)' : 'rgba(16, 185, 129, 0.12)',
          borderColor: escuro ? '#34d399' : '#10b981',
          borderDash: [6, 4],
          pointStyle: 'rectRot',
          pointBackgroundColor: escuro ? '#34d399' : '#10b981',
          pointBorderColor: corBordaPonto,
          pointBorderWidth: escuro ? 2 : 1.5,
          pointRadius: escuro ? 6 : 5.5,
          pointHoverRadius: escuro ? 8 : 7.5,
          borderWidth: escuro ? 3 : 2.5
        }
      ]
    },
    options: {
      responsive: responsivo,
      maintainAspectRatio: false,
      devicePixelRatio: (!responsivo && !animar) ? 2 : undefined,
      animation: animar ? { duration: 400 } : false,
      layout: {
        padding: escuro
          ? { top: 4, bottom: 12, left: 12, right: 12 }
          : { top: 4, bottom: 8, left: 12, right: 12 }
      },
      plugins: {
        legend: {
          position: 'top',
          labels: {
            color: corTextoPrincipal,
            usePointStyle: true,
            font: { size: escuro ? 14 : 13, weight: '600' },
            padding: 14
          }
        },
        tooltip: tooltipConfig
      },
      scales: {
        r: {
          min: 0,
          max: 5,
          ticks: {
            stepSize: 1,
            color: corTextoSecundario,
            backdropColor: 'transparent',
            font: { size: escuro ? 12 : 11, weight: '600' }
          },
          grid: { color: corGrade },
          angleLines: { color: corGrade },
          pointLabels: {
            color: escuro ? '#f1f5f9' : '#1e293b',
            padding: 8,
            font: { size: escuro ? 14 : 12, weight: '600' }
          }
        }
      }
    }
  };
}

function criarConfiguracaoGraficoObjetivos(objetivos, { tema = 'claro', animar = true, responsivo = true } = {}) {
  const escuro = tema === 'escuro';
  const modoBarras = usarModoBarrasObjetivos(objetivos);
  const titulosCompletos = objetivos.map(o => String(o.titulo || ''));
  const prazosFormatados = objetivos.map(o => formatarDataBr(o.prazo));
  const labels = titulosCompletos.map(titulo =>
    quebrarRotuloGrafico(
      truncarRotuloGrafico(titulo, modoBarras ? 42 : 30),
      modoBarras ? 24 : 16
    )
  );
  const dadosProgresso = objetivos.map(o => Math.max(0, Math.min(100, Number(o.progresso) || 0)));
  const dadosMeta = objetivos.map(() => 100);

  const corTextoPrincipal = escuro ? '#f8fafc' : '#1e293b';
  const corTextoSecundario = escuro ? '#cbd5e1' : '#475569';
  const corGrade = escuro ? 'rgba(148, 163, 184, 0.25)' : 'rgba(148, 163, 184, 0.32)';
  const corBordaPonto = escuro ? '#0f172a' : '#ffffff';

  const tooltipConfig = {
    backgroundColor: escuro ? 'rgba(15, 23, 42, 0.95)' : 'rgba(15, 23, 42, 0.92)',
    titleColor: '#f8fafc',
    bodyColor: '#e2e8f0',
    padding: 10,
    cornerRadius: 8,
    callbacks: {
      title(items) {
        if (!items.length) return '';
        return titulosCompletos[items[0].dataIndex] || items[0].label;
      },
      label(context) {
        const valor = modoBarras ? context.parsed.x : context.parsed.r;
        return ` ${context.dataset.label}: ${valor}%`;
      },
      afterBody(items) {
        if (!items.length) return [];
        const idx = items[0].dataIndex;
        const progresso = dadosProgresso[idx];
        const linhas = [`Prazo: ${prazosFormatados[idx]}`];
        if (progresso >= 100) {
          linhas.push('Status: Concluído');
        } else {
          linhas.push(`Restante: ${100 - progresso}%`);
        }
        return linhas;
      }
    }
  };

  if (modoBarras) {
    return {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Progresso Atual (%)',
            data: dadosProgresso,
            backgroundColor: escuro ? 'rgba(52, 211, 153, 0.88)' : 'rgba(16, 185, 129, 0.85)',
            borderColor: escuro ? '#34d399' : '#059669',
            borderWidth: 1.5,
            borderRadius: 6,
            borderSkipped: false,
            maxBarThickness: escuro ? 38 : 30,
            barPercentage: 0.72,
            categoryPercentage: objetivos.length === 1 ? 0.5 : 0.62
          }
        ]
      },
      options: {
        indexAxis: 'y',
        responsive: responsivo,
        maintainAspectRatio: false,
        devicePixelRatio: (!responsivo && !animar) ? 2 : undefined,
        animation: animar ? { duration: 350 } : false,
        layout: {
          padding: {
            top: escuro ? 12 : 4,
            bottom: escuro ? 18 : 6,
            left: escuro ? 10 : 4,
            right: escuro ? 56 : 48
          }
        },
        plugins: {
          legend: {
            position: 'top',
            labels: {
              color: corTextoPrincipal,
              usePointStyle: true,
              pointStyle: 'rectRounded',
              font: { size: escuro ? 14 : 13, weight: '600' },
              padding: 16
            }
          },
          tooltip: tooltipConfig
        },
        scales: {
          x: {
            min: 0,
            max: 100,
            border: { display: false },
            grid: { color: corGrade },
            ticks: {
              stepSize: 20,
              color: corTextoSecundario,
              font: { size: escuro ? 13 : 12, weight: '500' },
              callback: (value) => `${value}%`
            }
          },
          y: {
            border: { display: false },
            grid: { display: false },
            ticks: {
              color: corTextoPrincipal,
              padding: 8,
              font: { size: escuro ? 14 : 13, weight: '600' }
            }
          }
        }
      },
      plugins: [
        criarPluginTrilhoBarras(escuro ? 'rgba(148, 163, 184, 0.14)' : 'rgba(226, 232, 240, 0.7)', 6),
        criarPluginRotulosBarra(corTextoPrincipal, escuro ? 13 : 12, (valor) => `${valor}%`)
      ]
    };
  }

  return {
    type: 'radar',
    data: {
      labels,
      datasets: [
        {
          label: 'Progresso Atual (%)',
          data: dadosProgresso,
          backgroundColor: escuro ? 'rgba(52, 211, 153, 0.28)' : 'rgba(16, 185, 129, 0.24)',
          borderColor: escuro ? '#34d399' : '#10b981',
          pointBackgroundColor: escuro ? '#34d399' : '#10b981',
          pointBorderColor: corBordaPonto,
          pointBorderWidth: escuro ? 2 : 1.5,
          pointRadius: escuro ? 5 : 4.5,
          pointHoverRadius: escuro ? 7 : 6.5,
          borderWidth: escuro ? 3 : 2.5
        },
        {
          label: 'Meta (100%)',
          data: dadosMeta,
          backgroundColor: escuro ? 'rgba(129, 140, 248, 0.10)' : 'rgba(99, 102, 241, 0.08)',
          borderColor: escuro ? '#818cf8' : '#6366f1',
          borderDash: [6, 4],
          pointStyle: 'rectRot',
          pointBackgroundColor: escuro ? '#818cf8' : '#6366f1',
          pointBorderColor: corBordaPonto,
          pointBorderWidth: escuro ? 2 : 1.5,
          pointRadius: escuro ? 5 : 4.5,
          pointHoverRadius: escuro ? 7 : 6.5,
          borderWidth: escuro ? 2.5 : 2
        }
      ]
    },
    options: {
      responsive: responsivo,
      maintainAspectRatio: false,
      devicePixelRatio: (!responsivo && !animar) ? 2 : undefined,
      animation: animar ? { duration: 400 } : false,
      layout: {
        padding: escuro
          ? { top: 4, bottom: 12, left: 12, right: 12 }
          : { top: 4, bottom: 8, left: 12, right: 12 }
      },
      plugins: {
        legend: {
          position: 'top',
          labels: {
            color: corTextoPrincipal,
            usePointStyle: true,
            font: { size: escuro ? 14 : 13, weight: '600' },
            padding: 14
          }
        },
        tooltip: tooltipConfig
      },
      scales: {
        r: {
          min: 0,
          max: 100,
          ticks: {
            stepSize: 20,
            color: corTextoSecundario,
            backdropColor: 'transparent',
            font: { size: escuro ? 12 : 11, weight: '600' },
            callback: (value) => `${value}%`
          },
          grid: { color: corGrade },
          angleLines: { color: corGrade },
          pointLabels: {
            color: escuro ? '#f1f5f9' : '#1e293b',
            padding: 8,
            font: { size: escuro ? 13 : 12, weight: '600' }
          }
        }
      }
    }
  };
}

function atualizarCabecalhoAbasGrafico(dados = null) {
  const origem = dados && typeof dados === 'object' && !Array.isArray(dados)
    ? dados
    : obterDados();
  const tituloRadar = document.getElementById('titulo-radar');
  const painel = document.getElementById('painel-grafico-radar');
  const tabs = Array.from(document.querySelectorAll('.chart-tab[data-chart-tab]'));
  const btnTipoRadar = document.getElementById('btn-tipo-radar');
  const btnTipoBarras = document.getElementById('btn-tipo-barras');
  const ehObjetivos = abaGraficoAtiva === 'objetivos';
  const itens = ehObjetivos ? (origem.objetivos || []) : (origem.skills || []);
  const minimoRadar = ehObjetivos ? MIN_OBJETIVOS_RADAR : MIN_SKILLS_RADAR;
  const semItens = !itens.length;
  const modoBarras = ehObjetivos
    ? usarModoBarrasObjetivos(itens)
    : usarModoBarrasCompetencias(itens);
  const mostrarComoBarras = semItens ? tipoGraficoPreferido === 'barras' : modoBarras;

  if (tituloRadar) {
    if (ehObjetivos) {
      tituloRadar.textContent = mostrarComoBarras
        ? 'Barras de Progresso — Objetivos e Metas'
        : 'Radar de Objetivos e Metas';
    } else {
      tituloRadar.textContent = mostrarComoBarras
        ? 'Barras de Progresso — Competências'
        : 'Radar de Competências';
    }
  }

  let abaAtivaEl = null;
  tabs.forEach(tab => {
    const ativa = tab.dataset.chartTab === abaGraficoAtiva;
    tab.classList.toggle('is-active', ativa);
    tab.setAttribute('aria-selected', String(ativa));
    tab.setAttribute('tabindex', ativa ? '0' : '-1');
    if (ativa) abaAtivaEl = tab;
  });

  if (painel && abaAtivaEl) {
    painel.setAttribute('aria-labelledby', abaAtivaEl.id);
  }

  if (btnTipoRadar) {
    const radarDisponivel = itens.length >= minimoRadar;
    const radarAtivo = !mostrarComoBarras && radarDisponivel;
    btnTipoRadar.disabled = !radarDisponivel;
    btnTipoRadar.classList.toggle('is-active', radarAtivo);
    btnTipoRadar.setAttribute('aria-pressed', String(radarAtivo));
    btnTipoRadar.title = radarDisponivel
      ? 'Exibir em gráfico radar'
      : `Adicione pelo menos ${minimoRadar} ${ehObjetivos ? 'objetivos' : 'competências'} para exibir o formato radar`;
  }

  if (btnTipoBarras) {
    const barrasAtivo = !semItens && mostrarComoBarras;
    btnTipoBarras.disabled = semItens;
    btnTipoBarras.classList.toggle('is-active', barrasAtivo);
    btnTipoBarras.setAttribute('aria-pressed', String(barrasAtivo));
    btnTipoBarras.title = 'Exibir em barras de progresso';
  }
}

function alternarAbaGrafico(novaAba, { moverFoco = false, anunciar = true } = {}) {
  const abaNormalizada = novaAba === 'objetivos' ? 'objetivos' : 'competencias';
  const mudou = abaGraficoAtiva !== abaNormalizada;
  abaGraficoAtiva = abaNormalizada;

  const dados = obterDados();
  atualizarCabecalhoAbasGrafico(dados);
  atualizarGrafico(dados);
  atualizarDescricaoGrafico(dados);

  if (moverFoco) {
    const abaEl = document.querySelector(`.chart-tab[data-chart-tab="${abaGraficoAtiva}"]`);
    if (abaEl) abaEl.focus();
  }

  if (anunciar && mudou) {
    const ehObjetivos = abaGraficoAtiva === 'objetivos';
    const modoBarras = ehObjetivos
      ? usarModoBarrasObjetivos(dados.objetivos)
      : usarModoBarrasCompetencias(dados.skills);
    const tipoLabel = modoBarras ? 'barras de progresso' : 'radar';
    anunciarStatus(
      ehObjetivos
        ? `Exibindo gráfico de ${tipoLabel} de Objetivos e Metas.`
        : `Exibindo gráfico de ${tipoLabel} de Competências.`
    );
  }
}

function alterarTipoGrafico(novoTipo, { anunciar = true } = {}) {
  const tipoNormalizado = novoTipo === 'barras' ? 'barras' : 'radar';
  const dados = obterDados();
  const ehObjetivos = abaGraficoAtiva === 'objetivos';
  const itens = ehObjetivos ? dados.objetivos : dados.skills;
  const minimoRadar = ehObjetivos ? MIN_OBJETIVOS_RADAR : MIN_SKILLS_RADAR;

  if (tipoNormalizado === 'radar' && itens.length < minimoRadar) {
    if (anunciar) {
      anunciarStatus(`Adicione pelo menos ${minimoRadar} ${ehObjetivos ? 'objetivos' : 'competências'} para exibir o formato radar.`);
    }
    return;
  }

  const mudou = tipoGraficoPreferido !== tipoNormalizado;
  tipoGraficoPreferido = tipoNormalizado;
  try {
    localStorage.setItem(CHART_TYPE_KEY, tipoGraficoPreferido);
  } catch (err) {
    // Ignora caso localStorage esteja indisponível
  }

  atualizarCabecalhoAbasGrafico(dados);
  atualizarGrafico(dados);
  atualizarDescricaoGrafico(dados);

  if (anunciar && mudou) {
    anunciarStatus(
      tipoGraficoPreferido === 'barras'
        ? 'Visualização do gráfico alterada para barras de progresso.'
        : 'Visualização do gráfico alterada para radar.'
    );
  }
}

function inicializarAbasGrafico() {
  const tablist = document.querySelector('.chart-tabs[role="tablist"]');
  const tabs = Array.from(document.querySelectorAll('.chart-tab[data-chart-tab]'));
  const botoesTipo = Array.from(document.querySelectorAll('.chart-type-btn[data-chart-type]'));

  if (tablist && tabs.length) {
    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        alternarAbaGrafico(tab.dataset.chartTab, { moverFoco: false, anunciar: true });
      });
    });

    tablist.addEventListener('keydown', (e) => {
      const indiceAtual = tabs.indexOf(document.activeElement);
      if (indiceAtual === -1) return;

      let proximoIndice = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        proximoIndice = (indiceAtual + 1) % tabs.length;
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        proximoIndice = (indiceAtual - 1 + tabs.length) % tabs.length;
      } else if (e.key === 'Home') {
        proximoIndice = 0;
      } else if (e.key === 'End') {
        proximoIndice = tabs.length - 1;
      }

      if (proximoIndice !== null) {
        e.preventDefault();
        alternarAbaGrafico(tabs[proximoIndice].dataset.chartTab, { moverFoco: true, anunciar: true });
      }
    });
  }

  botoesTipo.forEach(btn => {
    btn.addEventListener('click', () => {
      alterarTipoGrafico(btn.dataset.chartType, { anunciar: true });
    });
  });

  atualizarCabecalhoAbasGrafico();
}

function atualizarResumoMediaSkills(skills, exibir) {
  const container = document.getElementById('resumo-media-skills');
  if (!container) return;

  const lista = Array.isArray(skills) ? skills : [];
  if (!exibir || !lista.length) {
    container.hidden = true;
    return;
  }

  const total = lista.length;
  const mediaAtual = lista.reduce((acc, s) => acc + Math.max(0, Math.min(5, Number(s.nivelAtual) || 0)), 0) / total;
  const mediaMeta = lista.reduce((acc, s) => acc + Math.max(0, Math.min(5, Number(s.nivelMeta) || 0)), 0) / total;
  const gapMedio = lista.reduce((acc, s) => acc + Math.max(0, (Number(s.nivelMeta) || 0) - (Number(s.nivelAtual) || 0)), 0) / total;
  const naMeta = lista.filter(s => Number(s.nivelAtual) >= Number(s.nivelMeta)).length;

  const mediaAtualFmt = formatarNumeroPtBr(mediaAtual);
  const mediaMetaFmt = formatarNumeroPtBr(mediaMeta);
  const gapMedioFmt = formatarNumeroPtBr(gapMedio);
  const pctAtual = Math.round((mediaAtual / 5) * 100);
  const pctMeta = Math.round((mediaMeta / 5) * 100);

  const atualEl = document.getElementById('resumo-skills-atual');
  const metaValorEl = document.getElementById('resumo-skills-meta-valor');
  const gapEl = document.getElementById('resumo-skills-gap');
  const metaTextoEl = document.getElementById('resumo-skills-meta');
  const atualBarraEl = document.getElementById('resumo-skills-atual-barra');
  const metaBarraEl = document.getElementById('resumo-skills-meta-barra');
  const trilhoEl = document.getElementById('resumo-skills-trilho');

  if (atualEl) atualEl.textContent = mediaAtualFmt;
  if (metaValorEl) metaValorEl.textContent = `/ ${mediaMetaFmt}`;
  if (gapEl) gapEl.textContent = `${gapMedioFmt} pt`;
  if (metaTextoEl) metaTextoEl.textContent = `${naMeta} de ${total} na meta`;
  if (atualBarraEl) atualBarraEl.style.width = `${pctAtual}%`;
  if (metaBarraEl) metaBarraEl.style.width = `${pctMeta}%`;
  if (trilhoEl) {
    trilhoEl.setAttribute('aria-valuenow', mediaAtual.toFixed(1));
    trilhoEl.setAttribute(
      'aria-valuetext',
      `Média atual ${mediaAtualFmt} de 5, meta média ${mediaMetaFmt} de 5, gap médio ${gapMedioFmt} pontos`
    );
  }

  container.hidden = false;
}

function atualizarResumoProgressoObjetivos(objetivos, exibir) {
  const container = document.getElementById('resumo-progresso-objetivos');
  if (!container) return;

  const lista = Array.isArray(objetivos) ? objetivos : [];
  if (!exibir || !lista.length) {
    container.hidden = true;
    return;
  }

  const total = lista.length;
  const progressoMedio = Math.round(
    lista.reduce((acc, o) => acc + Math.max(0, Math.min(100, Number(o.progresso) || 0)), 0) / total
  );
  const concluidos = lista.filter(o => Number(o.progresso) >= 100).length;
  const emAndamento = Math.max(0, total - concluidos);

  const valorEl = document.getElementById('resumo-progresso-valor');
  const metaEl = document.getElementById('resumo-progresso-meta');
  const barraEl = document.getElementById('resumo-progresso-barra');
  const trilhoEl = document.getElementById('resumo-progresso-trilho');

  if (valorEl) valorEl.textContent = `${progressoMedio}%`;
  if (metaEl) metaEl.textContent = `${concluidos} de ${total} concluído(s) · ${emAndamento} em andamento`;
  if (barraEl) barraEl.style.width = `${progressoMedio}%`;
  if (trilhoEl) {
    trilhoEl.setAttribute('aria-valuenow', String(progressoMedio));
    trilhoEl.setAttribute('aria-valuetext', `${progressoMedio} por cento na evolução dos objetivos`);
  }

  container.hidden = false;
}

function atualizarGrafico(dados) {
  if (typeof Chart === 'undefined') return;
  const origem = Array.isArray(dados)
    ? { skills: dados, objetivos: obterDados().objetivos }
    : (dados || obterDados());
  const ehObjetivos = abaGraficoAtiva === 'objetivos';
  const itens = ehObjetivos ? (origem.objetivos || []) : (origem.skills || []);

  atualizarCabecalhoAbasGrafico(origem);
  atualizarResumoMediaSkills(origem.skills || [], !ehObjetivos);
  atualizarResumoProgressoObjetivos(origem.objetivos || [], ehObjetivos);

  const canvas = document.getElementById('radar-skills');
  const wrapper = document.getElementById('radar-canvas-wrapper');
  const avisoModo = document.getElementById('aviso-modo-grafico');
  const estadoVazio = document.getElementById('radar-empty-state');

  if (chartInstancia) {
    chartInstancia.destroy();
    chartInstancia = null;
  }

  const semItens = !itens.length;
  const modoBarras = ehObjetivos
    ? usarModoBarrasObjetivos(itens)
    : usarModoBarrasCompetencias(itens);
  const modoBarrasAuto = ehObjetivos
    ? modoBarrasAutomaticoObjetivos(itens)
    : modoBarrasAutomaticoCompetencias(itens);

  if (estadoVazio) {
    estadoVazio.textContent = ehObjetivos
      ? 'Nenhum objetivo cadastrado. Adicione objetivos abaixo para visualizar o gráfico.'
      : 'Nenhuma competência cadastrada. Adicione skills abaixo para visualizar o gráfico.';
    estadoVazio.hidden = !semItens;
  }
  if (wrapper) {
    wrapper.hidden = semItens;
    wrapper.classList.toggle('is-bar-mode', modoBarras);
    wrapper.classList.toggle('is-single-skill', itens.length === 1);
    if (!semItens && modoBarras) {
      const alturaPorItem = ehObjetivos ? 58 : 68;
      const alturaCalculada = Math.max(180, itens.length * alturaPorItem + 76);
      wrapper.style.height = `${alturaCalculada}px`;
    } else {
      wrapper.style.removeProperty('height');
    }
  }
  if (avisoModo) {
    avisoModo.classList.toggle('is-obj', ehObjetivos);
    if (modoBarrasAuto) {
      if (ehObjetivos) {
        const falta = MIN_OBJETIVOS_RADAR - itens.length;
        const textoFalta = falta === 1 ? 'mais 1 objetivo' : `mais ${falta} objetivos`;
        avisoModo.textContent = `Visualização adaptada para barras de progresso: com menos de ${MIN_OBJETIVOS_RADAR} objetivos o radar vira uma linha. Adicione ${textoFalta} para liberar o formato radar.`;
      } else {
        const falta = MIN_SKILLS_RADAR - itens.length;
        const textoFalta = falta === 1 ? 'mais 1 competência' : `mais ${falta} competências`;
        avisoModo.textContent = `Visualização adaptada para barras de progresso: com menos de ${MIN_SKILLS_RADAR} skills o radar vira uma linha. Adicione ${textoFalta} para liberar o formato radar.`;
      }
      avisoModo.hidden = false;
    } else {
      avisoModo.hidden = true;
      avisoModo.textContent = '';
    }
  }

  if (semItens || !canvas) return;

  const ctx = canvas.getContext('2d');
  const config = ehObjetivos
    ? criarConfiguracaoGraficoObjetivos(itens, {
        tema: 'claro',
        animar: true,
        responsivo: true
      })
    : criarConfiguracaoGraficoCompetencias(itens, {
        tema: 'claro',
        animar: true,
        responsivo: true
      });
  chartInstancia = new Chart(ctx, config);
}

// =========================================================
// MODAL DE CONFIRMAÇÃO REUTILIZÁVEL (COM FOCO ACESSÍVEL)
// =========================================================

const modalConfirmacao = document.getElementById('modal-confirmacao');
const modalConfirmacaoTitulo = document.getElementById('modal-confirmacao-titulo');
const modalConfirmacaoMensagem = document.getElementById('modal-confirmacao-mensagem');
const modalConfirmacaoItem = document.getElementById('modal-confirmacao-item');
const btnCancelarConfirmacao = document.getElementById('btn-cancelar-confirmacao');
const btnConfirmarExclusao = document.getElementById('btn-confirmar-exclusao');

function abrirModalConfirmacao({
  titulo = 'Confirmar exclusão',
  mensagem = 'Tem certeza de que deseja continuar?',
  detalhe = '',
  textoConfirmar = 'Sim, excluir',
  mensagemCancelamento = 'Ação cancelada.',
  focoFallback = null,
  aoConfirmar = null
}) {
  if (!modalConfirmacao) {
    if (confirm(detalhe ? `${mensagem}\n\n${detalhe}` : mensagem) && typeof aoConfirmar === 'function') {
      aoConfirmar();
    }
    return;
  }

  const focoAtual = document.activeElement;
  focoAntesConfirmacao = (focoAtual && focoAtual.closest('#menu-dados-dropdown'))
    ? btnMenuDados
    : focoAtual;
  fecharMenuDados(false);
  focoFallbackConfirmacao = focoFallback;
  acaoConfirmacaoPendente = typeof aoConfirmar === 'function' ? aoConfirmar : null;
  mensagemCancelamentoConfirmacao = mensagemCancelamento;

  if (modalConfirmacaoTitulo) modalConfirmacaoTitulo.textContent = titulo;
  if (modalConfirmacaoMensagem) modalConfirmacaoMensagem.textContent = mensagem;
  if (modalConfirmacaoItem) {
    modalConfirmacaoItem.textContent = detalhe;
    modalConfirmacaoItem.hidden = !detalhe;
  }
  if (btnConfirmarExclusao) btnConfirmarExclusao.textContent = textoConfirmar;

  modalConfirmacao.hidden = false;
  definirFundoInerte(true);
  if (btnCancelarConfirmacao) btnCancelarConfirmacao.focus();
  anunciarStatus(`${titulo}. ${mensagem}${detalhe ? ` ${detalhe}.` : ''}`);
}

function fecharModalConfirmacao(anunciarCancelamento = false) {
  if (!modalConfirmacao || modalConfirmacao.hidden) return;
  modalConfirmacao.hidden = true;
  definirFundoInerte(false);
  acaoConfirmacaoPendente = null;

  const destinoFoco = (focoAntesConfirmacao && document.contains(focoAntesConfirmacao) && typeof focoAntesConfirmacao.focus === 'function')
    ? focoAntesConfirmacao
    : focoFallbackConfirmacao;
  const msgCancelamento = mensagemCancelamentoConfirmacao;
  focoAntesConfirmacao = null;
  focoFallbackConfirmacao = null;
  mensagemCancelamentoConfirmacao = 'Ação cancelada.';

  if (destinoFoco && typeof destinoFoco.focus === 'function') {
    destinoFoco.focus();
  }
  if (anunciarCancelamento) {
    anunciarStatus(msgCancelamento);
  }
}

btnCancelarConfirmacao?.addEventListener('click', () => fecharModalConfirmacao(true));

btnConfirmarExclusao?.addEventListener('click', () => {
  const acao = acaoConfirmacaoPendente;
  const fallback = focoFallbackConfirmacao;
  if (modalConfirmacao) modalConfirmacao.hidden = true;
  definirFundoInerte(false);
  acaoConfirmacaoPendente = null;
  focoAntesConfirmacao = null;
  focoFallbackConfirmacao = null;
  mensagemCancelamentoConfirmacao = 'Ação cancelada.';

  if (typeof acao === 'function') {
    acao();
  }
  if (fallback && document.contains(fallback) && typeof fallback.focus === 'function') {
    fallback.focus();
  }
});

modalConfirmacao?.addEventListener('click', (e) => {
  if (e.target === modalConfirmacao) fecharModalConfirmacao(true);
});

// =========================================================
// VISUALIZAR JSON NO NAVEGADOR (COM FOCO ACESSÍVEL)
// =========================================================

const modalJson = document.getElementById('modal-json');
const jsonViewerCode = document.getElementById('json-viewer-code');

function definirFundoInerte(oculto) {
  const manterOculto = oculto || algumModalAberto() || apresentacaoAberta;
  const regioesFundo = [
    document.querySelector('.topbar'),
    document.querySelector('.a11y-bar'),
    document.getElementById('conteudo-principal')
  ];
  regioesFundo.forEach(el => {
    if (!el) return;
    if (manterOculto) {
      el.setAttribute('aria-hidden', 'true');
    } else {
      el.removeAttribute('aria-hidden');
    }
  });
}

function aplicarFocusTrap(e, container) {
  if (!container) return;
  const focaveis = Array.from(
    container.querySelectorAll('button:not(:disabled), [href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')
  );
  if (!focaveis.length) return;
  const primeiro = focaveis[0];
  const ultimo = focaveis[focaveis.length - 1];
  if (!container.contains(document.activeElement)) {
    e.preventDefault();
    (e.shiftKey ? ultimo : primeiro).focus();
    return;
  }
  if (e.shiftKey && document.activeElement === primeiro) {
    e.preventDefault();
    ultimo.focus();
  } else if (!e.shiftKey && document.activeElement === ultimo) {
    e.preventDefault();
    primeiro.focus();
  }
}

function abrirModalJson() {
  const focoAtual = document.activeElement;
  elementoFocoAnterior = (focoAtual && focoAtual.closest('#menu-dados-dropdown'))
    ? btnMenuDados
    : focoAtual;
  fecharMenuDados(false);
  jsonViewerCode.textContent = JSON.stringify(obterDados(), null, 2);
  modalJson.hidden = false;
  document.getElementById('btn-fechar-modal').focus();
  definirFundoInerte(true);
  anunciarStatus('Janela de visualização do arquivo db.json aberta.');
}

function fecharModalJson() {
  if (modalJson.hidden) return;
  modalJson.hidden = true;
  definirFundoInerte(false);
  if (elementoFocoAnterior && typeof elementoFocoAnterior.focus === 'function') {
    elementoFocoAnterior.focus();
  }
  anunciarStatus('Janela de visualização do arquivo db.json fechada.');
}

document.getElementById('btn-visualizar').addEventListener('click', abrirModalJson);
document.getElementById('btn-fechar-modal').addEventListener('click', fecharModalJson);

modalJson.addEventListener('click', (e) => {
  if (e.target === modalJson) fecharModalJson();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (menuDadosDropdown && !menuDadosDropdown.hidden) {
      fecharMenuDados(true);
      return;
    }
    if (menuApresentarDropdown && !menuApresentarDropdown.hidden) {
      fecharMenuApresentar(true);
      return;
    }
    if (apresentacaoAberta) {
      e.preventDefault();
      if (revealInstancia && revealInstancia.isOverview()) {
        revealInstancia.toggleOverview(false);
        return;
      }
      fecharApresentacao();
      return;
    }
    if (modalConfirmacao && !modalConfirmacao.hidden) {
      fecharModalConfirmacao(true);
      return;
    }
    if (modalSkill && !modalSkill.hidden) {
      fecharModalSkill(true);
      return;
    }
    if (modalObjetivo && !modalObjetivo.hidden) {
      fecharModalObjetivo(true);
      return;
    }
    if (!modalJson.hidden) {
      fecharModalJson();
      return;
    }
    if (estaLendo) {
      pararLeituraVoz(true);
      return;
    }
  }

  if (apresentacaoAberta && e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    alternarTelaCheiaApresentacao();
    return;
  }

  // Aprisionamento de foco (focus trap) na section de leitura por voz enquanto estiver aberta
  if (e.key === 'Tab' && barraVozEstaAtiva()) {
    const focaveis = obterFocaveisBarraVoz();
    if (!focaveis.length) {
      e.preventDefault();
      barraLeituraVoz.focus({ preventScroll: true });
      return;
    }
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    if (document.activeElement === barraLeituraVoz || !barraLeituraVoz.contains(document.activeElement)) {
      e.preventDefault();
      (e.shiftKey ? ultimo : primeiro).focus();
      return;
    }
    if (e.shiftKey && document.activeElement === primeiro) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primeiro.focus();
    }
    return;
  }

  // Aprisionamento de foco (focus trap) dentro dos modais quando abertos
  if (e.key === 'Tab' && modalConfirmacao && !modalConfirmacao.hidden) {
    aplicarFocusTrap(e, modalConfirmacao);
    return;
  }

  if (e.key === 'Tab' && modalSkill && !modalSkill.hidden) {
    aplicarFocusTrap(e, modalSkill);
    return;
  }

  if (e.key === 'Tab' && modalObjetivo && !modalObjetivo.hidden) {
    aplicarFocusTrap(e, modalObjetivo);
    return;
  }

  if (e.key === 'Tab' && !modalJson.hidden) {
    aplicarFocusTrap(e, modalJson);
  }
});

document.getElementById('btn-copiar-json').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(jsonViewerCode.textContent);
    const btn = document.getElementById('btn-copiar-json');
    const textoOriginal = btn.textContent;
    btn.textContent = 'Copiado!';
    anunciarStatus('Conteúdo JSON copiado para a área de transferência.');
    setTimeout(() => { btn.textContent = textoOriginal; }, 1500);
  } catch (err) {
    alert('Não foi possível copiar automaticamente. Selecione o texto manualmente.');
  }
});

// =========================================================
// EXPORTAR, IMPORTAR E RESTAURAR
// =========================================================

document.getElementById('btn-exportar').addEventListener('click', () => {
  fecharMenuDados(false);
  const json = JSON.stringify(obterDados(), null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'db.json';
  a.click();
  URL.revokeObjectURL(url);
  anunciarStatus('Arquivo db.json exportado.');
});

const inputImportar = document.getElementById('input-importar');
document.getElementById('btn-importar').addEventListener('click', () => {
  fecharMenuDados(false);
  inputImportar.click();
});

inputImportar.addEventListener('change', (e) => {
  const arquivo = e.target.files[0];
  if (!arquivo) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const importado = JSON.parse(ev.target.result);
      if (!Array.isArray(importado.skills) || !Array.isArray(importado.objetivos)) {
        throw new Error('Formato de db.json inválido.');
      }
      salvarDados(importado);
      anunciarStatus('Arquivo db.json importado com sucesso.');
      alert('db.json importado com sucesso!');
    } catch (err) {
      anunciarStatus('Erro ao importar arquivo db.json.');
      alert('Erro ao ler arquivo: ' + err.message);
    } finally {
      e.target.value = '';
    }
  };
  reader.readAsText(arquivo);
});

document.getElementById('btn-resetar').addEventListener('click', () => {
  const destino = modoPersistencia === 'local'
    ? 'suas edições locais'
    : 'suas edições locais e o arquivo db.json';
  abrirModalConfirmacao({
    titulo: 'Restaurar padrão',
    mensagem: `Deseja apagar ${destino} e voltar aos dados originais do assets/db.js? Esta ação não pode ser desfeita.`,
    textoConfirmar: 'Sim, restaurar',
    mensagemCancelamento: 'Restauração cancelada.',
    focoFallback: btnMenuDados,
    aoConfirmar: () => {
      fecharModalSkill(false, btnMenuDados);
      fecharModalObjetivo(false, btnMenuDados);
      formSkill?.reset();
      if (skillIdInput) skillIdInput.value = '';
      formObjetivo?.reset();
      if (objIdInput) objIdInput.value = '';

      const padrao = JSON.parse(JSON.stringify(DADOS_INICIAIS));
      salvarDados(padrao, true);
      anunciarStatus('Dados restaurados para o padrão inicial.');
    }
  });
});

// =========================================================
// MODO APRESENTAÇÃO DE SLIDES (REVEAL.JS)
// =========================================================

const btnApresentar = document.getElementById('btn-apresentar');
const btnMenuApresentar = document.getElementById('btn-menu-apresentar');
const menuApresentarDropdown = document.getElementById('menu-apresentar-dropdown');
const presentationOverlay = document.getElementById('presentation-overlay');
const pdiRevealEl = document.getElementById('pdi-reveal');
const pdiSlidesEl = document.getElementById('pdi-slides');
const btnOuvirSlide = document.getElementById('btn-ouvir-slide');
const btnBaixarPdfMenu = document.getElementById('btn-baixar-pdf-menu');
const btnBaixarPdfSlide = document.getElementById('btn-baixar-pdf-slide');
const btnVisaoGeralSlides = document.getElementById('btn-visao-geral-slides');
const btnTelaCheia = document.getElementById('btn-tela-cheia');
const btnSairApresentacao = document.getElementById('btn-sair-apresentacao');
const botoesNavSlide = Array.from(document.querySelectorAll('.presentation-nav-btn'));
let gerandoPdf = false;

const NOMES_SLIDES = [
  'Resumo do PDI',
  'Radar de Competências',
  'Skills (Competências)',
  'Radar de Objetivos',
  'Objetivos e Metas'
];

const REVEAL_KEYBOARD_CONFIG = {
  27: null, // Escape gerenciado para sair da visão geral ou fechar a apresentação
  70: null  // Tecla F gerenciada para colocar todo o overlay (com menu) em tela cheia
};

function formatarNumeroPtBr(valor) {
  return Number(valor).toFixed(1).replace('.', ',');
}

function dividirEmPaginas(lista, tamanho) {
  const paginas = [];
  for (let i = 0; i < lista.length; i += tamanho) {
    paginas.push(lista.slice(i, i + tamanho));
  }
  return paginas;
}

function calcularMetricasPDI(dados) {
  const skills = Array.isArray(dados.skills) ? dados.skills : [];
  const objetivos = Array.isArray(dados.objetivos) ? dados.objetivos : [];

  const totalSkills = skills.length;
  const mediaAtual = totalSkills
    ? skills.reduce((acc, s) => acc + Number(s.nivelAtual || 0), 0) / totalSkills
    : 0;
  const mediaMeta = totalSkills
    ? skills.reduce((acc, s) => acc + Number(s.nivelMeta || 0), 0) / totalSkills
    : 0;
  const skillsNaMeta = skills.filter(s => Number(s.nivelAtual) >= Number(s.nivelMeta)).length;
  const gapMedio = totalSkills
    ? skills.reduce((acc, s) => acc + Math.max(0, Number(s.nivelMeta) - Number(s.nivelAtual)), 0) / totalSkills
    : 0;

  const pontoForte = totalSkills
    ? [...skills].sort((a, b) => (b.nivelAtual - a.nivelAtual) || ((a.nivelMeta - a.nivelAtual) - (b.nivelMeta - b.nivelAtual)))[0]
    : null;

  const maiorGap = totalSkills
    ? [...skills]
        .map(s => ({ ...s, gap: Math.max(0, Number(s.nivelMeta) - Number(s.nivelAtual)) }))
        .sort((a, b) => b.gap - a.gap)[0]
    : null;

  const totalObjetivos = objetivos.length;
  const progressoMedio = totalObjetivos
    ? Math.round(objetivos.reduce((acc, o) => acc + Number(o.progresso || 0), 0) / totalObjetivos)
    : 0;
  const objetivosConcluidos = objetivos.filter(o => Number(o.progresso) >= 100).length;

  const objetivosEmAberto = objetivos.filter(o => Number(o.progresso) < 100 && o.prazo);
  const basePrazo = objetivosEmAberto.length ? objetivosEmAberto : objetivos.filter(o => o.prazo);
  const proximoObjetivo = basePrazo.length
    ? [...basePrazo].sort((a, b) => String(a.prazo).localeCompare(String(b.prazo)))[0]
    : null;

  const objetivoMaisAvancado = totalObjetivos
    ? [...objetivos].sort((a, b) => Number(b.progresso) - Number(a.progresso))[0]
    : null;

  return {
    totalSkills,
    mediaAtual,
    mediaMeta,
    mediaAtualFormatada: formatarNumeroPtBr(mediaAtual),
    mediaMetaFormatada: formatarNumeroPtBr(mediaMeta),
    skillsNaMeta,
    gapMedioFormatado: formatarNumeroPtBr(gapMedio),
    pontoForte,
    maiorGap: maiorGap && maiorGap.gap > 0 ? maiorGap : null,
    totalObjetivos,
    progressoMedio,
    objetivosConcluidos,
    proximoObjetivo,
    objetivoMaisAvancado
  };
}

function construirSlideResumo(dados, m) {
  const destaqueForte = m.pontoForte
    ? `${escaparHtml(m.pontoForte.nome)} (${m.pontoForte.nivelAtual}/5)`
    : 'Nenhuma competência cadastrada';
  const destaqueGap = m.maiorGap
    ? `${escaparHtml(m.maiorGap.nome)} (-${m.maiorGap.gap} pt${m.maiorGap.gap > 1 ? 's' : ''})`
    : (m.totalSkills ? 'Todas as metas atingidas!' : 'Sem lacunas mapeadas');
  const destaquePrazo = m.proximoObjetivo
    ? `${escaparHtml(m.proximoObjetivo.titulo)} (${escaparHtml(formatarDataBr(m.proximoObjetivo.prazo))})`
    : 'Nenhum prazo cadastrado';
  const destaqueAvanco = m.objetivoMaisAvancado
    ? `${escaparHtml(m.objetivoMaisAvancado.titulo)} (${m.objetivoMaisAvancado.progresso}%)`
    : 'Nenhum objetivo cadastrado';

  return `
    <section data-slide-key="resumo">
      <div class="slide-inner">
        <div class="slide-header">
          <span class="slide-eyebrow">Plano de Desenvolvimento Individual</span>
          <h2 class="slide-title">Resumo do PDI</h2>
          <p class="slide-subtitle">Panorama geral de competências, lacunas de desenvolvimento e evolução dos objetivos.</p>
        </div>

        <div class="slide-kpi-grid">
          <div class="slide-kpi-card">
            <span class="slide-kpi-label">Competências</span>
            <span class="slide-kpi-value accent-blue">${m.totalSkills}</span>
            <span class="slide-kpi-meta">${m.skillsNaMeta} de ${m.totalSkills} na meta</span>
          </div>
          <div class="slide-kpi-card">
            <span class="slide-kpi-label">Média Atual / Meta</span>
            <span class="slide-kpi-value accent-purple">${m.mediaAtualFormatada} <small style="font-size:20px;color:#94a3b8">/ ${m.mediaMetaFormatada}</small></span>
            <span class="slide-kpi-meta">Gap médio: ${m.gapMedioFormatado} pt</span>
          </div>
          <div class="slide-kpi-card">
            <span class="slide-kpi-label">Objetivos e Metas</span>
            <span class="slide-kpi-value accent-green">${m.totalObjetivos}</span>
            <span class="slide-kpi-meta">${m.objetivosConcluidos} concluído(s)</span>
          </div>
          <div class="slide-kpi-card">
            <span class="slide-kpi-label">Progresso Médio</span>
            <span class="slide-kpi-value accent-amber">${m.progressoMedio}%</span>
            <span class="slide-kpi-meta">Evolução dos objetivos</span>
          </div>
        </div>

        <div class="slide-summary-columns">
          <div class="slide-panel">
            <h3>Destaques de Competências</h3>
            <ul class="slide-highlight-list">
              <li>
                <span class="slide-highlight-label">Ponto forte atual</span>
                <span class="slide-highlight-value">${destaqueForte}</span>
              </li>
              <li>
                <span class="slide-highlight-label">Maior oportunidade</span>
                <span class="slide-highlight-value">${destaqueGap}</span>
              </li>
              <li>
                <span class="slide-highlight-label">Aderência às metas</span>
                <span class="slide-highlight-value">${m.totalSkills ? Math.round((m.skillsNaMeta / m.totalSkills) * 100) : 0}%</span>
              </li>
            </ul>
          </div>
          <div class="slide-panel">
            <h3>Destaques de Objetivos</h3>
            <ul class="slide-highlight-list">
              <li>
                <span class="slide-highlight-label">Próximo prazo</span>
                <span class="slide-highlight-value">${destaquePrazo}</span>
              </li>
              <li>
                <span class="slide-highlight-label">Maior avanço</span>
                <span class="slide-highlight-value">${destaqueAvanco}</span>
              </li>
              <li>
                <span class="slide-highlight-label">Total em acompanhamento</span>
                <span class="slide-highlight-value">${m.totalObjetivos - m.objetivosConcluidos} em andamento</span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  `;
}

function construirSlideRadar(dados, m, canvasId = 'radar-skills-slide') {
  if (!dados.skills.length) {
    return `
      <section data-slide-key="radar">
        <div class="slide-inner">
          <div class="slide-header">
            <span class="slide-eyebrow">Mapeamento Visual</span>
            <h2 class="slide-title">Radar de Competências</h2>
            <p class="slide-subtitle">Comparativo entre nível atual e meta de evolução.</p>
          </div>
          <div class="slide-empty-state">Nenhuma competência cadastrada para gerar o gráfico radar.</div>
        </div>
      </section>
    `;
  }

  const pontoForteTexto = m.pontoForte
    ? `${escaparHtml(m.pontoForte.nome)}`
    : '—';
  const pontoForteSub = m.pontoForte
    ? `Nível atual ${m.pontoForte.nivelAtual}/5 (Meta ${m.pontoForte.nivelMeta}/5)`
    : '';

  const maiorGapTexto = m.maiorGap
    ? `${escaparHtml(m.maiorGap.nome)}`
    : 'Metas alcançadas!';
  const maiorGapSub = m.maiorGap
    ? `Atual ${m.maiorGap.nivelAtual}/5 → Meta ${m.maiorGap.nivelMeta}/5 (faltam ${m.maiorGap.gap} pt${m.maiorGap.gap > 1 ? 's' : ''})`
    : 'Todas as competências cadastradas atingiram ou superaram a meta.';

  const ariaRadar = escaparHtml(gerarDescricaoRadar(dados.skills));
  const modoBarrasSlide = usarModoBarrasCompetencias(dados.skills);
  const tituloSlideRadar = modoBarrasSlide
    ? 'Progresso de Competências'
    : 'Radar de Competências';
  const subtituloRadar = modoBarrasSlide
    ? (modoBarrasAutomaticoCompetencias(dados.skills)
        ? `Comparativo em barras de progresso entre nível atual e meta (o formato radar é ativado a partir de ${MIN_SKILLS_RADAR} competências).`
        : 'Comparativo em barras de progresso entre nível atual e meta planejada (escala de 0 a 5).')
    : 'Comparação direta entre nível atual e meta planejada em escala de 0 a 5.';

  return `
    <section data-slide-key="radar">
      <div class="slide-inner">
        <div class="slide-header">
          <span class="slide-eyebrow">Mapeamento Visual</span>
          <h2 class="slide-title">${tituloSlideRadar}</h2>
          <p class="slide-subtitle">${subtituloRadar}</p>
        </div>

        <div class="slide-radar-layout">
          <div class="slide-radar-box">
            <div class="slide-radar-canvas-wrap">
              <canvas id="${canvasId}" width="600" height="420" role="img" aria-label="${ariaRadar}"></canvas>
            </div>
          </div>

          <div class="slide-radar-insights">
            <div class="slide-insight-card">
              <div class="slide-insight-tag tag-green">Ponto Forte</div>
              <p class="slide-insight-main">${pontoForteTexto}</p>
              <p class="slide-insight-sub">${pontoForteSub}</p>
            </div>
            <div class="slide-insight-card">
              <div class="slide-insight-tag tag-amber">Foco Prioritário</div>
              <p class="slide-insight-main">${maiorGapTexto}</p>
              <p class="slide-insight-sub">${maiorGapSub}</p>
            </div>
            <div class="slide-insight-card">
              <div class="slide-insight-tag">Média Atual / Meta</div>
              <p class="slide-insight-main">${m.mediaAtualFormatada} / ${m.mediaMetaFormatada}</p>
              <p class="slide-insight-sub">Gap médio: ${m.gapMedioFormatado} pt • ${m.skillsNaMeta} de ${m.totalSkills} na meta</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}

function construirCardSkillSlide(skill) {
  const atual = Math.max(0, Math.min(5, Number(skill.nivelAtual) || 0));
  const meta = Math.max(0, Math.min(5, Number(skill.nivelMeta) || 0));
  const diff = meta - atual;

  let pillClass = 'slide-pill-success';
  let pillTexto = 'Meta atingida';
  if (diff === 1) {
    pillClass = 'slide-pill-progress';
    pillTexto = 'Falta 1 ponto';
  } else if (diff > 1) {
    pillClass = 'slide-pill-warning';
    pillTexto = `Faltam ${diff} pontos`;
  }

  const pctAtual = Math.round((atual / 5) * 100);
  const pctMeta = Math.round((meta / 5) * 100);

  return `
    <article class="slide-skill-card">
      <div class="slide-card-top">
        <h3 class="slide-card-title">${escaparHtml(skill.nome)}</h3>
        <span class="slide-pill ${pillClass}">${pillTexto}</span>
      </div>
      <div class="slide-skill-metrics">
        <span>Nível Atual: <strong>${atual}/5</strong></span>
        <span>Meta: <strong>${meta}/5</strong></span>
      </div>
      <div class="slide-bar-track" aria-hidden="true">
        <div class="slide-bar-meta-fill" style="width: ${pctMeta}%"></div>
        <div class="slide-bar-current-fill" style="width: ${pctAtual}%"></div>
      </div>
    </article>
  `;
}

function construirSlideSkills(dados) {
  if (!dados.skills.length) {
    return `
      <section data-slide-key="skills">
        <div class="slide-inner">
          <div class="slide-header">
            <span class="slide-eyebrow">Detalhamento Técnico e Comportamental</span>
            <h2 class="slide-title">Skills (Competências)</h2>
          </div>
          <div class="slide-empty-state">Nenhuma competência cadastrada no momento.</div>
        </div>
      </section>
    `;
  }

  const paginas = dividirEmPaginas(dados.skills, 6);
  const subSlides = paginas.map((grupo, idx) => {
    const indicadorPagina = paginas.length > 1 ? ` — Página ${idx + 1} de ${paginas.length}` : '';
    const dicaVertical = paginas.length > 1
      ? `<div class="slide-subhint">Use as setas ↓ / ↑ para navegar entre as páginas de competências (${idx + 1}/${paginas.length})</div>`
      : '';
    return `
      <section data-slide-key="skills">
        <div class="slide-inner">
          <div class="slide-header">
            <span class="slide-eyebrow">Detalhamento de Evolução</span>
            <h2 class="slide-title">Skills (Competências)${indicadorPagina}</h2>
            <p class="slide-subtitle">Nível atual em azul comparado ao alvo planejado em verde (escala de 1 a 5).</p>
          </div>
          <div class="slide-skills-grid">
            ${grupo.map(construirCardSkillSlide).join('')}
          </div>
          ${dicaVertical}
        </div>
      </section>
    `;
  }).join('');

  return paginas.length > 1 ? `<section>${subSlides}</section>` : subSlides;
}

function construirCardObjetivoSlide(obj) {
  const progresso = Math.max(0, Math.min(100, Number(obj.progresso) || 0));
  let pillClass = 'slide-pill-warning';
  let pillTexto = 'Iniciando';
  if (progresso >= 100) {
    pillClass = 'slide-pill-success';
    pillTexto = 'Concluído';
  } else if (progresso >= 30) {
    pillClass = 'slide-pill-progress';
    pillTexto = 'Em andamento';
  }

  const prazoFormatado = formatarDataBr(obj.prazo);

  return `
    <article class="slide-obj-card">
      <div class="slide-card-top">
        <h3 class="slide-card-title">${escaparHtml(obj.titulo)}</h3>
        <span class="slide-pill ${pillClass}">${pillTexto}</span>
      </div>
      <div class="slide-obj-progress-row">
        <span class="slide-obj-percent">${progresso}%</span>
        <span class="slide-obj-deadline">Prazo: <strong>${escaparHtml(prazoFormatado)}</strong></span>
      </div>
      <div class="slide-bar-track" aria-hidden="true">
        <div class="slide-bar-obj-fill" style="width: ${progresso}%"></div>
      </div>
    </article>
  `;
}

function construirSlideRadarObjetivos(dados, m, canvasId = 'radar-objetivos-slide') {
  if (!dados.objetivos.length) {
    return `
      <section data-slide-key="radar-objetivos">
        <div class="slide-inner">
          <div class="slide-header">
            <span class="slide-eyebrow">Mapeamento de Metas</span>
            <h2 class="slide-title">Radar de Objetivos e Metas</h2>
            <p class="slide-subtitle">Acompanhamento visual do progresso percentual rumo aos 100%.</p>
          </div>
          <div class="slide-empty-state">Nenhum objetivo cadastrado para gerar o gráfico de objetivos.</div>
        </div>
      </section>
    `;
  }

  const maisAvancadoTexto = m.objetivoMaisAvancado
    ? `${escaparHtml(m.objetivoMaisAvancado.titulo)}`
    : '—';
  const maisAvancadoSub = m.objetivoMaisAvancado
    ? `Progresso ${m.objetivoMaisAvancado.progresso}% • Prazo ${escaparHtml(formatarDataBr(m.objetivoMaisAvancado.prazo))}`
    : '';

  const proximoPrazoTexto = m.proximoObjetivo
    ? `${escaparHtml(m.proximoObjetivo.titulo)}`
    : 'Sem prazos definidos';
  const proximoPrazoSub = m.proximoObjetivo
    ? `Prazo ${escaparHtml(formatarDataBr(m.proximoObjetivo.prazo))} • Progresso atual ${m.proximoObjetivo.progresso}%`
    : 'Defina datas nos seus objetivos para acompanhar os próximos marcos.';

  const emAndamento = Math.max(0, m.totalObjetivos - m.objetivosConcluidos);
  const ariaRadarObj = escaparHtml(gerarDescricaoRadarObjetivos(dados.objetivos));
  const modoBarrasObjSlide = usarModoBarrasObjetivos(dados.objetivos);
  const tituloSlideRadarObj = modoBarrasObjSlide
    ? 'Progresso de Objetivos e Metas'
    : 'Radar de Objetivos e Metas';
  const subtituloRadarObj = modoBarrasObjSlide
    ? (modoBarrasAutomaticoObjetivos(dados.objetivos)
        ? `Barras de progresso de 0% a 100% (o formato radar é ativado a partir de ${MIN_OBJETIVOS_RADAR} objetivos).`
        : 'Barras de progresso percentual atual rumo à conclusão de 100%.')
    : 'Progresso percentual atual comparado à meta de 100% para cada objetivo.';

  return `
    <section data-slide-key="radar-objetivos">
      <div class="slide-inner">
        <div class="slide-header">
          <span class="slide-eyebrow">Mapeamento de Metas</span>
          <h2 class="slide-title">${tituloSlideRadarObj}</h2>
          <p class="slide-subtitle">${subtituloRadarObj}</p>
        </div>

        <div class="slide-radar-layout">
          <div class="slide-radar-box">
            <div class="slide-radar-canvas-wrap">
              <canvas id="${canvasId}" width="600" height="420" role="img" aria-label="${ariaRadarObj}"></canvas>
            </div>
          </div>

          <div class="slide-radar-insights">
            <div class="slide-insight-card">
              <div class="slide-insight-tag tag-green">Maior Avanço</div>
              <p class="slide-insight-main">${maisAvancadoTexto}</p>
              <p class="slide-insight-sub">${maisAvancadoSub}</p>
            </div>
            <div class="slide-insight-card">
              <div class="slide-insight-tag tag-amber">Próximo Prazo</div>
              <p class="slide-insight-main">${proximoPrazoTexto}</p>
              <p class="slide-insight-sub">${proximoPrazoSub}</p>
            </div>
            <div class="slide-insight-card">
              <div class="slide-insight-tag">Progresso Médio</div>
              <p class="slide-insight-main">${m.progressoMedio}%</p>
              <p class="slide-insight-sub">Evolução dos objetivos • ${m.objetivosConcluidos} de ${m.totalObjetivos} concluído(s) • ${emAndamento} em andamento</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}

function construirSlideObjetivos(dados) {
  if (!dados.objetivos.length) {
    return `
      <section data-slide-key="objetivos">
        <div class="slide-inner">
          <div class="slide-header">
            <span class="slide-eyebrow">Plano de Ação</span>
            <h2 class="slide-title">Objetivos e Metas</h2>
          </div>
          <div class="slide-empty-state">Nenhum objetivo cadastrado no momento.</div>
        </div>
      </section>
    `;
  }

  const paginas = dividirEmPaginas(dados.objetivos, 4);
  const subSlides = paginas.map((grupo, idx) => {
    const indicadorPagina = paginas.length > 1 ? ` — Página ${idx + 1} de ${paginas.length}` : '';
    const dicaVertical = paginas.length > 1
      ? `<div class="slide-subhint">Use as setas ↓ / ↑ para ver mais objetivos (${idx + 1}/${paginas.length})</div>`
      : '';
    return `
      <section data-slide-key="objetivos">
        <div class="slide-inner">
          <div class="slide-header">
            <span class="slide-eyebrow">Plano de Ação e Marcos</span>
            <h2 class="slide-title">Objetivos e Metas${indicadorPagina}</h2>
            <p class="slide-subtitle">Acompanhamento de progresso percentual e prazos definidos.</p>
          </div>
          <div class="slide-objectives-grid">
            ${grupo.map(construirCardObjetivoSlide).join('')}
          </div>
          ${dicaVertical}
        </div>
      </section>
    `;
  }).join('');

  return paginas.length > 1 ? `<section>${subSlides}</section>` : subSlides;
}

function criarInstanciaRadarEscuro(canvas, skills, animar = true) {
  if (typeof Chart === 'undefined' || !canvas || !skills.length) return null;
  const ctx = canvas.getContext('2d');
  return new Chart(
    ctx,
    criarConfiguracaoGraficoCompetencias(skills, {
      tema: 'escuro',
      animar,
      responsivo: false
    })
  );
}

function criarInstanciaRadarObjetivosEscuro(canvas, objetivos, animar = true) {
  if (typeof Chart === 'undefined' || !canvas || !objetivos.length) return null;
  const ctx = canvas.getContext('2d');
  return new Chart(
    ctx,
    criarConfiguracaoGraficoObjetivos(objetivos, {
      tema: 'escuro',
      animar,
      responsivo: false
    })
  );
}

function renderizarRadarSlide(skills) {
  if (chartSlideInstancia) {
    chartSlideInstancia.destroy();
    chartSlideInstancia = null;
  }
  const canvas = document.getElementById('radar-skills-slide');
  chartSlideInstancia = criarInstanciaRadarEscuro(canvas, skills, true);
}

function renderizarRadarObjetivosSlide(objetivos) {
  if (chartSlideObjetivosInstancia) {
    chartSlideObjetivosInstancia.destroy();
    chartSlideObjetivosInstancia = null;
  }
  const canvas = document.getElementById('radar-objetivos-slide');
  chartSlideObjetivosInstancia = criarInstanciaRadarObjetivosEscuro(canvas, objetivos, true);
}

function aguardarProximoFrame() {
  return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

function definirEstadoBotoesPdf(carregando) {
  [btnBaixarPdfMenu, btnBaixarPdfSlide].forEach(btn => {
    if (!btn) return;
    btn.disabled = carregando;
    const label = btn.querySelector('.pdf-btn-label');
    if (label) {
      if (carregando) {
        label.textContent = 'Gerando PDF...';
      } else {
        label.textContent = btn.id === 'btn-baixar-pdf-menu' ? 'Baixar apresentação' : 'Baixar PDF';
      }
    }
  });
}

async function baixarApresentacaoPdf() {
  if (gerandoPdf) return;
  fecharMenuApresentar(false);

  const JsPdfCtor = window.jspdf && window.jspdf.jsPDF;
  if (typeof window.html2canvas !== 'function' || typeof JsPdfCtor !== 'function') {
    alert('Bibliotecas de exportação PDF não foram carregadas. Verifique sua conexão com a internet e tente novamente.');
    return;
  }

  gerandoPdf = true;
  definirEstadoBotoesPdf(true);
  anunciarStatus('Gerando PDF da apresentação. Aguarde...');

  const dados = obterDados();
  const metricas = calcularMetricasPDI(dados);
  const stage = document.createElement('div');
  stage.className = 'pdf-export-stage';
  stage.setAttribute('aria-hidden', 'true');
  document.body.appendChild(stage);

  let chartPdfTemp = null;

  try {
    const wrapperTemp = document.createElement('div');
    wrapperTemp.innerHTML = [
      construirSlideResumo(dados, metricas),
      construirSlideRadar(dados, metricas, 'radar-skills-pdf'),
      construirSlideSkills(dados),
      construirSlideRadarObjetivos(dados, metricas, 'radar-objetivos-pdf'),
      construirSlideObjetivos(dados)
    ].join('');

    const folhas = Array.from(wrapperTemp.querySelectorAll('section[data-slide-key]'));
    const pdf = new JsPdfCtor({
      orientation: 'landscape',
      unit: 'px',
      format: [1280, 720],
      hotfixes: ['px_scaling'],
      compress: true
    });

    for (let i = 0; i < folhas.length; i++) {
      const secao = folhas[i];
      stage.innerHTML = '';
      stage.appendChild(secao);

      const rodape = document.createElement('div');
      rodape.className = 'pdf-slide-footer';
      rodape.innerHTML = `<span>Meu PDI — Plano de Desenvolvimento Individual</span><strong>Slide ${i + 1} / ${folhas.length}</strong>`;
      stage.appendChild(rodape);

      if (secao.dataset.slideKey === 'radar' && dados.skills.length) {
        const canvasPdf = stage.querySelector('#radar-skills-pdf');
        chartPdfTemp = criarInstanciaRadarEscuro(canvasPdf, dados.skills, false);
      } else if (secao.dataset.slideKey === 'radar-objetivos' && dados.objetivos.length) {
        const canvasPdf = stage.querySelector('#radar-objetivos-pdf');
        chartPdfTemp = criarInstanciaRadarObjetivosEscuro(canvasPdf, dados.objetivos, false);
      }

      await aguardarProximoFrame();
      await aguardarProximoFrame();

      const captura = await window.html2canvas(stage, {
        width: 1280,
        height: 720,
        scale: 1.5,
        backgroundColor: '#0f172a',
        useCORS: true,
        logging: false
      });

      if (chartPdfTemp) {
        chartPdfTemp.destroy();
        chartPdfTemp = null;
      }

      if (i > 0) {
        pdf.addPage([1280, 720], 'landscape');
      }
      pdf.addImage(captura.toDataURL('image/png'), 'PNG', 0, 0, 1280, 720, undefined, 'FAST');
    }

    const hoje = new Date();
    const dataArquivo = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    pdf.save(`apresentacao-pdi-${dataArquivo}.pdf`);
    anunciarStatus('PDF da apresentação baixado com sucesso.');
  } catch (err) {
    console.error('Erro ao gerar PDF da apresentação:', err);
    anunciarStatus('Erro ao gerar o PDF da apresentação.');
    alert('Não foi possível gerar o PDF da apresentação: ' + err.message);
  } finally {
    if (chartPdfTemp) {
      chartPdfTemp.destroy();
      chartPdfTemp = null;
    }
    stage.remove();
    gerandoPdf = false;
    definirEstadoBotoesPdf(false);
  }
}

function atualizarNavApresentacao(indiceH) {
  botoesNavSlide.forEach(btn => {
    const alvo = Number(btn.dataset.goSlide);
    const ativo = alvo === indiceH;
    btn.classList.toggle('is-active', ativo);
    btn.setAttribute('aria-current', ativo ? 'step' : 'false');
  });
}

function gerarTextoSlideAtual(indiceH) {
  const dados = obterDados();
  const m = calcularMetricasPDI(dados);
  if (indiceH === 0) {
    return `Slide 1: Resumo do PDI. Você possui ${m.totalSkills} competências, com média atual ${m.mediaAtualFormatada} e meta ${m.mediaMetaFormatada}, sendo ${m.skillsNaMeta} já na meta. Em objetivos e metas, são ${m.totalObjetivos} cadastrados com progresso médio de ${m.progressoMedio} por cento.`;
  }
  if (indiceH === 1) {
    return `Slide 2: ${gerarDescricaoRadar(dados.skills)}`;
  }
  if (indiceH === 2) {
    return `Slide 3: ${gerarResumoSkills(dados.skills)}`;
  }
  if (indiceH === 3) {
    return `Slide 4: ${gerarDescricaoRadarObjetivos(dados.objetivos)}`;
  }
  return `Slide 5: ${gerarResumoObjetivos(dados.objetivos)}`;
}

function tratarMudancaSlide(event) {
  const indiceH = event && typeof event.indexh === 'number' ? event.indexh : 0;
  atualizarNavApresentacao(indiceH);
  const nomeSlide = NOMES_SLIDES[indiceH] || `Slide ${indiceH + 1}`;
  anunciarStatus(`Slide ${indiceH + 1} de ${NOMES_SLIDES.length}: ${nomeSlide}.`);

  if (indiceH === 1) {
    requestAnimationFrame(() => {
      renderizarRadarSlide(obterDados().skills);
    });
  } else if (indiceH === 3) {
    requestAnimationFrame(() => {
      renderizarRadarObjetivosSlide(obterDados().objetivos);
    });
  }
}

function abrirMenuApresentar() {
  if (!menuApresentarDropdown || !btnMenuApresentar) return;
  fecharMenuDados(false);
  menuApresentarDropdown.hidden = false;
  btnMenuApresentar.setAttribute('aria-expanded', 'true');
  const primeiroItem = menuApresentarDropdown.querySelector('.present-dropdown-item');
  if (primeiroItem) primeiroItem.focus();
}

function fecharMenuApresentar(restaurarFoco = false) {
  if (!menuApresentarDropdown || !btnMenuApresentar) return;
  if (menuApresentarDropdown.hidden) return;
  menuApresentarDropdown.hidden = true;
  btnMenuApresentar.setAttribute('aria-expanded', 'false');
  if (restaurarFoco) btnMenuApresentar.focus();
}

async function alternarTelaCheiaApresentacao(forcarEntrar = false) {
  if (!presentationOverlay) return;
  try {
    if (!document.fullscreenElement) {
      if (presentationOverlay.requestFullscreen) {
        await presentationOverlay.requestFullscreen();
      }
    } else if (!forcarEntrar && document.exitFullscreen) {
      await document.exitFullscreen();
    }
  } catch (err) {
    anunciarStatus('Não foi possível alternar o modo tela cheia neste navegador.');
  }
}

function atualizarBotaoTelaCheia() {
  if (!btnTelaCheia) return;
  const emTelaCheia = document.fullscreenElement === presentationOverlay;
  btnTelaCheia.textContent = emTelaCheia ? 'Sair da tela cheia' : 'Tela cheia';
  if (revealInstancia && apresentacaoAberta) {
    setTimeout(() => revealInstancia.layout(), 80);
  }
}

async function abrirApresentacao(indiceInicial = 0, telaCheia = false) {
  fecharMenuApresentar(false);
  if (typeof Reveal === 'undefined') {
    alert('Reveal.js não foi carregado. Verifique sua conexão com a internet para carregar os scripts do CDN.');
    return;
  }

  const dados = obterDados();
  const metricas = calcularMetricasPDI(dados);

  focoAntesApresentacao = document.activeElement;
  pdiSlidesEl.innerHTML = [
    construirSlideResumo(dados, metricas),
    construirSlideRadar(dados, metricas),
    construirSlideSkills(dados),
    construirSlideRadarObjetivos(dados, metricas),
    construirSlideObjetivos(dados)
  ].join('');

  presentationOverlay.hidden = false;
  document.documentElement.classList.add('apresentacao-ativa');
  document.body.classList.add('apresentacao-ativa');
  if (btnSairApresentacao) btnSairApresentacao.focus();
  definirFundoInerte(true);
  apresentacaoAberta = true;

  if (!revealInstancia) {
    revealInstancia = new Reveal(pdiRevealEl, {
      embedded: true,
      hash: false,
      history: false,
      controls: true,
      progress: true,
      slideNumber: 'c/t',
      center: false,
      transition: 'slide',
      width: 1280,
      height: 720,
      margin: 0.03,
      keyboard: REVEAL_KEYBOARD_CONFIG,
      overview: true,
      touch: true
    });
    await revealInstancia.initialize();
    revealInstancia.on('slidechanged', tratarMudancaSlide);
  } else {
    revealInstancia.configure({ keyboard: REVEAL_KEYBOARD_CONFIG });
    revealInstancia.sync();
    revealInstancia.layout();
  }

  const indiceSeguro = Math.max(0, Math.min(NOMES_SLIDES.length - 1, Number(indiceInicial) || 0));
  revealInstancia.slide(indiceSeguro, 0);
  atualizarNavApresentacao(indiceSeguro);

  requestAnimationFrame(() => {
    if (!apresentacaoAberta) return;
    revealInstancia.layout();
    renderizarRadarSlide(dados.skills);
    renderizarRadarObjetivosSlide(dados.objetivos);
  });

  if (telaCheia) {
    alternarTelaCheiaApresentacao(true);
  }

  anunciarStatus(`Modo de apresentação aberto no slide ${indiceSeguro + 1}: ${NOMES_SLIDES[indiceSeguro]}. Use as setas do teclado para navegar ou Escape para sair.`);
}

function fecharApresentacao() {
  if (!apresentacaoAberta) return;

  if (document.fullscreenElement === presentationOverlay && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }

  pararLeituraVoz(false);

  if (chartSlideInstancia) {
    chartSlideInstancia.destroy();
    chartSlideInstancia = null;
  }
  if (chartSlideObjetivosInstancia) {
    chartSlideObjetivosInstancia.destroy();
    chartSlideObjetivosInstancia = null;
  }

  if (revealInstancia) {
    if (revealInstancia.isOverview()) {
      revealInstancia.toggleOverview(false);
    }
    revealInstancia.configure({ keyboard: false });
  }

  presentationOverlay.hidden = true;
  document.documentElement.classList.remove('apresentacao-ativa');
  document.body.classList.remove('apresentacao-ativa');
  definirFundoInerte(false);
  apresentacaoAberta = false;

  if (focoAntesApresentacao && typeof focoAntesApresentacao.focus === 'function') {
    focoAntesApresentacao.focus();
  }
  anunciarStatus('Modo de apresentação encerrado.');
}

function inicializarApresentacao() {
  btnApresentar?.addEventListener('click', () => abrirApresentacao(0, false));

  btnMenuApresentar?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (menuApresentarDropdown.hidden) {
      abrirMenuApresentar();
    } else {
      fecharMenuApresentar(false);
    }
  });

  menuApresentarDropdown?.querySelectorAll('.present-dropdown-item[data-slide-index]').forEach(item => {
    item.addEventListener('click', () => {
      const idx = Number(item.dataset.slideIndex || 0);
      const telaCheia = item.dataset.fullscreen === 'true';
      abrirApresentacao(idx, telaCheia);
    });
  });

  btnBaixarPdfMenu?.addEventListener('click', baixarApresentacaoPdf);
  btnBaixarPdfSlide?.addEventListener('click', baixarApresentacaoPdf);

  document.addEventListener('click', (e) => {
    if (menuApresentarDropdown && !menuApresentarDropdown.hidden && !e.target.closest('.present-menu-wrapper')) {
      fecharMenuApresentar(false);
    }
  });

  botoesNavSlide.forEach(btn => {
    btn.addEventListener('click', () => {
      if (!revealInstancia) return;
      const idx = Number(btn.dataset.goSlide || 0);
      if (revealInstancia.isOverview()) {
        revealInstancia.toggleOverview(false);
      }
      revealInstancia.slide(idx, 0);
    });
  });

  btnOuvirSlide?.addEventListener('click', () => {
    const indices = revealInstancia ? revealInstancia.getIndices() : { h: 0 };
    falarTexto(gerarTextoSlideAtual(indices.h), pdiRevealEl);
  });

  btnVisaoGeralSlides?.addEventListener('click', () => {
    if (revealInstancia) revealInstancia.toggleOverview();
  });

  btnTelaCheia?.addEventListener('click', () => alternarTelaCheiaApresentacao(false));
  btnSairApresentacao?.addEventListener('click', fecharApresentacao);
  document.addEventListener('fullscreenchange', atualizarBotaoTelaCheia);
}

inicializarApresentacao();
inicializarControlesVoz();
inicializarAbasGrafico();
renderizarTudo();
inicializarPersistencia();

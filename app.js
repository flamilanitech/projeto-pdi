const STORAGE_KEY = 'pdi_local_v1';
const VOICE_RATE_KEY = 'pdi_voz_velocidade_v1';

let chartInstancia = null;
let chartSlideInstancia = null;
let revealInstancia = null;
let apresentacaoAberta = false;
let elementoFocoAnterior = null;
let focoAntesApresentacao = null;
let focoAntesBarraVoz = null;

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
      'Para salvar automaticamente em db.json, use Chrome/Edge ou execute "node server.js" na pasta do projeto e abra http://localhost:3000.'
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

function gerarDescricaoRadar(skills) {
  if (!skills.length) {
    return 'Gráfico radar de competências sem habilidades cadastradas no momento.';
  }
  const total = skills.length;
  const rotuloTotal = total === 1 ? '1 competência cadastrada' : `${total} competências cadastradas`;
  const detalhes = skills.map(gerarDescricaoSkill).join(' ');
  return `Gráfico radar comparando nível atual e meta de ${rotuloTotal}. ${detalhes}`;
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

function atualizarDescricaoGrafico(skills) {
  const canvas = document.getElementById('radar-skills');
  const descSr = document.getElementById('descricao-radar');
  const descVisivel = document.getElementById('descricao-radar-visivel');
  const texto = gerarDescricaoRadar(skills);

  if (canvas) {
    const qtd = skills.length;
    const resumoCurto = qtd === 0
      ? 'Gráfico radar de competências vazio'
      : `Gráfico radar de competências com ${qtd} ${qtd === 1 ? 'habilidade' : 'habilidades'}`;
    canvas.setAttribute('aria-label', resumoCurto);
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

function barraVozEstaAtiva() {
  return Boolean(
    barraLeituraVoz &&
    !barraLeituraVoz.hidden &&
    !apresentacaoAberta &&
    (!modalJson || modalJson.hidden)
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

  if (abrirBarra && !apresentacaoAberta && (!modalJson || modalJson.hidden)) {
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
    return gerarDescricaoRadar(obterDados().skills);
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
    'button, a, input, select, summary, canvas, h1, h2, li[data-descricao-voz], .chart-description-text'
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
    falarTexto(gerarDescricaoRadar(obterDados().skills), secao);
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

function definirEstadoBotaoSalvar(botaoId, modo, entidade) {
  const btn = document.getElementById(botaoId);
  if (!btn) return;
  const atualizando = modo === 'atualizar';
  const nomeCurto = atualizando ? 'Atualizar' : 'Adicionar';
  const rotulo = `${nomeCurto} ${entidade}`;
  btn.innerHTML = atualizando ? ICONES.atualizar : ICONES.adicionar;
  btn.setAttribute('aria-label', rotulo);
  btn.setAttribute('data-tooltip', nomeCurto);
}

// =========================================================
// CRUD DE SKILLS
// =========================================================

document.getElementById('form-skill').addEventListener('submit', (e) => {
  e.preventDefault();
  const dados = obterDados();
  const id = document.getElementById('skill-id').value;
  const nome = document.getElementById('skill-nome').value.trim();
  const nivelAtual = Number(document.getElementById('skill-atual').value);
  const nivelMeta = Number(document.getElementById('skill-meta').value);

  const editando = Boolean(id);
  if (editando) {
    const idx = dados.skills.findIndex(s => s.id === Number(id));
    if (idx !== -1) dados.skills[idx] = { id: Number(id), nome, nivelAtual, nivelMeta };
  } else {
    dados.skills.push({ id: Date.now(), nome, nivelAtual, nivelMeta });
  }

  e.target.reset();
  document.getElementById('skill-id').value = '';
  definirEstadoBotaoSalvar('btn-salvar-skill', 'adicionar', 'competência');
  salvarDados(dados);
  anunciarStatus(
    editando
      ? `Competência ${nome} atualizada. Nível atual ${nivelAtual} de 5, meta ${nivelMeta} de 5.`
      : `Competência ${nome} adicionada. Nível atual ${nivelAtual} de 5, meta ${nivelMeta} de 5.`
  );
});

function editarSkill(id) {
  const skill = obterDados().skills.find(s => s.id === id);
  if (!skill) return;
  document.getElementById('skill-id').value = skill.id;
  document.getElementById('skill-nome').value = skill.nome;
  document.getElementById('skill-atual').value = skill.nivelAtual;
  document.getElementById('skill-meta').value = skill.nivelMeta;
  definirEstadoBotaoSalvar('btn-salvar-skill', 'atualizar', 'competência');
  document.getElementById('skill-nome').focus();
  anunciarStatus(`Editando competência ${skill.nome}.`);
}

function removerSkill(id) {
  const dados = obterDados();
  const removida = dados.skills.find(s => s.id === id);
  dados.skills = dados.skills.filter(s => s.id !== id);
  salvarDados(dados);
  if (removida) {
    anunciarStatus(`Competência ${removida.nome} excluída.`);
  }
}

// =========================================================
// CRUD DE OBJETIVOS
// =========================================================

document.getElementById('form-objetivo').addEventListener('submit', (e) => {
  e.preventDefault();
  const dados = obterDados();
  const id = document.getElementById('obj-id').value;
  const titulo = document.getElementById('obj-titulo').value.trim();
  const progresso = Number(document.getElementById('obj-progresso').value);
  const prazo = document.getElementById('obj-prazo').value;

  const editando = Boolean(id);
  if (editando) {
    const idx = dados.objetivos.findIndex(o => o.id === Number(id));
    if (idx !== -1) dados.objetivos[idx] = { id: Number(id), titulo, progresso, prazo };
  } else {
    dados.objetivos.push({ id: Date.now(), titulo, progresso, prazo });
  }

  e.target.reset();
  document.getElementById('obj-id').value = '';
  definirEstadoBotaoSalvar('btn-salvar-obj', 'adicionar', 'objetivo');
  salvarDados(dados);
  anunciarStatus(
    editando
      ? `Objetivo ${titulo} atualizado com ${progresso} por cento de progresso.`
      : `Objetivo ${titulo} adicionado com ${progresso} por cento de progresso.`
  );
});

function editarObjetivo(id) {
  const obj = obterDados().objetivos.find(o => o.id === id);
  if (!obj) return;
  document.getElementById('obj-id').value = obj.id;
  document.getElementById('obj-titulo').value = obj.titulo;
  document.getElementById('obj-progresso').value = obj.progresso;
  document.getElementById('obj-prazo').value = obj.prazo;
  definirEstadoBotaoSalvar('btn-salvar-obj', 'atualizar', 'objetivo');
  document.getElementById('obj-titulo').focus();
  anunciarStatus(`Editando objetivo ${obj.titulo}.`);
}

function removerObjetivo(id) {
  const dados = obterDados();
  const removido = dados.objetivos.find(o => o.id === id);
  dados.objetivos = dados.objetivos.filter(o => o.id !== id);
  salvarDados(dados);
  if (removido) {
    anunciarStatus(`Objetivo ${removido.titulo} excluído.`);
  }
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
      const descVoz = escaparHtml(`Competência ${gerarDescricaoSkill(s)}`);
      return `
        <li data-descricao-voz="${descVoz}">
          <div>
            <strong>${nomeSeguro}</strong><br/>
            <small>
              Nível Atual: <span aria-hidden="true">${s.nivelAtual}/5</span><span class="sr-only">${s.nivelAtual} de 5</span>
              | Meta: <span aria-hidden="true">${s.nivelMeta}/5</span><span class="sr-only">${s.nivelMeta} de 5</span>
            </small>
          </div>
          <div class="item-actions">
            <button type="button" class="btn-listen-sm btn-ouvir-item btn-icon" onclick="ouvirSkill(${s.id}, this)" aria-label="Ouvir detalhes da competência ${nomeSeguro}" data-tooltip="Ouvir" ${suporteVoz ? '' : 'disabled'}>
              ${ICONES.ouvir}
            </button>
            <button type="button" class="btn-edit btn-icon" onclick="editarSkill(${s.id})" aria-label="Editar competência ${nomeSeguro}" data-tooltip="Editar">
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
      const prazoSeguro = escaparHtml(o.prazo);
      const prazoExtenso = escaparHtml(formatarDataPorExtenso(o.prazo));
      const descVoz = escaparHtml(`Objetivo ${gerarDescricaoObjetivo(o)}`);
      return `
        <li data-descricao-voz="${descVoz}">
          <div>
            <strong>${tituloSeguro}</strong><br/>
            <small>
              Progresso: ${o.progresso}% | Prazo: <span aria-hidden="true">${prazoSeguro}</span><span class="sr-only">${prazoExtenso}</span>
            </small>
          </div>
          <div class="item-actions">
            <button type="button" class="btn-listen-sm btn-ouvir-item btn-icon" onclick="ouvirObjetivo(${o.id}, this)" aria-label="Ouvir detalhes do objetivo ${tituloSeguro}" data-tooltip="Ouvir" ${suporteVoz ? '' : 'disabled'}>
              ${ICONES.ouvir}
            </button>
            <button type="button" class="btn-edit btn-icon" onclick="editarObjetivo(${o.id})" aria-label="Editar objetivo ${tituloSeguro}" data-tooltip="Editar">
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

  atualizarGrafico(dados.skills);
  atualizarDescricaoGrafico(dados.skills);
}

function atualizarGrafico(skills) {
  if (typeof Chart === 'undefined') return;
  const ctx = document.getElementById('radar-skills').getContext('2d');
  if (chartInstancia) chartInstancia.destroy();

  chartInstancia = new Chart(ctx, {
    type: 'radar',
    data: {
      labels: skills.map(s => s.nome),
      datasets: [
        {
          label: 'Nível Atual',
          data: skills.map(s => s.nivelAtual),
          backgroundColor: 'rgba(37, 99, 235, 0.25)',
          borderColor: '#2563eb',
          borderWidth: 2
        },
        {
          label: 'Meta',
          data: skills.map(s => s.nivelMeta),
          backgroundColor: 'rgba(16, 185, 129, 0.15)',
          borderColor: '#10b981',
          borderWidth: 2
        }
      ]
    },
    options: { scales: { r: { min: 0, max: 5, ticks: { stepSize: 1 } } } }
  });
}

// =========================================================
// VISUALIZAR JSON NO NAVEGADOR (COM FOCO ACESSÍVEL)
// =========================================================

const modalJson = document.getElementById('modal-json');
const jsonViewerCode = document.getElementById('json-viewer-code');

function definirFundoInerte(oculto) {
  const regioesFundo = [
    document.querySelector('.topbar'),
    document.querySelector('.a11y-bar'),
    document.getElementById('conteudo-principal')
  ];
  regioesFundo.forEach(el => {
    if (!el) return;
    if (oculto) {
      el.setAttribute('aria-hidden', 'true');
    } else {
      el.removeAttribute('aria-hidden');
    }
  });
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

  // Aprisionamento de foco (focus trap) dentro do modal quando aberto
  if (e.key === 'Tab' && !modalJson.hidden) {
    const focaveis = Array.from(
      modalJson.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')
    );
    if (!focaveis.length) return;
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    if (e.shiftKey && document.activeElement === primeiro) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primeiro.focus();
    }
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
  fecharMenuDados(false);
  const destino = modoPersistencia === 'local'
    ? 'suas edições locais'
    : 'suas edições locais e o arquivo db.json';
  if (confirm(`Deseja apagar ${destino} e voltar aos dados originais do db.js?`)) {
    const padrao = JSON.parse(JSON.stringify(DADOS_INICIAIS));
    salvarDados(padrao, true);
    anunciarStatus('Dados restaurados para o padrão inicial.');
  }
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
    ? `${escaparHtml(m.proximoObjetivo.titulo)} (${escaparHtml(formatarDataPorExtenso(m.proximoObjetivo.prazo))})`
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

  return `
    <section data-slide-key="radar">
      <div class="slide-inner">
        <div class="slide-header">
          <span class="slide-eyebrow">Mapeamento Visual</span>
          <h2 class="slide-title">Radar de Competências</h2>
          <p class="slide-subtitle">Comparação direta entre nível atual e meta planejada em escala de 0 a 5.</p>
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
              <div class="slide-insight-tag">Balanço Geral</div>
              <p class="slide-insight-main">Média ${m.mediaAtualFormatada} → ${m.mediaMetaFormatada}</p>
              <p class="slide-insight-sub">${m.skillsNaMeta} de ${m.totalSkills} competência(s) já na meta • Gap médio ${m.gapMedioFormatado} pt</p>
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

  const prazoExtenso = formatarDataPorExtenso(obj.prazo);

  return `
    <article class="slide-obj-card">
      <div class="slide-card-top">
        <h3 class="slide-card-title">${escaparHtml(obj.titulo)}</h3>
        <span class="slide-pill ${pillClass}">${pillTexto}</span>
      </div>
      <div class="slide-obj-progress-row">
        <span class="slide-obj-percent">${progresso}%</span>
        <span class="slide-obj-deadline">Prazo: <strong>${escaparHtml(prazoExtenso)}</strong></span>
      </div>
      <div class="slide-bar-track" aria-hidden="true">
        <div class="slide-bar-obj-fill" style="width: ${progresso}%"></div>
      </div>
    </article>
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
  return new Chart(ctx, {
    type: 'radar',
    data: {
      labels: skills.map(s => s.nome),
      datasets: [
        {
          label: 'Nível Atual',
          data: skills.map(s => s.nivelAtual),
          backgroundColor: 'rgba(56, 189, 248, 0.28)',
          borderColor: '#38bdf8',
          pointBackgroundColor: '#38bdf8',
          pointBorderColor: '#0f172a',
          pointRadius: 5,
          borderWidth: 3
        },
        {
          label: 'Meta',
          data: skills.map(s => s.nivelMeta),
          backgroundColor: 'rgba(52, 211, 153, 0.16)',
          borderColor: '#34d399',
          pointBackgroundColor: '#34d399',
          pointBorderColor: '#0f172a',
          pointRadius: 5,
          borderWidth: 3
        }
      ]
    },
    options: {
      responsive: false,
      maintainAspectRatio: false,
      devicePixelRatio: animar ? undefined : 2,
      animation: animar ? { duration: 400 } : false,
      layout: {
        padding: { top: 4, bottom: 12, left: 12, right: 12 }
      },
      plugins: {
        legend: {
          position: 'top',
          labels: {
            color: '#f8fafc',
            font: { size: 14, weight: '600' },
            padding: 12
          }
        }
      },
      scales: {
        r: {
          min: 0,
          max: 5,
          ticks: {
            stepSize: 1,
            color: '#cbd5e1',
            backdropColor: 'transparent',
            font: { size: 12 }
          },
          grid: { color: 'rgba(148, 163, 184, 0.25)' },
          angleLines: { color: 'rgba(148, 163, 184, 0.25)' },
          pointLabels: {
            color: '#f1f5f9',
            font: { size: 14, weight: '600' }
          }
        }
      }
    }
  });
}

function renderizarRadarSlide(skills) {
  if (chartSlideInstancia) {
    chartSlideInstancia.destroy();
    chartSlideInstancia = null;
  }
  const canvas = document.getElementById('radar-skills-slide');
  chartSlideInstancia = criarInstanciaRadarEscuro(canvas, skills, true);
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
  return `Slide 4: ${gerarResumoObjetivos(dados.objetivos)}`;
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
renderizarTudo();
inicializarPersistencia();

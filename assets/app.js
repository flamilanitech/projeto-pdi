let chartInstancia = null;
let abaGraficoAtiva = 'competencias'; // 'competencias' | 'objetivos'
let elementoFocoAnterior = null;
let focoAntesConfirmacao = null;
let focoFallbackConfirmacao = null;
let acaoConfirmacaoPendente = null;
let mensagemCancelamentoConfirmacao = 'Ação cancelada.';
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
// (Funções compartilhadas carregadas via assets/pdi-shared.js)
// =========================================================

function gerarDescricaoGraficoAtivo(dados) {
  const origem = dados && typeof dados === 'object' && !Array.isArray(dados)
    ? dados
    : obterDados();
  if (abaGraficoAtiva === 'objetivos') {
    return gerarDescricaoRadarObjetivos(origem.objetivos || []);
  }
  return gerarDescricaoRadar(origem.skills || []);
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

  if (abrirBarra && !algumModalAberto()) {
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
  if (alvo === barraLeituraVoz || alvo.closest('#btn-toggle-voz, #btn-fechar-voz, #btn-ler-tudo, #btn-pausar-voz, #btn-parar-voz, #btn-modo-leitura, #btn-ouvir-radar, #btn-ouvir-skills, #btn-ouvir-objetivos, #btn-ouvir-json, .btn-ouvir-item')) {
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
      document.getElementById('btn-ouvir-json')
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
  const manterOculto = oculto || algumModalAberto();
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
// MENU APRESENTAR -> NAVEGAÇÃO PARA pages/presentation.html
// =========================================================

const btnApresentar = document.getElementById('btn-apresentar');
const btnMenuApresentar = document.getElementById('btn-menu-apresentar');
const menuApresentarDropdown = document.getElementById('menu-apresentar-dropdown');
const btnBaixarPdfMenu = document.getElementById('btn-baixar-pdf-menu');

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

function navegarParaApresentacao({ slide = 0, telaCheia = false, baixarPdf = false } = {}) {
  fecharMenuApresentar(false);
  pararLeituraVoz(false);

  try {
    window.name = JSON.stringify({
      __pdiPresentationPayload: true,
      dados: obterDados(),
      tipoGrafico: tipoGraficoPreferido,
      velocidadeVoz: obterVelocidadeVoz()
    });
  } catch (err) {
    // Fallback silencioso via localStorage / servidor
  }

  const params = new URLSearchParams();
  const indiceSlide = Math.max(0, Math.min(4, Number(slide) || 0));
  if (indiceSlide > 0) params.set('slide', String(indiceSlide));
  if (telaCheia) params.set('fullscreen', '1');
  if (baixarPdf) params.set('download', 'pdf');

  const query = params.toString();
  window.location.href = 'pages/presentation.html' + (query ? `?${query}` : '');
}

function inicializarApresentacao() {
  btnApresentar?.addEventListener('click', () => navegarParaApresentacao({ slide: 0 }));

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
      navegarParaApresentacao({ slide: idx, telaCheia });
    });
  });

  btnBaixarPdfMenu?.addEventListener('click', () => {
    navegarParaApresentacao({ slide: 0, baixarPdf: true });
  });

  document.addEventListener('click', (e) => {
    if (menuApresentarDropdown && !menuApresentarDropdown.hidden && !e.target.closest('.present-menu-wrapper')) {
      fecharMenuApresentar(false);
    }
  });
}

// =========================================================
// EVOLUÇÃO DE DESEMPENHO -> NAVEGAÇÃO E SNAPSHOT RÁPIDO
// =========================================================

const btnEvolucaoDesempenho = document.getElementById('btn-evolucao-desempenho');
const btnSalvarSnapshotMenu = document.getElementById('btn-salvar-snapshot-menu');

function navegarParaEvolucaoDesempenho() {
  fecharMenuApresentar(false);
  fecharMenuDados(false);
  pararLeituraVoz(false);

  try {
    window.name = JSON.stringify({
      __pdiEvolutionPayload: true,
      dados: obterDados()
    });
  } catch (err) {
    // Fallback silencioso via localStorage / servidor
  }

  window.location.href = 'pages/performance-evolution.html';
}

async function salvarSnapshotRapidoPdi() {
  fecharMenuDados(false);
  const dados = obterDados();

  if (modoPersistencia === 'servidor') {
    try {
      atualizarIndicadorDb('Salvando fase no histórico...', 'saving');
      const resp = await fetch('/api/historico', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skills: dados.skills,
          objetivos: dados.objetivos,
          rotulo: 'Registro manual (Painel PDI)',
          origem: 'manual'
        })
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const { fase } = await resp.json();
      atualizarIndicadorDb('db.json: Sincronizado (servidor)', 'connected');
      anunciarStatus(`Fase salva em db-json/historico/${fase.arquivo}.`);
      alert(`Fase de desempenho salva em:\ndb-json/historico/${fase.arquivo}`);
      return;
    } catch (err) {
      atualizarIndicadorDb('Erro ao salvar fase', 'error');
      alert('Não foi possível salvar a fase no servidor: ' + err.message);
      return;
    }
  }

  const { arquivo, conteudo } = criarPayloadArquivoSnapshot(dados, {
    rotulo: 'Registro manual (Painel PDI)',
    origem: 'manual'
  });
  const historico = obterHistoricoLocal();
  const faseNorm = normalizarFaseSnapshot(conteudo, arquivo);
  historico.push(faseNorm);
  salvarHistoricoLocal(historico);

  const blob = new Blob([JSON.stringify(conteudo, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = arquivo;
  a.click();
  URL.revokeObjectURL(url);

  anunciarStatus(`Fase ${arquivo} salva no histórico local e exportada.`);
}

function inicializarEvolucaoDesempenho() {
  btnEvolucaoDesempenho?.addEventListener('click', navegarParaEvolucaoDesempenho);
  btnSalvarSnapshotMenu?.addEventListener('click', salvarSnapshotRapidoPdi);
}

inicializarApresentacao();
inicializarEvolucaoDesempenho();
inicializarControlesVoz();
inicializarAbasGrafico();
renderizarTudo();
inicializarPersistencia();

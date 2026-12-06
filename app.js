const STORAGE_KEY = 'pdi_local_v1';
const VOICE_RATE_KEY = 'pdi_voz_velocidade_v1';

let chartInstancia = null;
let elementoFocoAnterior = null;

// Estado da síntese de voz (Web Speech API)
const suporteVoz = 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
let vozPortugues = null;
let utteranceAtual = null;
let elementoEmLeitura = null;
let estaLendo = false;
let estaPausado = false;
let modoLeituraInterativa = false;
let ultimaLeituraInterativa = { texto: '', instante: 0 };

function obterDados() {
  const salvo = localStorage.getItem(STORAGE_KEY);
  if (salvo) return JSON.parse(salvo);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(DADOS_INICIAIS));
  return JSON.parse(JSON.stringify(DADOS_INICIAIS));
}

function salvarDados(dados) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(dados));
  renderizarTudo();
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

const btnLerTudo = document.getElementById('btn-ler-tudo');
const btnPausarVoz = document.getElementById('btn-pausar-voz');
const btnPararVoz = document.getElementById('btn-parar-voz');
const btnModoLeitura = document.getElementById('btn-modo-leitura');
const selectVelocidade = document.getElementById('velocidade-voz');
const indicadorVoz = document.getElementById('indicador-voz');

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
  if (btnPausarVoz) {
    btnPausarVoz.disabled = !estaLendo;
    btnPausarVoz.textContent = estaPausado ? 'Retomar' : 'Pausar';
  }
  if (btnPararVoz) {
    btnPararVoz.disabled = !estaLendo;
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

function falarTexto(texto, elementoDestaque = null) {
  if (!suporteVoz) {
    anunciarStatus('Seu navegador não oferece suporte à leitura por voz.');
    return;
  }
  const limpo = String(texto || '').replace(/\s+/g, ' ').trim();
  if (!limpo) return;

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
  if (alvo.closest('#btn-ler-tudo, #btn-pausar-voz, #btn-parar-voz, #btn-modo-leitura, #btn-ouvir-radar, #btn-ouvir-skills, #btn-ouvir-objetivos, #btn-ouvir-json, .btn-ouvir-item')) {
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

  falarTexto(texto, elementoAlvo);
}

function inicializarControlesVoz() {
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
  elementoFocoAnterior = document.activeElement;
  jsonViewerCode.textContent = JSON.stringify(obterDados(), null, 2);
  modalJson.hidden = false;
  definirFundoInerte(true);
  document.getElementById('btn-fechar-modal').focus();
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
    if (!modalJson.hidden) {
      fecharModalJson();
      return;
    }
    if (estaLendo) {
      pararLeituraVoz(true);
    }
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
document.getElementById('btn-importar').addEventListener('click', () => inputImportar.click());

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
  if (confirm('Deseja apagar suas edições locais e voltar aos dados originais do db.js?')) {
    localStorage.removeItem(STORAGE_KEY);
    renderizarTudo();
    anunciarStatus('Dados restaurados para o padrão inicial.');
  }
});

inicializarControlesVoz();
renderizarTudo();

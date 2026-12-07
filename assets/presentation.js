// =========================================================
// PÁGINA DEDICADA DE APRESENTAÇÃO DE SLIDES (REVEAL.JS)
// =========================================================

let revealInstancia = null;
let chartSlideInstancia = null;
let chartSlideObjetivosInstancia = null;
let dadosApresentacao = null;
let gerandoPdf = false;

// Estado da leitura por voz na apresentação (Web Speech API)
const suporteVoz = 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
let vozPortugues = null;
let utteranceAtual = null;
let estaLendoSlide = false;
let velocidadeVozApresentacao = (() => {
  try {
    const salva = Number(localStorage.getItem(VOICE_RATE_KEY));
    return Number.isFinite(salva) && salva > 0 ? salva : 1;
  } catch (err) {
    return 1;
  }
})();

const presentationOverlay = document.getElementById('presentation-overlay');
const pdiRevealEl = document.getElementById('pdi-reveal');
const pdiSlidesEl = document.getElementById('pdi-slides');
const btnOuvirSlide = document.getElementById('btn-ouvir-slide');
const btnBaixarPdfSlide = document.getElementById('btn-baixar-pdf-slide');
const btnVisaoGeralSlides = document.getElementById('btn-visao-geral-slides');
const btnTelaCheia = document.getElementById('btn-tela-cheia');
const btnVoltarPdi = document.getElementById('btn-voltar-pdi');
const botoesNavSlide = Array.from(document.querySelectorAll('.presentation-nav-btn'));

const NOMES_SLIDES = [
  'Resumo do PDI',
  'Radar de Competências',
  'Skills (Competências)',
  'Radar de Objetivos',
  'Objetivos e Metas'
];

const REVEAL_KEYBOARD_CONFIG = {
  27: null, // Escape gerenciado para parar voz, sair da visão geral ou voltar ao PDI
  70: null  // Tecla F gerenciada para colocar toda a apresentação em tela cheia
};

// =========================================================
// CARREGAMENTO DE DADOS (SERVIDOR / LOCALSTORAGE / WINDOW.NAME)
// =========================================================

function lerPayloadNavegacao() {
  if (!window.name) return null;
  try {
    const parsed = JSON.parse(window.name);
    if (parsed && parsed.__pdiPresentationPayload) {
      return parsed;
    }
  } catch (err) {
    // Ignora window.name de outro formato
  }
  return null;
}

async function carregarDadosApresentacao() {
  const payload = lerPayloadNavegacao();
  if (payload) {
    if (payload.tipoGrafico === 'barras' || payload.tipoGrafico === 'radar') {
      tipoGraficoPreferido = payload.tipoGrafico;
    }
    const vel = Number(payload.velocidadeVoz);
    if (Number.isFinite(vel) && vel > 0) {
      velocidadeVozApresentacao = vel;
    }
  }

  const ehHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';
  if (ehHttp) {
    try {
      const resp = await fetch('/api/db', { cache: 'no-store' });
      if (resp.ok) {
        const dadosServidor = await resp.json();
        if (dadosValidos(dadosServidor)) {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(dadosServidor));
          } catch (err) {
            // Ignora falha de localStorage
          }
          dadosApresentacao = dadosServidor;
          return dadosApresentacao;
        }
      }
    } catch (err) {
      // Continua para os fallbacks locais abaixo
    }
  }

  // Em abertura direta (file://), o payload passado por index.html via window.name garante dados atualizados
  if (payload && dadosValidos(payload.dados)) {
    dadosApresentacao = payload.dados;
    return dadosApresentacao;
  }

  dadosApresentacao = obterDados();
  return dadosApresentacao;
}

function obterDadosAtuaisApresentacao() {
  return dadosApresentacao || obterDados();
}

// =========================================================
// LEITURA POR VOZ NA APRESENTAÇÃO
// =========================================================

function carregarVozPortugues() {
  if (!suporteVoz) return;
  const vozes = window.speechSynthesis.getVoices();
  if (!vozes.length) return;
  vozPortugues =
    vozes.find(v => v.lang && v.lang.toLowerCase() === 'pt-br') ||
    vozes.find(v => v.lang && v.lang.toLowerCase().startsWith('pt')) ||
    null;
}

function atualizarBotaoOuvirSlide() {
  if (!btnOuvirSlide) return;
  const label = btnOuvirSlide.querySelector('.voice-slide-label');
  btnOuvirSlide.classList.toggle('is-speaking', estaLendoSlide);
  btnOuvirSlide.setAttribute('aria-pressed', String(estaLendoSlide));
  btnOuvirSlide.setAttribute(
    'aria-label',
    estaLendoSlide ? 'Parar leitura por voz do slide' : 'Ouvir conteúdo do slide atual'
  );
  if (label) {
    label.textContent = estaLendoSlide ? 'Parar leitura' : 'Ouvir slide';
  }
}

function pararLeituraSlide(anunciar = false) {
  if (!suporteVoz) return;
  window.speechSynthesis.cancel();
  utteranceAtual = null;
  estaLendoSlide = false;
  atualizarBotaoOuvirSlide();
  if (anunciar) anunciarStatus('Leitura por voz interrompida.');
}

function falarTextoSlide(texto) {
  if (!suporteVoz) {
    anunciarStatus('Seu navegador não oferece suporte à leitura por voz.');
    return;
  }
  const limpo = String(texto || '').replace(/\s+/g, ' ').trim();
  if (!limpo) return;

  window.speechSynthesis.cancel();
  if (!vozPortugues) carregarVozPortugues();

  const utterance = new SpeechSynthesisUtterance(limpo);
  utterance.lang = vozPortugues?.lang || 'pt-BR';
  if (vozPortugues) utterance.voice = vozPortugues;
  utterance.rate = velocidadeVozApresentacao;
  utterance.pitch = 1;

  utteranceAtual = utterance;

  utterance.onstart = () => {
    if (utteranceAtual !== utterance) return;
    estaLendoSlide = true;
    atualizarBotaoOuvirSlide();
  };

  utterance.onend = () => {
    if (utteranceAtual !== utterance) return;
    utteranceAtual = null;
    estaLendoSlide = false;
    atualizarBotaoOuvirSlide();
  };

  utterance.onerror = () => {
    if (utteranceAtual !== utterance) return;
    utteranceAtual = null;
    estaLendoSlide = false;
    atualizarBotaoOuvirSlide();
  };

  estaLendoSlide = true;
  atualizarBotaoOuvirSlide();
  window.speechSynthesis.speak(utterance);
}

// =========================================================
// CONSTRUÇÃO DOS SLIDES
// =========================================================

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

// =========================================================
// GRÁFICOS ESCUROS DOS SLIDES E EXPORTAÇÃO PDF
// =========================================================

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

function definirEstadoBotaoPdf(carregando) {
  if (!btnBaixarPdfSlide) return;
  btnBaixarPdfSlide.disabled = carregando;
  const label = btnBaixarPdfSlide.querySelector('.pdf-btn-label');
  if (label) {
    label.textContent = carregando ? 'Gerando PDF...' : 'Baixar PDF';
  }
}

async function baixarApresentacaoPdf() {
  if (gerandoPdf) return;

  const JsPdfCtor = window.jspdf && window.jspdf.jsPDF;
  if (typeof window.html2canvas !== 'function' || typeof JsPdfCtor !== 'function') {
    alert('Bibliotecas de exportação PDF não foram carregadas. Verifique sua conexão com a internet e tente novamente.');
    return;
  }

  gerandoPdf = true;
  definirEstadoBotaoPdf(true);
  anunciarStatus('Gerando PDF da apresentação. Aguarde...');

  const dados = obterDadosAtuaisApresentacao();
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
    definirEstadoBotaoPdf(false);
  }
}

// =========================================================
// NAVEGAÇÃO, TELA CHEIA E INICIALIZAÇÃO
// =========================================================

function atualizarNavApresentacao(indiceH) {
  botoesNavSlide.forEach(btn => {
    const alvo = Number(btn.dataset.goSlide);
    const ativo = alvo === indiceH;
    btn.classList.toggle('is-active', ativo);
    btn.setAttribute('aria-current', ativo ? 'step' : 'false');
  });
}

function gerarTextoSlideAtual(indiceH) {
  const dados = obterDadosAtuaisApresentacao();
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

  const dados = obterDadosAtuaisApresentacao();
  if (indiceH === 1) {
    requestAnimationFrame(() => {
      renderizarRadarSlide(dados.skills);
    });
  } else if (indiceH === 3) {
    requestAnimationFrame(() => {
      renderizarRadarObjetivosSlide(dados.objetivos);
    });
  }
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
    anunciarStatus('Pressione a tecla F ou clique em Tela cheia para alternar o modo tela cheia.');
  }
}

function atualizarBotaoTelaCheia() {
  if (!btnTelaCheia) return;
  const emTelaCheia = document.fullscreenElement === presentationOverlay;
  btnTelaCheia.textContent = emTelaCheia ? 'Sair da tela cheia' : 'Tela cheia';
  if (revealInstancia) {
    setTimeout(() => revealInstancia.layout(), 80);
  }
}

function voltarAoPainelPdi() {
  pararLeituraSlide(false);
  try {
    window.name = '';
  } catch (err) {
    // Ignora
  }
  window.location.href = '../index.html';
}

async function inicializarPaginaApresentacao() {
  if (!suporteVoz && btnOuvirSlide) {
    btnOuvirSlide.disabled = true;
  } else if (suporteVoz) {
    carregarVozPortugues();
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', carregarVozPortugues);
    } else {
      window.speechSynthesis.onvoiceschanged = carregarVozPortugues;
    }
  }

  const dados = await carregarDadosApresentacao();
  const metricas = calcularMetricasPDI(dados);

  if (typeof Reveal === 'undefined') {
    pdiSlidesEl.innerHTML = '<section><div class="slide-inner"><div class="slide-empty-state">Reveal.js não foi carregado. Verifique sua conexão com a internet para exibir os slides.</div></div></section>';
    return;
  }

  pdiSlidesEl.innerHTML = [
    construirSlideResumo(dados, metricas),
    construirSlideRadar(dados, metricas),
    construirSlideSkills(dados),
    construirSlideRadarObjetivos(dados, metricas),
    construirSlideObjetivos(dados)
  ].join('');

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

  const params = new URLSearchParams(window.location.search);
  const slideParam = Number(params.get('slide') || 0);
  const indiceSeguro = Math.max(0, Math.min(NOMES_SLIDES.length - 1, Number.isFinite(slideParam) ? slideParam : 0));
  const pedirTelaCheia = params.get('fullscreen') === '1' || params.get('fullscreen') === 'true';
  const pedirDownloadPdf = params.get('download') === 'pdf';

  revealInstancia.slide(indiceSeguro, 0);
  atualizarNavApresentacao(indiceSeguro);

  requestAnimationFrame(() => {
    revealInstancia.layout();
    renderizarRadarSlide(dados.skills);
    renderizarRadarObjetivosSlide(dados.objetivos);
  });

  if (pedirTelaCheia) {
    alternarTelaCheiaApresentacao(true);
  }

  if (pedirDownloadPdf) {
    setTimeout(() => {
      baixarApresentacaoPdf();
    }, 350);
  }

  anunciarStatus(`Apresentação aberta no slide ${indiceSeguro + 1}: ${NOMES_SLIDES[indiceSeguro]}. Use as setas do teclado para navegar ou Escape para voltar ao PDI.`);
}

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
  if (estaLendoSlide) {
    pararLeituraSlide(true);
    return;
  }
  const indices = revealInstancia ? revealInstancia.getIndices() : { h: 0 };
  falarTextoSlide(gerarTextoSlideAtual(indices.h));
});

btnBaixarPdfSlide?.addEventListener('click', baixarApresentacaoPdf);

btnVisaoGeralSlides?.addEventListener('click', () => {
  if (revealInstancia) revealInstancia.toggleOverview();
});

btnTelaCheia?.addEventListener('click', () => alternarTelaCheiaApresentacao(false));

btnVoltarPdi?.addEventListener('click', (e) => {
  e.preventDefault();
  voltarAoPainelPdi();
});

document.addEventListener('fullscreenchange', atualizarBotaoTelaCheia);
window.addEventListener('beforeunload', () => pararLeituraSlide(false));

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (estaLendoSlide) {
      e.preventDefault();
      pararLeituraSlide(true);
      return;
    }
    if (revealInstancia && revealInstancia.isOverview()) {
      e.preventDefault();
      revealInstancia.toggleOverview(false);
      return;
    }
    if (document.fullscreenElement === presentationOverlay && document.exitFullscreen) {
      return; // Deixa o navegador sair primeiro da tela cheia
    }
    e.preventDefault();
    voltarAoPainelPdi();
    return;
  }

  if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    alternarTelaCheiaApresentacao(false);
  }
});

inicializarPaginaApresentacao();

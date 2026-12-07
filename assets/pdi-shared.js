// =========================================================
// MÓDULO COMPARTILHADO DO PDI (DADOS, MÉTRICAS E GRÁFICOS)
// Utilizado por index.html (assets/app.js) e pages/presentation.html (assets/presentation.js)
// =========================================================

const STORAGE_KEY = 'pdi_local_v1';
const HISTORY_STORAGE_KEY = 'pdi_historico_fases_v1';
const VOICE_RATE_KEY = 'pdi_voz_velocidade_v1';
const CHART_TYPE_KEY = 'pdi_grafico_tipo_v1';

const MIN_SKILLS_RADAR = 3;
const MIN_OBJETIVOS_RADAR = 3;

let tipoGraficoPreferido = (() => {
  try {
    return localStorage.getItem(CHART_TYPE_KEY) === 'barras' ? 'barras' : 'radar';
  } catch (err) {
    return 'radar';
  }
})();

function dadosValidos(obj) {
  return Boolean(obj && Array.isArray(obj.skills) && Array.isArray(obj.objetivos));
}

function obterDados() {
  try {
    const salvo = localStorage.getItem(STORAGE_KEY);
    if (salvo) {
      const parsed = JSON.parse(salvo);
      if (dadosValidos(parsed)) return parsed;
    }
  } catch (err) {
    // Fallback para DADOS_INICIAIS abaixo
  }
  const inicial = JSON.parse(JSON.stringify(DADOS_INICIAIS));
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(inicial));
  } catch (err) {
    // Ignora caso localStorage esteja indisponível
  }
  return inicial;
}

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

function formatarNumeroPtBr(valor) {
  return Number(valor).toFixed(1).replace('.', ',');
}

function pad2Numero(n) {
  return String(n).padStart(2, '0');
}

function construirInfoDataSnapshot(dataIso, horaTexto) {
  const agora = new Date();
  let ano = agora.getFullYear();
  let mes = agora.getMonth() + 1;
  let dia = agora.getDate();
  let hora = agora.getHours();
  let minuto = agora.getMinutes();
  let segundo = agora.getSeconds();

  if (typeof dataIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dataIso.trim())) {
    const [a, m, d] = dataIso.trim().split('-').map(Number);
    const teste = new Date(a, m - 1, d);
    if (!Number.isNaN(teste.getTime()) && teste.getFullYear() === a && teste.getMonth() === m - 1 && teste.getDate() === d) {
      ano = a;
      mes = m;
      dia = d;
    }
  }

  if (typeof horaTexto === 'string') {
    const matchHora = horaTexto.trim().match(/^(\d{1,2})[:hH-](\d{2})(?:[:mM-](\d{2}))?/);
    if (matchHora) {
      const h = Number(matchHora[1]);
      const min = Number(matchHora[2]);
      const seg = matchHora[3] !== undefined ? Number(matchHora[3]) : 0;
      if (h >= 0 && h <= 23 && min >= 0 && min <= 59 && seg >= 0 && seg <= 59) {
        hora = h;
        minuto = min;
        segundo = seg;
      }
    }
  }

  const dataObj = new Date(ano, mes - 1, dia, hora, minuto, segundo);
  const dStr = pad2Numero(dia);
  const mStr = pad2Numero(mes);
  const hStr = pad2Numero(hora);
  const minStr = pad2Numero(minuto);
  const sStr = pad2Numero(segundo);

  return {
    dataObj,
    timestamp: dataObj.getTime(),
    dataIso: `${ano}-${mStr}-${dStr}`,
    dataBr: `${dStr}/${mStr}/${ano}`,
    horaBr: `${hStr}:${minStr}:${sStr}`,
    arquivo: `db-${dStr}-${mStr}-${ano}-${hStr}-${minStr}-${sStr}.json`
  };
}

function extrairInfoSnapshotPorNome(nomeArquivo, meta, fallbackTimestamp) {
  const match = String(nomeArquivo || '').match(
    /^db-(\d{2})-(\d{2})-(\d{4})(?:[-_](\d{2})[hH:-](\d{2})(?:[mM:-](\d{2}))?)?/
  );
  if (match) {
    const dia = Number(match[1]);
    const mes = Number(match[2]);
    const ano = Number(match[3]);
    const hora = match[4] !== undefined ? Number(match[4]) : 0;
    const minuto = match[5] !== undefined ? Number(match[5]) : 0;
    const segundo = match[6] !== undefined ? Number(match[6]) : 0;
    const dataObj = new Date(ano, mes - 1, dia, hora, minuto, segundo);
    if (!Number.isNaN(dataObj.getTime())) {
      return {
        dataIso: `${ano}-${pad2Numero(mes)}-${pad2Numero(dia)}`,
        dataBr: `${pad2Numero(dia)}/${pad2Numero(mes)}/${ano}`,
        horaBr: `${pad2Numero(hora)}:${pad2Numero(minuto)}:${pad2Numero(segundo)}`,
        timestamp: dataObj.getTime()
      };
    }
  }

  if (meta && meta.registradoEm) {
    const parsed = new Date(meta.registradoEm);
    if (!Number.isNaN(parsed.getTime())) {
      return {
        dataIso: `${parsed.getFullYear()}-${pad2Numero(parsed.getMonth() + 1)}-${pad2Numero(parsed.getDate())}`,
        dataBr: `${pad2Numero(parsed.getDate())}/${pad2Numero(parsed.getMonth() + 1)}/${parsed.getFullYear()}`,
        horaBr: `${pad2Numero(parsed.getHours())}:${pad2Numero(parsed.getMinutes())}:${pad2Numero(parsed.getSeconds())}`,
        timestamp: parsed.getTime()
      };
    }
  }

  const ref = new Date(Number.isFinite(fallbackTimestamp) ? fallbackTimestamp : Date.now());
  return {
    dataIso: `${ref.getFullYear()}-${pad2Numero(ref.getMonth() + 1)}-${pad2Numero(ref.getDate())}`,
    dataBr: `${pad2Numero(ref.getDate())}/${pad2Numero(ref.getMonth() + 1)}/${ref.getFullYear()}`,
    horaBr: `${pad2Numero(ref.getHours())}:${pad2Numero(ref.getMinutes())}:${pad2Numero(ref.getSeconds())}`,
    timestamp: ref.getTime()
  };
}

function criarPayloadArquivoSnapshot(dados, opcoes = {}) {
  const info = construirInfoDataSnapshot(opcoes.dataIso, opcoes.hora);
  const nomeArquivo = opcoes.arquivo || info.arquivo;
  return {
    arquivo: nomeArquivo,
    info,
    conteudo: {
      meta: {
        arquivo: nomeArquivo,
        registradoEm: info.dataObj.toISOString(),
        data: info.dataBr,
        hora: info.horaBr,
        rotulo: typeof opcoes.rotulo === 'string' ? opcoes.rotulo.trim().slice(0, 120) : '',
        observacao: typeof opcoes.observacao === 'string' ? opcoes.observacao.trim().slice(0, 500) : '',
        origem: typeof opcoes.origem === 'string' ? opcoes.origem : 'manual'
      },
      skills: JSON.parse(JSON.stringify(Array.isArray(dados.skills) ? dados.skills : [])),
      objetivos: JSON.parse(JSON.stringify(Array.isArray(dados.objetivos) ? dados.objetivos : []))
    }
  };
}

function normalizarFaseSnapshot(bruto, nomeArquivoFallback, fallbackTimestamp) {
  if (!bruto || !dadosValidos(bruto)) return null;
  const meta = bruto.meta && typeof bruto.meta === 'object' ? bruto.meta : {};
  const arquivo = String(bruto.arquivo || meta.arquivo || nomeArquivoFallback || construirInfoDataSnapshot().arquivo);
  const infoData = extrairInfoSnapshotPorNome(arquivo, meta, fallbackTimestamp);
  return {
    arquivo,
    dataIso: bruto.dataIso || infoData.dataIso,
    dataBr: bruto.dataBr || infoData.dataBr,
    horaBr: bruto.horaBr || infoData.horaBr,
    timestamp: Number.isFinite(bruto.timestamp) ? bruto.timestamp : infoData.timestamp,
    rotulo: typeof bruto.rotulo === 'string' ? bruto.rotulo : (typeof meta.rotulo === 'string' ? meta.rotulo : ''),
    observacao: typeof bruto.observacao === 'string' ? bruto.observacao : (typeof meta.observacao === 'string' ? meta.observacao : ''),
    origem: typeof bruto.origem === 'string' ? bruto.origem : (typeof meta.origem === 'string' ? meta.origem : 'local'),
    skills: Array.isArray(bruto.skills) ? bruto.skills : [],
    objetivos: Array.isArray(bruto.objetivos) ? bruto.objetivos : []
  };
}

function obterHistoricoLocal() {
  try {
    const salvo = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!salvo) return [];
    const lista = JSON.parse(salvo);
    if (!Array.isArray(lista)) return [];
    return lista
      .map((item) => normalizarFaseSnapshot(item))
      .filter(Boolean)
      .sort((a, b) => (a.timestamp - b.timestamp) || a.arquivo.localeCompare(b.arquivo));
  } catch (err) {
    return [];
  }
}

function salvarHistoricoLocal(fases) {
  try {
    const ordenadas = [...(Array.isArray(fases) ? fases : [])]
      .sort((a, b) => (a.timestamp - b.timestamp) || a.arquivo.localeCompare(b.arquivo));
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(ordenadas));
  } catch (err) {
    // Ignora falha de armazenamento local
  }
}

function dividirEmPaginas(lista, tamanho) {
  const paginas = [];
  for (let i = 0; i < lista.length; i += tamanho) {
    paginas.push(lista.slice(i, i + tamanho));
  }
  return paginas;
}

function anunciarStatus(mensagem) {
  const regiaoStatus = document.getElementById('status-acessibilidade');
  if (!regiaoStatus) return;
  regiaoStatus.textContent = '';
  setTimeout(() => {
    regiaoStatus.textContent = mensagem;
  }, 50);
}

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

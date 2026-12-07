const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = path.resolve(__dirname, '..');
const DB_DIR = path.join(ROOT_DIR, 'db-json');
const DB_FILE = path.join(DB_DIR, 'db.json');
const HISTORY_DIR = path.join(DB_DIR, 'historico');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function lerDbJson() {
  if (!fs.existsSync(DB_FILE)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
    const vazio = { skills: [], objetivos: [] };
    fs.writeFileSync(DB_FILE, JSON.stringify(vazio, null, 2) + '\n', 'utf8');
    return vazio;
  }
  const conteudo = fs.readFileSync(DB_FILE, 'utf8');
  const dados = JSON.parse(conteudo);
  if (!Array.isArray(dados.skills) || !Array.isArray(dados.objetivos)) {
    throw new Error('Estrutura de db.json inválida (esperado { skills: [], objetivos: [] }).');
  }
  return dados;
}

function garantirPastaHistorico() {
  fs.mkdirSync(HISTORY_DIR, { recursive: true });
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function construirDataReferencia(dataIso, horaTexto) {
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
  return {
    dataObj,
    ano,
    mes,
    dia,
    hora,
    minuto,
    segundo,
    prefixoData: `db-${pad2(dia)}-${pad2(mes)}-${ano}`,
    dataIso: `${ano}-${pad2(mes)}-${pad2(dia)}`,
    dataBr: `${pad2(dia)}/${pad2(mes)}/${ano}`,
    horaBr: `${pad2(hora)}:${pad2(minuto)}:${pad2(segundo)}`,
    horaArquivo: `${pad2(hora)}-${pad2(minuto)}-${pad2(segundo)}`
  };
}

function gerarNomeArquivoUnicoHistorico(infoData) {
  garantirPastaHistorico();
  const base = `${infoData.prefixoData}-${infoData.horaArquivo}`;
  let candidato = `${base}.json`;
  let contador = 2;
  while (fs.existsSync(path.join(HISTORY_DIR, candidato))) {
    candidato = `${base}-${contador}.json`;
    contador += 1;
  }
  return candidato;
}

function extrairInfoDataDoNome(nomeArquivo, meta, stats) {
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
        dataIso: `${ano}-${pad2(mes)}-${pad2(dia)}`,
        dataBr: `${pad2(dia)}/${pad2(mes)}/${ano}`,
        horaBr: `${pad2(hora)}:${pad2(minuto)}:${pad2(segundo)}`,
        timestamp: dataObj.getTime()
      };
    }
  }

  if (meta && meta.registradoEm) {
    const parsed = new Date(meta.registradoEm);
    if (!Number.isNaN(parsed.getTime())) {
      return {
        dataIso: `${parsed.getFullYear()}-${pad2(parsed.getMonth() + 1)}-${pad2(parsed.getDate())}`,
        dataBr: `${pad2(parsed.getDate())}/${pad2(parsed.getMonth() + 1)}/${parsed.getFullYear()}`,
        horaBr: `${pad2(parsed.getHours())}:${pad2(parsed.getMinutes())}:${pad2(parsed.getSeconds())}`,
        timestamp: parsed.getTime()
      };
    }
  }

  const mtime = stats && stats.mtime ? stats.mtime : new Date();
  return {
    dataIso: `${mtime.getFullYear()}-${pad2(mtime.getMonth() + 1)}-${pad2(mtime.getDate())}`,
    dataBr: `${pad2(mtime.getDate())}/${pad2(mtime.getMonth() + 1)}/${mtime.getFullYear()}`,
    horaBr: `${pad2(mtime.getHours())}:${pad2(mtime.getMinutes())}:${pad2(mtime.getSeconds())}`,
    timestamp: mtime.getTime()
  };
}

function validarNomeArquivoHistorico(nomeArquivo) {
  if (typeof nomeArquivo !== 'string' || !nomeArquivo) return null;
  const limpo = path.basename(nomeArquivo);
  if (limpo !== nomeArquivo) return null;
  if (!/^[a-zA-Z0-9._-]+\.json$/i.test(limpo)) return null;
  const caminhoResolvido = path.resolve(HISTORY_DIR, limpo);
  if (!caminhoResolvido.startsWith(HISTORY_DIR + path.sep)) return null;
  return { nome: limpo, caminho: caminhoResolvido };
}

function lerSnapshotHistorico(nomeArquivo) {
  const validado = validarNomeArquivoHistorico(nomeArquivo);
  if (!validado || !fs.existsSync(validado.caminho)) return null;
  const stats = fs.statSync(validado.caminho);
  if (!stats.isFile()) return null;

  const conteudo = fs.readFileSync(validado.caminho, 'utf8');
  const parsed = JSON.parse(conteudo);
  if (!parsed || !Array.isArray(parsed.skills) || !Array.isArray(parsed.objetivos)) {
    throw new Error(`Arquivo ${validado.nome} não possui estrutura válida ({ skills, objetivos }).`);
  }

  const meta = parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {};
  const infoData = extrairInfoDataDoNome(validado.nome, meta, stats);

  return {
    arquivo: validado.nome,
    dataIso: infoData.dataIso,
    dataBr: infoData.dataBr,
    horaBr: infoData.horaBr,
    timestamp: infoData.timestamp,
    rotulo: typeof meta.rotulo === 'string' ? meta.rotulo : '',
    observacao: typeof meta.observacao === 'string' ? meta.observacao : '',
    origem: typeof meta.origem === 'string' ? meta.origem : 'arquivo',
    skills: parsed.skills,
    objetivos: parsed.objetivos
  };
}

function listarHistoricoFases() {
  garantirPastaHistorico();
  const arquivos = fs.readdirSync(HISTORY_DIR)
    .filter((nome) => nome.toLowerCase().endsWith('.json') && !nome.toLowerCase().endsWith('.tmp'));

  const fases = [];
  for (const nome of arquivos) {
    try {
      const snapshot = lerSnapshotHistorico(nome);
      if (snapshot) fases.push(snapshot);
    } catch (err) {
      // Ignora arquivos malformados sem quebrar a listagem das demais fases
      console.warn(`Ignorando arquivo inválido no histórico (${nome}):`, err.message);
    }
  }

  fases.sort((a, b) => (a.timestamp - b.timestamp) || a.arquivo.localeCompare(b.arquivo));
  return fases;
}

function salvarSnapshotHistorico(dados, opcoes = {}) {
  if (!dados || !Array.isArray(dados.skills) || !Array.isArray(dados.objetivos)) {
    throw new Error('Formato inválido: envie { skills: [...], objetivos: [...] }.');
  }

  const infoData = construirDataReferencia(opcoes.dataIso, opcoes.hora);
  const nomeArquivo = gerarNomeArquivoUnicoHistorico(infoData);
  const caminhoArquivo = path.join(HISTORY_DIR, nomeArquivo);

  const payload = {
    meta: {
      arquivo: nomeArquivo,
      registradoEm: infoData.dataObj.toISOString(),
      data: infoData.dataBr,
      hora: infoData.horaBr,
      rotulo: typeof opcoes.rotulo === 'string' ? opcoes.rotulo.trim().slice(0, 120) : '',
      observacao: typeof opcoes.observacao === 'string' ? opcoes.observacao.trim().slice(0, 500) : '',
      origem: typeof opcoes.origem === 'string' ? opcoes.origem : 'manual'
    },
    skills: dados.skills,
    objetivos: dados.objetivos
  };

  const jsonFormatado = JSON.stringify(payload, null, 2) + '\n';
  const tempFile = `${caminhoArquivo}.tmp`;
  fs.writeFileSync(tempFile, jsonFormatado, 'utf8');
  fs.renameSync(tempFile, caminhoArquivo);

  return lerSnapshotHistorico(nomeArquivo);
}

function registrarSnapshotAutomaticoDoDia(dados) {
  try {
    garantirPastaHistorico();
    const infoHoje = construirDataReferencia();
    const arquivos = fs.readdirSync(HISTORY_DIR);
    const jaExisteHoje = arquivos.some((nome) => nome.startsWith(`${infoHoje.prefixoData}-`) && nome.endsWith('.json'));
    if (!jaExisteHoje) {
      salvarSnapshotHistorico(dados, {
        rotulo: 'Registro automático do dia',
        origem: 'automatico-diario'
      });
    }
  } catch (err) {
    console.warn('Aviso: não foi possível criar snapshot automático diário:', err.message);
  }
}

function salvarDbJson(dados, { registrarSnapshotDiario = true } = {}) {
  if (!dados || !Array.isArray(dados.skills) || !Array.isArray(dados.objetivos)) {
    throw new Error('Formato inválido: envie { skills: [...], objetivos: [...] }.');
  }
  const normalizado = {
    skills: dados.skills,
    objetivos: dados.objetivos
  };
  const jsonFormatado = JSON.stringify(normalizado, null, 2) + '\n';
  fs.mkdirSync(DB_DIR, { recursive: true });
  const tempFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tempFile, jsonFormatado, 'utf8');
  fs.renameSync(tempFile, DB_FILE);
  if (registrarSnapshotDiario) {
    registrarSnapshotAutomaticoDoDia(normalizado);
  }
  return normalizado;
}

function enviarJson(res, statusCode, payload) {
  const corpo = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(corpo);
}

function lerCorpoJson(req) {
  return new Promise((resolve, reject) => {
    let dados = '';
    let tamanho = 0;
    const LIMITE_BYTES = 1024 * 1024; // 1 MB

    req.on('data', (chunk) => {
      tamanho += chunk.length;
      if (tamanho > LIMITE_BYTES) {
        reject(new Error('Payload excede o limite de 1 MB.'));
        req.destroy();
        return;
      }
      dados += chunk.toString('utf8');
    });

    req.on('end', () => {
      try {
        resolve(dados ? JSON.parse(dados) : {});
      } catch (err) {
        reject(new Error('JSON malformado no corpo da requisição.'));
      }
    });

    req.on('error', reject);
  });
}

function servirArquivoEstatico(reqPath, res) {
  const caminhoRelativo = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
  const caminhoSeguro = path.resolve(ROOT_DIR, caminhoRelativo);

  if (caminhoSeguro !== ROOT_DIR && !caminhoSeguro.startsWith(ROOT_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Acesso negado.');
    return;
  }

  fs.stat(caminhoSeguro, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Arquivo não encontrado.');
      return;
    }

    const ext = path.extname(caminhoSeguro).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(caminhoSeguro).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  // API principal: leitura e gravação completa do db.json
  if (pathname === '/api/db') {
    if (req.method === 'GET') {
      try {
        const dados = lerDbJson();
        enviarJson(res, 200, dados);
      } catch (err) {
        enviarJson(res, 500, { erro: err.message });
      }
      return;
    }

    if (req.method === 'PUT') {
      try {
        const body = await lerCorpoJson(req);
        const salvo = salvarDbJson(body);
        enviarJson(res, 200, { ok: true, dados: salvo });
      } catch (err) {
        enviarJson(res, 400, { erro: err.message });
      }
      return;
    }

    enviarJson(res, 405, { erro: 'Método não permitido.' });
    return;
  }

  // API de histórico de fases de desempenho (db-json/historico/db-DD-MM-AAAA-HH-MM-SS.json)
  if (pathname === '/api/historico') {
    if (req.method === 'GET') {
      try {
        const fases = listarHistoricoFases();
        enviarJson(res, 200, {
          pasta: 'db-json/historico',
          total: fases.length,
          fases
        });
      } catch (err) {
        enviarJson(res, 500, { erro: err.message });
      }
      return;
    }

    if (req.method === 'POST') {
      try {
        const body = await lerCorpoJson(req);
        const dadosBase = (Array.isArray(body.skills) && Array.isArray(body.objetivos))
          ? { skills: body.skills, objetivos: body.objetivos }
          : lerDbJson();

        const faseCriada = salvarSnapshotHistorico(dadosBase, {
          rotulo: body.rotulo,
          observacao: body.observacao,
          dataIso: body.dataIso,
          hora: body.hora,
          origem: body.origem || 'manual'
        });
        enviarJson(res, 201, { ok: true, fase: faseCriada });
      } catch (err) {
        enviarJson(res, 400, { erro: err.message });
      }
      return;
    }

    enviarJson(res, 405, { erro: 'Método não permitido.' });
    return;
  }

  const matchHistoricoArquivo = pathname.match(/^\/api\/historico\/([^/]+)$/);
  if (matchHistoricoArquivo) {
    let nomeArquivo = '';
    try {
      nomeArquivo = decodeURIComponent(matchHistoricoArquivo[1]);
    } catch (err) {
      return enviarJson(res, 400, { erro: 'Nome de arquivo inválido.' });
    }

    const validado = validarNomeArquivoHistorico(nomeArquivo);
    if (!validado) {
      return enviarJson(res, 400, { erro: 'Nome de arquivo de histórico inválido.' });
    }

    if (req.method === 'GET') {
      try {
        const fase = lerSnapshotHistorico(validado.nome);
        if (!fase) return enviarJson(res, 404, { erro: 'Fase não encontrada.' });
        return enviarJson(res, 200, fase);
      } catch (err) {
        return enviarJson(res, 400, { erro: err.message });
      }
    }

    if (req.method === 'DELETE') {
      try {
        if (!fs.existsSync(validado.caminho)) {
          return enviarJson(res, 404, { erro: 'Fase não encontrada.' });
        }
        fs.unlinkSync(validado.caminho);
        return enviarJson(res, 200, { ok: true, arquivo: validado.nome });
      } catch (err) {
        return enviarJson(res, 500, { erro: err.message });
      }
    }

    enviarJson(res, 405, { erro: 'Método não permitido.' });
    return;
  }

  // Endpoints REST individuais opcionais (/api/skills e /api/objetivos)
  const matchEntidade = pathname.match(/^\/api\/(skills|objetivos)(?:\/(\d+))?$/);
  if (matchEntidade) {
    const colecao = matchEntidade[1];
    const idParam = matchEntidade[2] ? Number(matchEntidade[2]) : null;

    try {
      const dados = lerDbJson();

      if (req.method === 'GET') {
        if (idParam !== null) {
          const item = dados[colecao].find(x => Number(x.id) === idParam);
          if (!item) return enviarJson(res, 404, { erro: 'Item não encontrado.' });
          return enviarJson(res, 200, item);
        }
        return enviarJson(res, 200, dados[colecao]);
      }

      if (req.method === 'POST' && idParam === null) {
        const novo = await lerCorpoJson(req);
        const itemCriado = { ...novo, id: Number(novo.id) || Date.now() };
        dados[colecao].push(itemCriado);
        salvarDbJson(dados);
        return enviarJson(res, 201, itemCriado);
      }

      if (req.method === 'PUT' && idParam !== null) {
        const atualizado = await lerCorpoJson(req);
        const idx = dados[colecao].findIndex(x => Number(x.id) === idParam);
        if (idx === -1) return enviarJson(res, 404, { erro: 'Item não encontrado.' });
        dados[colecao][idx] = { ...atualizado, id: idParam };
        salvarDbJson(dados);
        return enviarJson(res, 200, dados[colecao][idx]);
      }

      if (req.method === 'DELETE' && idParam !== null) {
        const antes = dados[colecao].length;
        dados[colecao] = dados[colecao].filter(x => Number(x.id) !== idParam);
        if (dados[colecao].length === antes) {
          return enviarJson(res, 404, { erro: 'Item não encontrado.' });
        }
        salvarDbJson(dados);
        return enviarJson(res, 200, { ok: true, id: idParam });
      }

      return enviarJson(res, 405, { erro: 'Método não permitido.' });
    } catch (err) {
      return enviarJson(res, 400, { erro: err.message });
    }
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    servirArquivoEstatico(pathname, res);
    return;
  }

  res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Método não permitido.');
});

function iniciarServidor(portaAtual, tentativasRestantes = 20) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && tentativasRestantes > 0) {
      const proximaPorta = portaAtual + 1;
      console.log(`Porta ${portaAtual} em uso. Tentando porta ${proximaPorta}...`);
      iniciarServidor(proximaPorta, tentativasRestantes - 1);
      return;
    }
    console.error('Erro ao iniciar servidor:', err.message);
    process.exit(1);
  });

  server.listen(portaAtual, '127.0.0.1', () => {
    garantirPastaHistorico();
    console.log(`Servidor PDI iniciado em http://localhost:${portaAtual}`);
    console.log(`Arquivo de dados sincronizado: ${DB_FILE}`);
    console.log(`Pasta de histórico de fases: ${HISTORY_DIR}`);
    console.log('Pressione Ctrl+C para encerrar.');
  });
}

iniciarServidor(PORT);

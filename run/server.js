const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = path.resolve(__dirname, '..');
const DB_DIR = path.join(ROOT_DIR, 'db-json');
const DB_FILE = path.join(DB_DIR, 'db.json');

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

function salvarDbJson(dados) {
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
    console.log(`Servidor PDI iniciado em http://localhost:${portaAtual}`);
    console.log(`Arquivo de dados sincronizado: ${DB_FILE}`);
    console.log('Pressione Ctrl+C para encerrar.');
  });
}

iniciarServidor(PORT);

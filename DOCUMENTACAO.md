# Documentação Técnica e Guia de Implementação — Projeto PDI (Plano de Desenvolvimento Individual)

> **Versão documentada:** V2 (base de referência para implementação, manutenção e evolução para a próxima versão)  
> **Arquitetura:** Aplicação Web Local-First (HTML5, CSS3, JavaScript Vanilla) + Servidor HTTP/REST opcional em Node.js puro (zero dependências externas de backend)

---

## Sumário

1. [Visão Geral do Projeto](#1-visão-geral-do-projeto)
2. [Ferramentas, Stack e Dependências Necessárias](#2-ferramentas-stack-e-dependências-necessárias)
3. [Arquitetura e Estrutura de Arquivos](#3-arquitetura-e-estrutura-de-arquivos)
4. [Modelagem de Dados e Contratos JSON](#4-modelagem-de-dados-e-contratos-json)
5. [Servidor Local e API REST (`run/server.js`)](#5-servidor-local-e-api-rest-runserverjs)
6. [Estratégias de Persistência e Sincronização](#6-estratégias-de-persistência-e-sincronização)
7. [Especificação Funcional por Módulo](#7-especificação-funcional-por-módulo)
8. [Acessibilidade Web (WCAG) e Leitura por Voz](#8-acessibilidade-web-wcag-e-leitura-por-voz)
9. [Design System e Arquitetura CSS](#9-design-system-e-arquitetura-css)
10. [Guia de Execução e Roteiro de Implementação do Zero](#10-guia-de-execução-e-roteiro-de-implementação-do-zero)
11. [Checklist de Validação e Testes](#11-checklist-de-validação-e-testes)
12. [Roadmap e Ferramentas para a Próxima Versão (v3)](#12-roadmap-e-ferramentas-para-a-próxima-versão-v3)

---

## 1. Visão Geral do Projeto

O **Projeto PDI (Plano de Desenvolvimento Individual)** é uma aplicação web voltada para o mapeamento, acompanhamento, apresentação e análise histórica de evolução de **Competências (Skills)** e **Objetivos e Metas**.

### Módulos Principais

| Módulo | Rota / Arquivo | Finalidade |
| :--- | :--- | :--- |
| **Painel Principal** | `index.html` + `assets/app.js` | CRUD completo de skills e objetivos, gráficos interativos (Radar/Barras), controle de leitura por voz, importação/exportação e vinculação de `db.json`. |
| **Apresentação de Slides + PDF** | `pages/presentation.html` + `assets/presentation.js` | Apresentação widescreen 16:9 interativa em Reveal.js (5 seções com paginação vertical), narração por voz e exportação direta para PDF. |
| **Evolução de Desempenho** | `pages/performance-evolution.html` + `assets/performance-evolution.js` | Gestão de snapshots datados (`db-DD-MM-AAAA-HH-MM-SS.json`), comparação entre fases, motor de decisão automática (*Melhorar / Aumentar / Manter*), linha do tempo e customização de seções. |
| **Núcleo Compartilhado** | `assets/pdi-shared.js` + `assets/db.js` | Dados iniciais, persistência local, cálculo de métricas, formatação pt-BR, descrições acessíveis e fábrica de configurações Chart.js. |
| **Servidor Local REST** | `run/server.js` | Servidor estático + API REST em Node.js puro para sincronização automática de `db-json/db.json` e `db-json/historico/`. |

### Princípios Arquiteturais

- **Local-First / Zero Build Step:** funciona abrindo `index.html` diretamente no navegador (`file://`), sem compilação ou instalação obrigatória de pacotes.
- **Persistência Progressiva (3 níveis):** `localStorage` → File System Access API (Chrome/Edge) → Servidor Node.js local (`/api/db` e `/api/historico`).
- **Acessibilidade em Primeiro Plano:** navegação completa por teclado, foco de alto contraste, foco aprisionado (*focus trap*) em modais/diálogos, anúncios `aria-live`, descrições textuais de gráficos e leitura por voz integrada.
- **Segurança Local:** sanitização de HTML (`escaparHtml`), proteção contra *path traversal* no servidor, gravação atômica de arquivos (`.tmp` + rename) e limite de payload de 1 MB.

---

## 2. Ferramentas, Stack e Dependências Necessárias

### 2.1 Pré-requisitos de Ambiente

| Ferramenta | Versão Recomendada | Obrigatória? | Finalidade |
| :--- | :--- | :--- | :--- |
| **Navegador Moderno** (Chrome ou Edge) | Atual (Chromium >= 100) | Sim | Execução da interface, Web Speech API e **File System Access API** (`showOpenFilePicker` / `showDirectoryPicker`). Firefox/Safari funcionam via servidor ou `localStorage`. |
| **Node.js** | LTS >= 18.x (ou >= 20.x) | Opcional (Recomendado) | Executar `node run/server.js` (usa apenas módulos nativos: `http`, `fs`, `path`, `URL`) e opcionalmente `npx json-server`. |
| **Editor / IDE** (ex.: VS Code) | Atual | Recomendado | Edição de HTML/CSS/JS, depuração e uso de extensões de lint e acessibilidade. |
| **Git** | >= 2.30 | Recomendado | Controle de versão do código e dos snapshots/documentação. |

### 2.2 Bibliotecas Front-end (Carregadas via CDN)

> **Atenção:** Na v2, as bibliotecas abaixo são carregadas via jsDelivr CDN (necessita internet para gráficos, Reveal.js e exportação PDF). Para operação **100% offline**, baixe os arquivos minificados para uma pasta `assets/vendor/` e substitua as URLs.

| Biblioteca | Versão | CDN Utilizada | Onde é Usada | Função |
| :--- | :--- | :--- | :--- | :--- |
| **Chart.js** | Latest (v4.x) | `https://cdn.jsdelivr.net/npm/chart.js` | `index.html`, `presentation.html`, `performance-evolution.html` | Gráficos Radar, Barras Horizontais (com plugins customizados), Linha do Tempo (eixo duplo) e Barras Comparativas. |
| **Reveal.js** | `5.1.0` | `https://cdn.jsdelivr.net/npm/reveal.js@5.1.0/dist/reveal.css` e `reveal.js` | `pages/presentation.html` | Motor de slides 16:9 (`1280x720`), navegação horizontal/vertical, modo visão geral (`O`) e touch. |
| **html2canvas** | `1.4.1` | `https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js` | `pages/presentation.html` | Rasterização de cada slide em palco offscreen (`1280x720`, `scale: 1.5`) para geração do PDF. |
| **jsPDF** | `2.5.1` | `https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js` | `pages/presentation.html` | Montagem e download do arquivo `apresentacao-pdi-AAAA-MM-DD.pdf` em formato landscape widescreen. |

### 2.3 APIs Nativas do Navegador (Web APIs)

| Web API | Uso no Projeto | Fallback quando indisponível |
| :--- | :--- | :--- |
| **Web Storage (`localStorage`)** | Persistência de dados do PDI, histórico local, velocidade de voz, tipo de gráfico e seções visíveis. | Fallback em memória com `DADOS_INICIAIS` (`assets/db.js`). |
| **File System Access API** | `showOpenFilePicker()` (vincular `db.json`) e `showDirectoryPicker()` (vincular pasta `db-json/historico/`). | Alerta orientando usar Exportar/Importar ou `node run/server.js`. |
| **Web Speech API** | `window.speechSynthesis` + `SpeechSynthesisUtterance` em `pt-BR`/`pt`. | Desabilita botões de leitura e exibe mensagem de indisponibilidade. |
| **Fullscreen API** | `requestFullscreen()` / `exitFullscreen()` na apresentação (`F`). | Aviso acessível em `aria-live`. |
| **Clipboard API** | `navigator.clipboard.writeText()` nos modais de visualização JSON. | Alerta instruindo cópia manual. |
| **Blob / FileReader / ObjectURL** | Download de `db.json`, download de snapshots e upload múltiplo de fases `.json`. | Nativo em todos os navegadores modernos. |
| **Intl.DateTimeFormat** | Formatação de datas por extenso em `pt-BR` para leitura acessível. | Fallback para string ISO original. |
| **`window.name` + `URLSearchParams`** | Transporte de dados atualizados entre páginas mesmo no protocolo `file://`. | Fallback via `/api/db` ou `localStorage`. |

### 2.4 Ferramentas Auxiliares Recomendadas para Desenvolvimento e QA

- **Alternativa de mock REST:** `npx json-server --watch db-json/db.json` (mencionada no `LEIA-ME.txt`).
- **Leitores de tela para validação WCAG:** NVDA (Windows), VoiceOver (macOS/iOS), TalkBack (Android).
- **Auditoria e Qualidade:** Chrome DevTools (Lighthouse, Accessibility Tree), extensão *axe DevTools*, ESLint, Prettier.
- **Para automação de testes na próxima versão:** Vitest/Jest (unitários do motor de comparação e métricas) e Playwright (testes E2E + acessibilidade com `@axe-core/playwright`).

---

## 3. Arquitetura e Estrutura de Arquivos

### 3.1 Diagrama de Arquitetura

```mermaid
flowchart TB
    subgraph Browser["Navegador (Front-end Vanilla JS)"]
        INDEX["index.html + assets/app.js\n(Painel Principal)"]
        PRES["pages/presentation.html + assets/presentation.js\n(Slides Reveal.js + PDF)"]
        EVO["pages/performance-evolution.html + assets/performance-evolution.js\n(Evolução & Histórico)"]
        SHARED["assets/pdi-shared.js + assets/db.js\n(Métricas, Gráficos, Schemas, Helpers)"]
        CSS["assets/style.css\n(Design System Único)"]

        INDEX --> SHARED
        PRES --> SHARED
        EVO --> SHARED
        INDEX -. "window.name + query" .-> PRES
        INDEX -. "window.name" .-> EVO
    end

    subgraph ExternalCDN["Bibliotecas CDN"]
        CHART["Chart.js"]
        REVEAL["Reveal.js 5.1.0"]
        PDF["html2canvas 1.4.1 + jsPDF 2.5.1"]
    end

    subgraph Persistence["Camadas de Persistência"]
        LS[("localStorage\n(pdi_local_v1, pdi_historico_fases_v1)")]
        FSA["File System Access API\n(Chrome/Edge - sem servidor)"]
        SRV["run/server.js\n(Node.js HTTP + REST API :3000)"]
    end

    subgraph Disk["Sistema de Arquivos Local"]
        DBFILE[("db-json/db.json")]
        HISTDIR[("db-json/historico/\ndb-DD-MM-AAAA-HH-MM-SS.json")]
    end

    Browser --> ExternalCDN
    Browser --> LS
    INDEX & EVO --> FSA
    INDEX & PRES & EVO --> SRV
    FSA --> DBFILE
    FSA --> HISTDIR
    SRV --> DBFILE
    SRV --> HISTDIR
```

### 3.2 Árvore de Diretórios e Responsabilidades

```text
projeto-pdi-v2/
├── index.html                           # Painel principal (CRUD, gráficos, barra de voz, modais)
├── LEIA-ME.txt                          # Manual resumido de uso para usuário final
├── DOCUMENTACAO.md                      # Documentação técnica completa de implementação
├── pages/
│   ├── presentation.html                # Página dedicada de slides (Reveal.js + PDF)
│   └── performance-evolution.html       # Página de evolução de desempenho e fases
├── assets/
│   ├── db.js                            # Seed padrão (const DADOS_INICIAIS)
│   ├── pdi-shared.js                    # Núcleo compartilhado (storage, datas, métricas, Chart.js)
│   ├── app.js                           # Controlador do painel principal
│   ├── presentation.js                  # Controlador dos slides, voz e exportação PDF
│   ├── performance-evolution.js         # Motor de comparação, decisão, timeline e gestão de fases
│   └── style.css                        # Folha de estilos unificada (Dashboard + Slides + Evolução)
├── db-json/
│   ├── db.json                          # Base de dados atual do PDI
│   └── historico/
│       └── db-DD-MM-AAAA-HH-MM-SS.json  # Snapshots datados das fases
└── run/
    └── server.js                        # Servidor local Node.js (arquivos estáticos + API REST)
```

### 3.3 Ordem Obrigatória de Carregamento de Scripts

Como o projeto utiliza scripts globais clássicos (sem ES Modules / bundler), a ordem das tags `<script>` no final do `<body>` **deve** ser respeitada:

1. `assets/db.js` — define `DADOS_INICIAIS` globalmente.
2. `assets/pdi-shared.js` — consome `DADOS_INICIAIS` e expõe constantes (`STORAGE_KEY`, `HISTORY_STORAGE_KEY`, `VOICE_RATE_KEY`, `CHART_TYPE_KEY`, `MIN_SKILLS_RADAR`, `MIN_OBJETIVOS_RADAR`) e funções compartilhadas.
3. Script da página (`assets/app.js`, `assets/presentation.js` ou `assets/performance-evolution.js`).

> As bibliotecas CDN (`Chart.js`, `Reveal.js`, `html2canvas`, `jsPDF`) são carregadas no `<head>` antes da execução dos scripts de aplicação.

---

## 4. Modelagem de Dados e Contratos JSON

### 4.1 Base Principal (`db-json/db.json`)

```json
{
  "skills": [
    {
      "id": 1,
      "nome": "JavaScript / TypeScript",
      "nivelAtual": 4,
      "nivelMeta": 5
    }
  ],
  "objetivos": [
    {
      "id": 1,
      "titulo": "Concluir dashboard de PDI",
      "progresso": 75,
      "prazo": "2026-12-30"
    }
  ]
}
```

#### Regras de Validação de Entidades

| Entidade | Campo | Tipo | Restrições / Regras |
| :--- | :--- | :--- | :--- |
| **Raiz** | `skills` | `Array<Skill>` | Obrigatório ser array (`Array.isArray`). |
| **Raiz** | `objetivos` | `Array<Objetivo>` | Obrigatório ser array (`Array.isArray`). |
| **Skill** | `id` | `number` | Único; novos registros gerados via `Date.now()`. |
| **Skill** | `nome` | `string` | Obrigatório, `trim()` aplicado. |
| **Skill** | `nivelAtual` | `number` | Inteiro de `1` a `5` (limitado via `limitarNumero`; 1 = Iniciante, 5 = Especialista). |
| **Skill** | `nivelMeta` | `number` | Inteiro de `1` a `5`. |
| **Objetivo** | `id` | `number` | Único; novos registros gerados via `Date.now()`. |
| **Objetivo** | `titulo` | `string` | Obrigatório; múltiplos espaços normalizados com `.replace(/\s+/g, ' ').trim()`. |
| **Objetivo** | `progresso` | `number` | Inteiro de `0` a `100` (slider com `step="5"`, input numérico aceita qualquer inteiro `0–100`). |
| **Objetivo** | `prazo` | `string` | Formato ISO `YYYY-MM-DD` (input `type="date"`). |

### 4.2 Snapshot de Histórico (`db-json/historico/db-DD-MM-AAAA-HH-MM-SS.json`)

```json
{
  "meta": {
    "arquivo": "db-06-12-2026-23-22-00.json",
    "registradoEm": "2026-12-06T23:22:00.000Z",
    "data": "06/12/2026",
    "hora": "23:22:00",
    "rotulo": "Fase inicial (Baseline)",
    "observacao": "Snapshot inicial gerado a partir do db.json atual.",
    "origem": "inicial"
  },
  "skills": [ ... ],
  "objetivos": [ ... ]
}
```

#### Regras de Nomenclatura e Metadados de Snapshot

- **Padrão de nome de arquivo:** `db-DD-MM-AAAA-HH-MM-SS.json`.
- **Resolução de colisão:** caso já exista um arquivo com o mesmo segundo, acrescenta sufixo incremental `-2.json`, `-3.json`, etc.
- **Regex de extração de data do nome:** `/^db-(\d{2})-(\d{2})-(\d{4})(?:[-_](\d{2})[hH:-](\d{2})(?:[mM:-](\d{2}))?)?/` (fallback para `meta.registradoEm` e depois `mtime`/`lastModified`).
- **Limites de texto em `meta`:** `rotulo` até `120` caracteres; `observacao` até `500` caracteres.
- **Valores de `meta.origem`:** `"inicial"`, `"manual"`, `"automatico-diario"`, `"importado"`, `"arquivo"`, `"local"`.
- **Ordenação canônica:** crescente por `timestamp` e desempate alfabético por `arquivo`.

### 4.3 Chaves do `localStorage`

| Chave | Formato | Conteúdo |
| :--- | :--- | :--- |
| `pdi_local_v1` | JSON `{ skills, objetivos }` | Estado atual do PDI no navegador. |
| `pdi_historico_fases_v1` | JSON `Array<FaseNormalizada>` | Lista de snapshots salvos/importados em modo local ou pasta vinculada. |
| `pdi_voz_velocidade_v1` | String numérica (`"0.8"`, `"1"`, `"1.25"`, `"1.5"`, `"1.75"`) | Velocidade preferida da síntese de voz (compartilhada entre todas as páginas). |
| `pdi_grafico_tipo_v1` | `"radar"` \| `"barras"` | Tipo de gráfico preferido pelo usuário no painel e nos slides. |
| `pdi_evo_secoes_visiveis_v1` | JSON `{ comparador, kpis, decisao, timeline, comparativo, detalhamento, arquivos }` | Preferências booleanas das 7 seções da página de Evolução. |

### 4.4 Comunicação entre Páginas (`window.name` e Query Params)

Para garantir sincronização de dados mesmo quando o usuário abre `index.html` via protocolo `file://` (onde navegadores podem isolar `localStorage` por arquivo):

- **Para Apresentação (`pages/presentation.html`):**
  - `window.name`: `{ __pdiPresentationPayload: true, dados, tipoGrafico, velocidadeVoz }`
  - Query string suportada:
    - `?slide=0..4` — abre diretamente no slide especificado (0 = Resumo, 1 = Radar Skills, 2 = Skills, 3 = Radar Objetivos, 4 = Objetivos).
    - `?fullscreen=1` (ou `true`) — solicita entrada automática em tela cheia.
    - `?download=pdf` — dispara automaticamente a exportação em PDF após `350ms`.
- **Para Evolução (`pages/performance-evolution.html`):**
  - `window.name`: `{ __pdiEvolutionPayload: true, dados }`

---

## 5. Servidor Local e API REST (`run/server.js`)

O servidor é escrito em **Node.js puro** sem dependências externas.

### 5.1 Características Operacionais e de Segurança

- **Host / Porta:** escuta exclusivamente em `127.0.0.1` (somente máquina local), porta padrão `3000` (sobrescrevível via `PORT`). Se a porta estiver em uso (`EADDRINUSE`), incrementa automaticamente até **20 tentativas** (`3001`, `3002`, ...).
- **Escrita Atômica:** tanto `db.json` quanto os arquivos em `db-json/historico/` são gravados primeiro em `<arquivo>.tmp` e renomeados com `fs.renameSync()`, prevenindo corrupção em quedas abruptas.
- **Snapshot Automático Diário:** sempre que `salvarDbJson()` grava alterações, verifica se já existe algum arquivo começando com `db-DD-MM-AAAA-` em `db-json/historico/`. Se não existir para o dia corrente, cria automaticamente um snapshot com rótulo `"Registro automático do dia"` e `origem: "automatico-diario"`.
- **Limite de Payload:** corpo JSON limitado a **1 MB** (`1024 * 1024` bytes); acima disso a conexão é encerrada e retorna erro `400`.
- **Proteção contra Path Traversal:**
  - Arquivos estáticos: valida se `path.resolve(ROOT_DIR, caminhoRelativo)` permanece dentro de `ROOT_DIR`.
  - Arquivos de histórico: valida `path.basename(nome) === nome`, regex `/^[a-zA-Z0-9._-]+\.json$/i` e prefixo `HISTORY_DIR + path.sep`.
- **Headers:** `Cache-Control: no-store` em respostas JSON da API; `Cache-Control: no-cache` em arquivos estáticos.
- **MIME Types suportados:** `.html`, `.css`, `.js`, `.json`, `.txt`, `.svg`, `.png`, `.ico`.

### 5.2 Tabela de Endpoints da API

| Método | Endpoint | Descrição | Corpo (Request) | Resposta de Sucesso |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/db` | Lê `db-json/db.json` (cria vazio `{ skills: [], objetivos: [] }` se não existir). | — | `200 OK` `{ skills, objetivos }` |
| `PUT` | `/api/db` | Sobrescreve `db-json/db.json` e dispara snapshot automático diário. | `{ skills: [...], objetivos: [...] }` | `200 OK` `{ ok: true, dados }` |
| `GET` | `/api/historico` | Lista todos os snapshots válidos em `db-json/historico/` ordenados por data. | — | `200 OK` `{ pasta, total, fases: [...] }` |
| `POST` | `/api/historico` | Cria novo snapshot datado em `db-json/historico/`. Se `skills`/`objetivos` não vierem no body, lê o `db.json` atual. | `{ skills?, objetivos?, rotulo?, observacao?, dataIso?, hora?, origem? }` | `201 Created` `{ ok: true, fase }` |
| `GET` | `/api/historico/:arquivo` | Retorna um snapshot específico pelo nome do arquivo. | — | `200 OK` `{ arquivo, dataIso, dataBr, horaBr, timestamp, rotulo, observacao, origem, skills, objetivos }` |
| `DELETE` | `/api/historico/:arquivo` | Remove permanentemente um arquivo de snapshot do disco. | — | `200 OK` `{ ok: true, arquivo }` |
| `GET` | `/api/skills` | Lista todas as skills. | — | `200 OK` `Array<Skill>` |
| `GET` | `/api/skills/:id` | Busca uma skill por ID numérico. | — | `200 OK` `Skill` (ou `404`) |
| `POST` | `/api/skills` | Cria nova skill (gera `id: Date.now()` se omitido) e salva `db.json`. | `{ nome, nivelAtual, nivelMeta, id? }` | `201 Created` `Skill` |
| `PUT` | `/api/skills/:id` | Atualiza skill existente por ID. | `{ nome, nivelAtual, nivelMeta }` | `200 OK` `Skill` (ou `404`) |
| `DELETE` | `/api/skills/:id` | Remove skill por ID. | — | `200 OK` `{ ok: true, id }` |
| `GET/POST/PUT/DELETE` | `/api/objetivos` e `/api/objetivos/:id` | CRUD REST individual para objetivos (mesmo contrato de `/api/skills`). | `{ titulo, progresso, prazo, id? }` | `200` / `201` / `404` |

**Códigos de Erro Padrão:** `400` (JSON malformado, payload > 1 MB, estrutura inválida ou nome inválido), `403` (acesso negado em arquivo estático), `404` (arquivo/item/fase não encontrado), `405` (método HTTP não permitido), `500` (erro interno de I/O).

---

## 6. Estratégias de Persistência e Sincronização

### 6.1 Modos de Operação

| Modo | Condição de Ativação | Onde Grava `db.json` | Onde Grava Histórico (`db-*.json`) | Indicador Visual (Badge) |
| :--- | :--- | :--- | :--- | :--- |
| **`servidor`** | Aberto via `http://` ou `https://` e `GET /api/db` responde `200 OK` | `PUT /api/db` → `db-json/db.json` (automático + snapshot diário) | `POST/DELETE /api/historico` → `db-json/historico/` | `db.json: Sincronizado (servidor)` (verde) |
| **`arquivo` / `pasta`** | Usuário clica em *Vincular db.json* ou *Vincular pasta histórico* (Chrome/Edge) | `FileSystemFileHandle.createWritable()` direto no arquivo escolhido | `FileSystemDirectoryHandle.getFileHandle(..., { create: true })` | `db.json: Vinculado (...)` / `Pasta vinculada (...)` (verde) |
| **`local`** | Abertura direta (`file://`) sem vinculação | `localStorage` (`pdi_local_v1`) + Exportar/Importar manual | `localStorage` (`pdi_historico_fases_v1`) + download automático do `.json` | `Armazenamento local` / `Histórico local` (neutro) |

### 6.2 Fluxo de Persistência e Prevenção de Concorrência

```mermaid
sequenceDiagram
    participant U as Usuário
    participant App as assets/app.js
    participant LS as localStorage
    participant Q as filaPersistencia (Promise Chain)
    participant Dest as Servidor (/api/db) ou FileHandle

    U->>App: Adiciona / Edita / Exclui Skill ou Objetivo
    App->>LS: Grava JSON normalizado sincronamente
    App->>App: renderizarTudo() (UI + Gráfico + A11y)
    App->>Q: enfileirarGravacaoDbJson(copiaImutavel)
    Q->>Dest: Escreve sequencialmente (sem race condition)
    Dest-->>App: Sucesso / Erro → atualiza badge de status
```

- A fila baseada em encadeamento de Promises (`filaPersistencia = filaPersistencia.catch(() => {}).then(...)`) garante que edições rápidas em sequência nunca sobrescrevam o disco fora de ordem.

---

## 7. Especificação Funcional por Módulo

### 7.1 Núcleo Compartilhado (`assets/pdi-shared.js`)

#### Métricas Calculadas (`calcularMetricasPDI(dados)`)
- **Skills:** `totalSkills`, `mediaAtual` (0–5), `mediaMeta` (0–5), `skillsNaMeta` (`nivelAtual >= nivelMeta`), `gapMedio` (média de `max(0, nivelMeta - nivelAtual)`), `pontoForte` (maior `nivelAtual`, desempate pelo menor gap), `maiorGap` (maior diferença positiva `nivelMeta - nivelAtual`).
- **Objetivos:** `totalObjetivos`, `progressoMedio` (arredondado 0–100%), `objetivosConcluidos` (`progresso >= 100`), `proximoObjetivo` (menor data `prazo` entre objetivos em aberto; fallback para qualquer objetivo com prazo), `objetivoMaisAvancado` (maior `progresso`).

#### Adaptação Inteligente Radar ↔ Barras
- Constantes: `MIN_SKILLS_RADAR = 3` e `MIN_OBJETIVOS_RADAR = 3`.
- Regra: quando a coleção tem menos de 3 itens, um gráfico radar se degenera em ponto ou reta; por isso o sistema **força automaticamente o modo barras horizontais** (`indexAxis: 'y'`), desabilita o botão `Radar` com tooltip explicativo e exibe aviso contextual (`#aviso-modo-grafico`).
- **Plugins customizados do Chart.js:**
  - `trilhoBarrasProgresso` (`beforeDatasetsDraw`): desenha o trilho de fundo arredondado (`roundRect` com fallback `rect`) em 100% da largura da área do gráfico.
  - `rotulosValoresBarra` (`afterDatasetsDraw`): desenha os rótulos numéricos (`4/5` ou `75%`) à direita de cada barra.
- **Quebra e truncamento de rótulos:** `truncarRotuloGrafico()` (corta respeitando limite de palavras) e `quebrarRotuloGrafico()` (retorna array de linhas para evitar sobreposição no radar/barras).

### 7.2 Painel Principal (`index.html` + `assets/app.js`)

1. **Card de Gráficos Interativos:**
   - Abas acessíveis (`role="tablist"`): **Competências** e **Objetivos e Metas** com navegação via setas (`ArrowLeft/Right/Up/Down`), `Home` e `End`.
   - Seletor de visualização: **Radar** ou **Barras** (salvo em `pdi_grafico_tipo_v1`).
   - Barra de resumo superior: *Média Atual / Meta* (com trilho duplo de progresso) na aba Competências e *Progresso Médio* na aba Objetivos.
   - Altura dinâmica no modo barras: `Math.max(180, itens.length * (ehObjetivos ? 58 : 68) + 76)` px.
   - Bloco `<details>` *Ver descrição textual do gráfico* + botão *Ouvir gráfico*.
2. **Listas e CRUD de Skills e Objetivos:**
   - Cada item exibe título, badge de status (`Meta atingida` / `Falta 1 pt` / `Faltam X pts` para skills; `Iniciando` < 30% / `Em andamento` 30–99% / `Concluído` 100% para objetivos), barra de progresso acessível (`role="progressbar"`) e 3 botões com ícone + tooltip CSS (*Ouvir*, *Editar*, *Excluir*).
   - Modais de cadastro/edição com sliders (`range`) sincronizados bidirecionalmente com inputs numéricos e **prévia visual em tempo real**.
   - Modal de confirmação reutilizável (`role="alertdialog"`) para exclusões e restauração do padrão.
3. **Menu Superior:**
   - **Apresentar** (botão dividido + dropdown para pular para slide específico, iniciar em tela cheia ou baixar PDF).
   - **Evolução** (navega para `pages/performance-evolution.html`).
   - **Leitura por voz** (abre/fecha barra fixa inferior).
   - **Vincular db.json** (oculto automaticamente quando conectado ao servidor Node.js).
   - **Dados** (dropdown com *Visualizar JSON*, *Salvar fase (histórico)*, *Exportar db.json*, *Importar db.json* e *Restaurar Padrão*).

### 7.3 Modo Apresentação e Exportação PDF (`pages/presentation.html` + `assets/presentation.js`)

#### Estrutura dos 5 Slides (Formato 16:9 — `1280x720`)

| Índice | Chave (`data-slide-key`) | Conteúdo | Paginação Vertical |
| :---: | :--- | :--- | :--- |
| `0` | `resumo` | 4 KPIs (Competências, Média Atual/Meta, Objetivos, Progresso Médio) + 2 painéis de destaques. | Slide único |
| `1` | `radar` | Gráfico de Competências (tema escuro) + 3 cards de insights (Ponto Forte, Foco Prioritário, Média/Gap). | Slide único |
| `2` | `skills` | Grade visual de cards de skills com barra dupla (meta verde + atual azul) e badges. | **6 skills por slide** (subslides verticais `↑`/`↓` quando > 6) |
| `3` | `radar-objetivos` | Gráfico de Objetivos (tema escuro) + 3 cards de insights (Maior Avanço, Próximo Prazo, Progresso Médio). | Slide único |
| `4` | `objetivos` | Grade visual de cards de objetivos com percentual, prazo e barra de progresso. | **4 objetivos por slide** (subslides verticais `↑`/`↓` quando > 4) |

#### Configuração do Reveal.js
- `embedded: true`, `controls: true`, `progress: true`, `slideNumber: 'c/t'`, `center: false`, `transition: 'slide'`, `width: 1280`, `height: 720`, `margin: 0.03`, `overview: true`, `touch: true`.
- Teclas `27` (Esc) e `70` (F) são interceptadas manualmente para integrar com leitura por voz, visão geral, tela cheia do overlay completo e retorno ao painel.

#### Pipeline de Exportação em PDF (`baixarApresentacaoPdf`)
1. Cria elemento offscreen `.pdf-export-stage` (`1280x720`, fundo `#0f172a`).
2. Constrói todos os `<section data-slide-key>` (incluindo todas as páginas verticais de skills e objetivos).
3. Instancia `jsPDF` (`orientation: 'landscape'`, `unit: 'px'`, `format: [1280, 720]`, `hotfixes: ['px_scaling']`, `compress: true`).
4. Para cada slide:
   - Injeta no palco + adiciona rodapé `.pdf-slide-footer` (`Meu PDI — Plano de Desenvolvimento Individual` + `Slide X / N`).
   - Se for slide de gráfico, instancia Chart.js escuro com `animar: false`, `responsivo: false` e `devicePixelRatio: 2`.
   - Aguarda 2 ciclos de `requestAnimationFrame` para pintura completa.
   - Captura via `html2canvas(..., { width: 1280, height: 720, scale: 1.5, backgroundColor: '#0f172a', useCORS: true })`.
   - Destrói instância temporária do gráfico e adiciona imagem PNG ao PDF.
5. Salva como `apresentacao-pdi-AAAA-MM-DD.pdf` e remove o palco temporário no bloco `finally`.

### 7.4 Evolução de Desempenho (`pages/performance-evolution.html` + `assets/performance-evolution.js`)

#### Seleção Padrão de Fases
- Cria uma fase virtual representando o estado atual (`ID_FASE_ATUAL = '__ATUAL__'`).
- Com ≥ 2 fases salvas: compara a última fase salva vs. Estado Atual (se houver diferença); caso sejam idênticas, compara penúltima vs. última.
- Com 1 fase salva: compara essa fase vs. Estado Atual.
- Presets rápidos: **Última fase vs. Atual**, **Primeira fase vs. Atual** e botão **Inverter Fases**.

#### Algoritmo de Pareamento (`parearColecao`)
Ao comparar `faseBase` e `faseComp`, cada item (skill ou objetivo) é pareado seguindo prioridade:
1. Mesmo `id` numérico ainda não pareado;
2. Fallback: mesmo `nome` (skills) ou `titulo` (objetivos) normalizado via `normalizarChaveTexto()` (remove acentos com `NFD`, converte para minúsculas e colapsa espaços).
3. Itens só presentes na Base recebem tendência `removida`; itens só presentes na Comparada recebem tendência `nova`.

#### Motor de Classificação e Quadro de Decisão (Regras de Negócio)

**Para Competências (Skills):**

| Condição (avaliada em ordem de prioridade) | Ação Recomendada | Tendência |
| :--- | :--- | :--- |
| Presente na Base e ausente na Comparada | `removida` | `removida` |
| Presente na Base e `deltaAtual < 0` (queda de nível) | **Tem que melhorar** (`melhorar`) | `regrediu` |
| `gapComp === 0` (`nivelAtual >= nivelMeta`) | **Manter** (`manter`) | `evoluiu` / `estavel` / `nova` |
| `gapComp >= 2` e (sem Base ou `deltaAtual <= 0`) | **Tem que melhorar** (`melhorar`) | `estavel` / `nova` |
| Presente na Base e `deltaAtual > 0` (com gap restante) | **Aumentar / Evoluir** (`aumentar`) | `evoluiu` |
| Demais casos (ex.: `gapComp === 1` sem queda) | **Aumentar / Evoluir** (`aumentar`) | `estavel` / `nova` |

**Para Objetivos e Metas:**

| Condição (avaliada em ordem de prioridade) | Ação Recomendada | Tendência |
| :--- | :--- | :--- |
| Presente na Base e ausente na Comparada | `removida` | `removida` |
| `progressoComp >= 100` | **Manter** (`manter`) | `evoluiu` / `estavel` / `nova` |
| Presente na Base e `deltaProgresso < 0` (recuo) | **Tem que melhorar** (`melhorar`) | `regrediu` |
| `prazoComp < hojeIso` e `progressoComp < 100` (prazo vencido) | **Tem que melhorar** (`melhorar`) | `evoluiu` / `estavel` / `nova` |
| `progressoComp < 50` e (sem Base ou `deltaProgresso <= 0`) | **Tem que melhorar** (`melhorar`) | `estavel` / `nova` |
| Presente na Base e `deltaProgresso > 0` (ainda < 100%) | **Aumentar / Evoluir** (`aumentar`) | `evoluiu` |
| Demais casos (ex.: `50%–99%` estável no prazo) | **Aumentar / Evoluir** (`aumentar`) | `estavel` / `nova` |

#### Gráficos da Página de Evolução
1. **Linha do Tempo por Data (`#chart-timeline`):**
   - **Visão Geral:** gráfico de linhas com **eixo Y duplo** — esquerda `ySkills` (`0–5`: Média Skills + Meta Média tracejada) e direita `yObjetivos` (`0–100%`: Progresso Objetivos).
   - **Por Skill:** evolução de nível atual e meta de uma skill selecionada (`spanGaps: true`).
   - **Por Objetivo:** curva de progresso `0–100%` de um objetivo selecionado.
2. **Gráfico Comparativo (`#chart-comparativo`):**
   - Barras agrupadas comparando `Fase Base`, `Fase Comparada` e (na aba Skills) `Meta`.

#### Personalização de Seções Visíveis (`Exibir seções`)
- 7 seções controláveis por checkbox individual e botão **Somente**: `comparador`, `kpis`, `decisao`, `timeline`, `comparativo`, `detalhamento`, `arquivos`.
- Atalhos rápidos: **Todas** e **Só linha do tempo**.
- **Layout adaptativo:** se apenas um dos dois gráficos (`timeline` ou `comparativo`) estiver ativo, recebe `.is-solo-chart` para ocupar 100% da largura. Se todas as seções forem desmarcadas, exibe o painel `#evo-empty-sections` com ações de recuperação rápida.

---

## 8. Acessibilidade Web (WCAG) e Leitura por Voz

### 8.1 Requisitos de Acessibilidade Implementados

- **Skip Link:** `.skip-link` (*Pular para o conteúdo principal*) visível ao receber foco de teclado.
- **Indicador de Foco:** `outline: 3px solid #f59e0b; outline-offset: 2px;` aplicado via `:focus-visible` em todos os controles interativos.
- **Região Viva (`aria-live`):** `#status-acessibilidade` (`role="status" aria-live="polite" aria-atomic="true"`) limpa e reescreve mensagens com `setTimeout(50ms)` para garantir anúncio consistente em leitores de tela.
- **Modais e Diálogos Acessíveis:**
  - `role="dialog"` / `role="alertdialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`.
  - Fundo tornado inerte (`aria-hidden="true"` e `inert` na barra de voz).
  - **Focus Trap:** `aplicarFocusTrap()` intercepta `Tab` e `Shift+Tab` mantendo o foco dentro do diálogo aberto.
  - **Restauração de Foco:** salva `document.activeElement` antes de abrir e restaura ao fechar (com fallback seguro caso o elemento tenha sido excluído).
- **Ordem de Prioridade da Tecla `Escape`:**
  - No Painel: Fecha dropdown Dados → Fecha dropdown Apresentar → Fecha Modal Confirmação → Fecha Modal Skill → Fecha Modal Objetivo → Fecha Modal JSON → Para leitura por voz.
  - Na Apresentação: Para leitura por voz → Sai da visão geral (`overview`) → Sai da tela cheia (nativo) → Volta ao painel.
  - Na Evolução: Fecha dropdown Seções → Fecha Modal Salvar Fase → Fecha Modal JSON → Fecha Modal Exclusão → Para leitura por voz.
- **Acessibilidade de Gráficos:** `<canvas role="img" tabindex="0" aria-label="..." aria-describedby="descricao-radar">` + texto completo em `#descricao-radar` (`.sr-only`) e `<details>` expansível.

### 8.2 Leitura por Voz (Web Speech API)

- **Seleção de Voz:** prioriza vozes com `lang === 'pt-br'`, depois `lang.startsWith('pt')`, escutando `voiceschanged`.
- **Controles:** Ouvir PDI completo, Ouvir gráfico, Ouvir seção, Ouvir item individual, Ouvir resumo JSON, Ouvir slide, Ouvir resumo de evolução; Pausar/Retomar; Parar; Velocidade (`0.8x`, `1x`, `1.25x`, `1.5x`, `1.75x`).
- **Modo "Ler ao focar/clicar":** escuta `focusin` e `click` no documento, extrai o texto acessível do elemento (com tratamento especial para inputs, selects, `<canvas>` e `li[data-descricao-voz]`), aplica debounce de `400ms` para texto repetido e destaca visualmente com `.lendo-agora`.

---

## 9. Design System e Arquitetura CSS

Todo o estilo está centralizado em `assets/style.css` (~2.705 linhas), utilizando tipografia nativa (`system-ui, -apple-system, sans-serif`) e sem pré-processadores.

### 9.1 Paleta de Cores Principal

| Papel | Cor Hex | Uso |
| :--- | :--- | :--- |
| Fundo da página (Dashboard/Evolução) | `#f4f6f9` | `html, body` |
| Superfície escura (Topbar / Slides / Dropdowns) | `#0f172a` / `#1e293b` | Cabeçalho, apresentação, menus |
| Texto principal / secundário | `#1e293b` / `#475569` | Títulos, corpo, legendas |
| Primária — Skills / Nível Atual | `#2563eb` / `#38bdf8` (dark) | Gráficos, barras de skill, links ativos |
| Sucesso — Meta / Objetivos / Manter | `#10b981` / `#34d399` (dark) | Progresso de objetivos, metas atingidas, sync conectado |
| Destaque — Apresentar | `linear-gradient(135deg, #7c3aed, #4f46e5)` | Botão Apresentar |
| Alerta / Foco de Teclado / Aumentar | `#f59e0b` | Outline `:focus-visible`, badges de aviso |
| Perigo / Regrediu / Melhorar | `#ef4444` / `#dc2626` | Botões de exclusão, alertas críticos, erro de sync |

### 9.2 Breakpoints Responsivos

| Breakpoint | Escopo |
| :--- | :--- |
| `@media (max-width: 1180px)` | Ajustes de layout do painel principal e cards de gráficos. |
| `@media (max-width: 1080px)` | Adaptação de grid da página de Evolução (KPIs e gráficos). |
| `@media (max-width: 860px)` | Empilhamento de colunas do Quadro de Decisão e seletor de fases. |
| `@media (max-width: 768px)` | Layout mobile: topbar compacta, modais e listas de itens empilhados. |

### 9.3 Padrões de Componentes Reutilizáveis

- **Barra de Progresso Dupla (`.item-progress-track`):** sobrepõe `.item-progress-meta` (largura = `meta/5 * 100%`) e `.item-progress-fill.is-skill` (largura = `atual/5 * 100%`) para leitura visual imediata do gap.
- **Tooltips Instantâneos via CSS:** atributo `data-tooltip="..."` em `.btn-icon` estilizado com pseudo-elementos `::after` / `::before` no hover e `:focus-visible`.
- **Escopo Isolado do Reveal.js:** classes prefixadas com `.presentation-*` e `.slide-*`, evitando vazamento de estilos entre `reveal.css` e o dashboard.

---

## 10. Guia de Execução e Roteiro de Implementação do Zero

### 10.1 Como Executar o Projeto

#### Opção 1 — Com Servidor Local Node.js (Recomendado — Experiência Completa)
```powershell
# Dentro da pasta raiz do projeto:
node run/server.js

# Opcional: definir porta customizada (PowerShell)
$env:PORT=4000; node run/server.js
```
Acesse no navegador: `http://localhost:3000`  
> Grava automaticamente em `db-json/db.json` e cria snapshots automáticos diários em `db-json/historico/`.

#### Opção 2 — 100% Local sem Servidor (Chrome / Edge)
1. Dê duplo clique em `index.html`.
2. Clique em **Vincular db.json** na barra superior e selecione `db-json/db.json`.
3. Na página **Evolução**, clique em **Vincular pasta histórico** e selecione `db-json/historico/`.

#### Opção 3 — 100% Local via `localStorage` (Qualquer Navegador)
1. Abra `index.html` diretamente no navegador.
2. Use **Dados → Exportar db.json / Importar db.json** para backup e transferência.

#### Opção 4 — Usando `json-server`
```powershell
npx json-server --watch db-json/db.json
```

### 10.2 Roteiro Passo a Passo para Implementar o Projeto do Zero

Caso esteja implementando o projeto PDI em um novo repositório ou reconstruindo a arquitetura:

1. **Etapa 1 — Estrutura Base e Dados:**
   - Criar pastas `assets/`, `pages/`, `db-json/historico/` e `run/`.
   - Definir o contrato JSON em `db-json/db.json` e o seed `assets/db.js` (`DADOS_INICIAIS`).
2. **Etapa 2 — Servidor Local (`run/server.js`):**
   - Implementar servidor de arquivos estáticos seguro + endpoints `/api/db`, `/api/historico`, `/api/historico/:arquivo`, `/api/skills`, `/api/objetivos`, gravação atômica `.tmp` e snapshot diário automático.
3. **Etapa 3 — Módulo Compartilhado (`assets/pdi-shared.js`):**
   - Implementar storage helpers, sanitização (`escaparHtml`), formatação pt-BR, utilitários de data de snapshot, `calcularMetricasPDI`, regras `MIN_*_RADAR = 3`, descrições acessíveis e fábrica de configurações Chart.js com plugins de trilho e rótulos.
4. **Etapa 4 — Painel Principal (`index.html` + `assets/app.js` + `assets/style.css`):**
   - Construir layout semântico, topbar, gráficos com abas/toggle, listas de skills e objetivos, modais de CRUD com preview em tempo real, modal de confirmação, visualizador JSON, persistência em 3 camadas e barra de leitura por voz com focus trap.
5. **Etapa 5 — Apresentação e PDF (`pages/presentation.html` + `assets/presentation.js`):**
   - Integrar Reveal.js (`1280x720`), construtores dos 5 slides com paginação vertical (6 skills / 4 objetivos), gráficos em tema escuro, leitura de slide, atalhos de teclado (`F`, `O`, `Esc`) e pipeline offscreen `html2canvas + jsPDF`.
6. **Etapa 6 — Evolução de Desempenho (`pages/performance-evolution.html` + `assets/performance-evolution.js`):**
   - Implementar carregamento de fases (API / DirectoryPicker / `localStorage`), algoritmo de pareamento e classificação (*Melhorar / Aumentar / Manter*), KPIs comparativos, gráficos de linha do tempo e comparativo, filtros combinados, gerenciamento de arquivos e dropdown *Exibir seções*.

---

## 11. Checklist de Validação e Testes

Antes de liberar qualquer nova implementação ou versão, validar:

- [ ] **CRUD e Validações:** criar, editar e excluir skills (limites `1–5`) e objetivos (`0–100%` + data válida); verificar escape de caracteres especiais (`<script>`, aspas) contra XSS.
- [ ] **Gráficos Adaptativos:** testar com `0`, `1`, `2` e `3+` skills/objetivos confirmando transição automática Barras ↔ Radar e atualização da descrição textual.
- [ ] **Persistência nos 3 Modos:**
  - `node run/server.js`: confirmar gravação em `db-json/db.json`, criação do snapshot automático diário e operações `POST`/`DELETE` em `/api/historico`.
  - Chrome/Edge `file://`: vincular `db.json` e pasta `db-json/historico/` e validar leitura/escrita direta.
  - Fallback `localStorage`: exportar, editar, restaurar padrão e reimportar `db.json`.
- [ ] **Apresentação e PDF:** abrir via botão e via dropdown (slide específico, tela cheia, download direto PDF); testar com > 6 skills e > 4 objetivos para validar paginação vertical e todas as páginas no PDF.
- [ ] **Evolução de Desempenho:** salvar 2+ fases com alterações positivas, negativas e estagnadas; validar classificação no Quadro de Decisão, filtros, busca sem acento, linha do tempo (3 abas) e dropdown *Exibir seções* (incluindo desmarcar todas e marcar só 1 gráfico).
- [ ] **Acessibilidade:** navegar toda a aplicação usando apenas `Tab`, `Shift+Tab`, `Enter`, `Espaço`, setas e `Esc`; testar foco visível, focus trap nos modais/barra de voz e leitura por voz em `pt-BR`.
- [ ] **Responsividade:** inspecionar viewports desktop (`1440px`), tablet (`900px`) e mobile (`375px`).

---

## 12. Roadmap e Ferramentas para a Próxima Versão (v3)

Com base na análise do código atual (v2), abaixo estão as melhorias técnicas prioritárias e as ferramentas recomendadas conforme o perfil da próxima implementação:

### 12.1 Melhorias Técnicas Recomendadas (Independente de Stack)

1. **Dependências Offline (Vendor Local):** incluir cópias locais de `Chart.js`, `Reveal.js`, `html2canvas` e `jsPDF` (ou empacotar com Vite) para que gráficos, slides e PDF funcionem sem internet.
2. **Modularização (ES Modules / TypeScript):** migrar scripts globais para módulos ES (`import`/`export`) e tipagem forte (`Skill`, `Objetivo`, `FaseSnapshot`, `ResultadoComparacao`) para reduzir acoplamento e erros silenciosos.
3. **Testes Automatizados:**
   - **Unitários (Vitest):** cobrir `calcularMetricasPDI`, `parearColecao`, `classificarSkill`, `classificarObjetivo` e parsers de data de snapshot.
   - **E2E + Acessibilidade (Playwright + `@axe-core/playwright`):** validar fluxos CRUD, exportação PDF, comparação de fases e conformidade WCAG automaticamente.
4. **Evoluções Funcionais Sugeridas:**
   - Categorias/tags para skills (ex.: *Hard Skill*, *Soft Skill*, *Liderança*) e ações/planos de estudo vinculados a cada skill.
   - Edição de rótulo e observação de fases já salvas no histórico (`PATCH /api/historico/:arquivo`).
   - Exportação de relatório em **Markdown** e **CSV** além de JSON e PDF.
   - Suporte a **Tema Escuro (Dark Mode)** opcional também no painel principal e na página de Evolução (usando CSS Custom Properties).
   - Suporte a **múltiplos perfis/PDIs** (ex.: gestor acompanhando vários liderados).

### 12.2 Ferramentas Recomendadas por Cenário de Implementação (v3)

| Cenário da Próxima Versão | Stack / Ferramentas Recomendadas | Quando Escolher |
| :--- | :--- | :--- |
| **A. Evolução Leve Local-First (PWA)** | **Vite** + **TypeScript** + **Chart.js** + **Reveal.js** + **jsPDF/html2canvas** + **IndexedDB (Dexie.js)** + **Vite PWA Plugin** + **Vitest** | Quando quiser manter uso pessoal/portátil, 100% offline, instalável como app desktop/mobile e sem precisar de servidor externo. |
| **B. Aplicação Full-Stack para Times / RH** | **Front-end:** React ou Vue + TypeScript + Tailwind CSS + Chart.js/Recharts<br>**Back-end:** Node.js (Fastify/Express ou Next.js) + Prisma/Drizzle<br>**Banco:** SQLite (local/equipe pequena) ou PostgreSQL (produção)<br>**Auth:** Auth0 / Lucia / JWT + RBAC (Liderado vs. Gestor) | Quando precisar de login, histórico centralizado em banco de dados, múltiplos colaboradores, aprovações 1:1 e dashboards gerenciais. |
| **C. Automação de PDF de Alta Fidelidade** | **Playwright / Puppeteer** (server-side `page.pdf()`) no lugar de `html2canvas` | Quando precisar de PDF com texto selecionável/pesquisável e renderização vetorial nítida em vez de imagens rasterizadas. |

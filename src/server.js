import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomInt } from 'node:crypto';
import { Corpus, CorpusError } from './corpus.js';
import { paginate, pageCount, assertWidth, DEFAULT_LINES_PER_PAGE } from './pagination.js';
import { drawCards } from './sampler.js';
import { makeRng } from './rng.js';
import { runReplay } from './replay.js';
import { generateSampleCorpus } from './sampleData.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MAX_BODY_BYTES = 64 * 1024 * 1024;

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

export function createState() {
  return {
    corpus: null,
    width: 80,
    linesPerPage: DEFAULT_LINES_PER_PAGE,
    lastReplay: null,
    drawCounter: 0,
  };
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function languageSummary(state) {
  return state.corpus.languageCodes().map((code) => {
    const manuscripts = state.corpus.manuscripts(code);
    let totalPages = 0;
    for (const m of manuscripts) {
      totalPages += pageCount(m.text, state.width, state.linesPerPage);
    }
    return {
      code,
      manuscripts: manuscripts.length,
      singleLine: manuscripts.filter((m) => m.kind === 'single').length,
      totalPages,
    };
  });
}

async function handleApi(req, res, url, state) {
  if (req.method === 'GET' && url.pathname === '/api/state') {
    const payload = {
      imported: state.corpus != null,
      width: state.width,
      linesPerPage: state.linesPerPage,
      languages: state.corpus ? languageSummary(state) : [],
      replayed: state.lastReplay != null,
    };
    if (state.lastReplay) {
      payload.lastReplay = {
        at: state.lastReplay.at,
        width: state.lastReplay.width,
        rounds: state.lastReplay.rounds,
        drawSize: state.lastReplay.drawSize,
        elapsedMs: state.lastReplay.elapsedMs,
      };
    }
    return sendJson(res, 200, payload);
  }

  if (req.method === 'POST' && url.pathname === '/api/import') {
    const body = JSON.parse(await readBody(req));
    const payload = body && body.sample === true ? generateSampleCorpus() : body;
    state.corpus = new Corpus(payload);
    state.lastReplay = null;
    return sendJson(res, 200, { ok: true, languages: languageSummary(state) });
  }

  if (req.method === 'POST' && url.pathname === '/api/width') {
    if (!state.corpus) return sendError(res, 409, '尚未导入语料');
    const body = JSON.parse(await readBody(req));
    assertWidth(body.width);
    state.width = body.width;
    return sendJson(res, 200, { ok: true, width: state.width, languages: languageSummary(state) });
  }

  if (req.method === 'POST' && url.pathname === '/api/draw') {
    if (!state.corpus) return sendError(res, 409, '尚未导入语料');
    const body = JSON.parse(await readBody(req));
    const manuscripts = state.corpus.manuscripts(body.lang);
    const k = body.k;
    if (!Number.isInteger(k) || k < 1 || k > manuscripts.length) {
      return sendError(res, 400, `抽取名额须为 1..${manuscripts.length} 的整数`);
    }
    state.drawCounter += 1;
    const rng = makeRng(`draw:${Date.now()}:${state.drawCounter}:${randomInt(1e9)}`);
    const cards = drawCards(rng, manuscripts, k, (m) =>
      paginate(m.text, state.width, state.linesPerPage)
    );
    return sendJson(res, 200, { width: state.width, lang: body.lang, cards });
  }

  if (req.method === 'GET' && url.pathname === '/api/page') {
    if (!state.corpus) return sendError(res, 409, '尚未导入语料');
    const lang = url.searchParams.get('lang');
    const mid = url.searchParams.get('mid');
    const page = Number(url.searchParams.get('page'));
    const m = state.corpus.get(lang, mid);
    const pages = paginate(m.text, state.width, state.linesPerPage);
    if (!Number.isInteger(page) || page < 1 || page > pages.length) {
      return sendError(res, 400, `页码须在 1..${pages.length} 之间`);
    }
    return sendJson(res, 200, {
      lang,
      mid,
      kind: m.kind,
      width: state.width,
      page,
      pages: pages.length,
      lines: pages[page - 1],
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/replay') {
    if (!state.corpus) return sendError(res, 409, '尚未导入语料');
    const body = JSON.parse(await readBody(req));
    const result = await runReplay(state.corpus, {
      rounds: body.rounds,
      drawSize: body.drawSize,
      confidence: body.confidence,
      seed: body.seed,
      workers: body.workers,
    });
    state.lastReplay = { ...result, at: new Date().toISOString(), width: state.width };
    return sendJson(res, 200, state.lastReplay);
  }

  if (req.method === 'GET' && url.pathname === '/api/replay/result') {
    if (!state.lastReplay) return sendError(res, 409, '尚未执行回放');
    const lang = url.searchParams.get('lang');
    const mid = url.searchParams.get('mid');
    const perLang = state.lastReplay.languages[lang];
    if (!perLang) return sendError(res, 404, `回放结果中没有语种：${lang}`);
    if (!(mid in perLang.counts)) return sendError(res, 404, `回放结果中没有稿号：${mid}`);
    const hits = perLang.counts[mid];
    const [lo, hi] = perLang.interval;
    const m = state.corpus.get(lang, mid);
    return sendJson(res, 200, {
      lang,
      mid,
      kind: m.kind,
      rounds: perLang.rounds,
      hits,
      frequency: hits / perLang.rounds,
      expected: perLang.expected,
      interval: perLang.interval,
      pass: hits >= lo && hits <= hi,
      calibrationSet: m.kind === 'single',
    });
  }

  return sendError(res, 404, '未知接口');
}

async function serveStatic(req, res, url) {
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';
  const filePath = path.join(PUBLIC_DIR, pathname);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    return sendError(res, 403, '禁止访问');
  }
  try {
    const content = await readFile(filePath);
    const type = CONTENT_TYPES[path.extname(filePath)] ?? 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    res.end(content);
  } catch {
    sendError(res, 404, '文件不存在');
  }
}

export function createServer(state = createState()) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url, state);
      } else {
        await serveStatic(req, res, url);
      }
    } catch (err) {
      const status = err instanceof CorpusError || err instanceof RangeError ? 400 : 500;
      if (!res.headersSent) sendError(res, status, err.message);
    }
  });
}

export async function startServer(port = Number(process.env.PORT) || 8080) {
  const server = createServer();
  await new Promise((resolve) => server.listen(port, resolve));
  const address = server.address();
  console.log(`多语抽查台已启动：http://localhost:${address.port}`);
  return server;
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  startServer();
}

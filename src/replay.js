import { Worker } from 'node:worker_threads';
import os from 'node:os';
import { binomialInterval } from './calibration.js';

export const DEFAULT_REPLAY_ROUNDS = 10000;
export const DEFAULT_DRAW_SIZE = 10;
export const DEFAULT_CONFIDENCE = 0.999;
export const DEFAULT_REPLAY_SEED = 'replay-v1';
export const REPLAY_WORKERS = 4;

function runShard(tasks) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./replayWorker.js', import.meta.url), {
      workerData: { tasks },
    });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', (code) => {
      if (code !== 0) reject(new Error(`回放 worker 异常退出，代码 ${code}`));
    });
  });
}

export async function runReplay(corpus, options = {}) {
  const rounds = options.rounds ?? DEFAULT_REPLAY_ROUNDS;
  const drawSize = options.drawSize ?? DEFAULT_DRAW_SIZE;
  const confidence = options.confidence ?? DEFAULT_CONFIDENCE;
  const seed = options.seed ?? DEFAULT_REPLAY_SEED;
  const workerCount = Math.max(
    1,
    Math.min(options.workers ?? REPLAY_WORKERS, os.cpus().length)
  );

  const tasks = corpus.languageCodes().map((code) => {
    const ids = corpus.manuscripts(code).map((m) => m.id);
    if (drawSize < 1 || drawSize > ids.length) {
      throw new RangeError(
        `语种 ${code} 共 ${ids.length} 份稿件，无法按每轮 ${drawSize} 个名额回放`
      );
    }
    return { code, ids, rounds, drawSize, seed: `${seed}:${code}` };
  });

  const shards = Array.from({ length: Math.min(workerCount, tasks.length) }, () => []);
  tasks.forEach((task, i) => shards[i % shards.length].push(task));

  const started = performance.now();
  const shardResults = await Promise.all(shards.map(runShard));
  const elapsedMs = performance.now() - started;

  const languages = {};
  for (const shardResult of shardResults) {
    Object.assign(languages, shardResult);
  }

  const perLanguage = {};
  for (const task of tasks) {
    const counts = languages[task.code];
    const n = task.ids.length;
    const p = drawSize / n;
    const [lo, hi] = binomialInterval(rounds, p, confidence);
    const singleIds = corpus.singleLineIds(task.code);
    const singleLine = {};
    let min = Infinity;
    let max = -Infinity;
    let allPass = true;
    for (const id of singleIds) {
      const hits = counts[id];
      const pass = hits >= lo && hits <= hi;
      singleLine[id] = { hits, pass };
      if (hits < min) min = hits;
      if (hits > max) max = hits;
      if (!pass) allPass = false;
    }
    perLanguage[task.code] = {
      manuscripts: n,
      rounds,
      drawSize,
      expected: rounds * p,
      interval: [lo, hi],
      confidence,
      counts,
      singleLine,
      singleLineSummary: { checked: singleIds.length, min, max, allPass },
    };
  }

  return {
    seed,
    rounds,
    drawSize,
    confidence,
    workers: shards.length,
    elapsedMs,
    languages: perLanguage,
  };
}

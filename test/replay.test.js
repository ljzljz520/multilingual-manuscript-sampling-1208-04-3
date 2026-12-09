import test from 'node:test';
import assert from 'node:assert/strict';
import { Corpus } from '../src/corpus.js';
import { generateSampleCorpus, SAMPLE_LANGUAGE_CODES } from '../src/sampleData.js';
import { runReplay } from '../src/replay.js';
import { pageCount } from '../src/pagination.js';

const corpus = new Corpus(generateSampleCorpus());

test('示例语料：九语种，每语种 160 长稿 + 40 单行稿', () => {
  assert.equal(corpus.languageCodes().length, 9);
  assert.deepEqual(corpus.languageCodes().sort(), [...SAMPLE_LANGUAGE_CODES].sort());
  for (const code of corpus.languageCodes()) {
    const list = corpus.manuscripts(code);
    assert.equal(list.length, 200);
    assert.equal(list.filter((m) => m.kind === 'single').length, 40);
  }
});

test('四核回放：每语种一万轮，4 秒内完成，40 份单行稿全部落在标定区间', async () => {
  const result = await runReplay(corpus, { workers: 4 });
  assert.equal(result.workers, 4);
  assert.ok(
    result.elapsedMs < 4000,
    `回放耗时 ${result.elapsedMs.toFixed(0)} ms，超过 4 秒上限`
  );
  assert.equal(Object.keys(result.languages).length, 9);
  for (const [code, lang] of Object.entries(result.languages)) {
    assert.equal(lang.rounds, 10000);
    const [lo, hi] = lang.interval;
    assert.ok(lo < lang.expected && lang.expected < hi);
    const summary = lang.singleLineSummary;
    assert.equal(summary.checked, 40);
    assert.ok(
      summary.allPass,
      `语种 ${code} 单行稿命中越界：[${summary.min}, ${summary.max}] 不在 [${lo}, ${hi}]`
    );
    for (const [mid, entry] of Object.entries(lang.singleLine)) {
      assert.ok(entry.hits >= lo && entry.hits <= hi, `${code}/${mid} 命中 ${entry.hits}`);
    }
  }
});

test('回放结果可按任意稿号索引', async () => {
  const result = await runReplay(corpus, { workers: 4 });
  for (const code of corpus.languageCodes()) {
    const counts = result.languages[code].counts;
    for (const m of corpus.manuscripts(code)) {
      assert.ok(Number.isInteger(counts[m.id]), `缺少稿号 ${m.id} 的计数`);
      assert.ok(counts[m.id] >= 0 && counts[m.id] <= 10000);
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    assert.equal(total, 10000 * result.drawSize);
  }
});

test('同一种子回放结果完全确定', async () => {
  const a = await runReplay(corpus, { workers: 4, seed: 'determinism' });
  const b = await runReplay(corpus, { workers: 2, seed: 'determinism' });
  for (const code of corpus.languageCodes()) {
    assert.deepEqual(a.languages[code].counts, b.languages[code].counts);
  }
});

test('换页宽后单行稿频次仍落在标定区间（页宽不变性）', async () => {
  for (const width of [40, 96]) {
    for (const code of corpus.languageCodes()) {
      for (const m of corpus.manuscripts(code)) {
        if (m.kind === 'single') {
          assert.equal(pageCount(m.text, width), 1, `${m.id} 在页宽 ${width} 下应为 1 页`);
        }
      }
    }
    const result = await runReplay(corpus, { workers: 4, seed: `width-${width}` });
    for (const [code, lang] of Object.entries(result.languages)) {
      assert.ok(
        lang.singleLineSummary.allPass,
        `页宽 ${width} 下语种 ${code} 单行稿越界`
      );
    }
  }
});

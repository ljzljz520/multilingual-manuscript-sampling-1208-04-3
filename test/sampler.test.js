import test from 'node:test';
import assert from 'node:assert/strict';
import { drawSubsetIndices, identityPerm, drawCards } from '../src/sampler.js';
import { makeRng } from '../src/rng.js';

test('drawSubsetIndices 产出 k 个互不重复且在界内的下标', () => {
  const rng = makeRng('unit');
  for (let round = 0; round < 200; round++) {
    const picked = drawSubsetIndices(rng, 50, 7);
    assert.equal(picked.length, 7);
    assert.equal(new Set(picked).size, 7);
    for (const idx of picked) {
      assert.ok(idx >= 0 && idx < 50);
    }
  }
});

test('drawSubsetIndices 结束后恢复排列数组', () => {
  const rng = makeRng('restore');
  const perm = identityPerm(30);
  const scratch = new Int32Array(5);
  for (let round = 0; round < 50; round++) {
    drawSubsetIndices(rng, 30, 5, perm, scratch);
    assert.deepEqual([...perm], [...identityPerm(30)]);
  }
});

test('drawSubsetIndices 名额非法时报错', () => {
  const rng = makeRng('bad');
  assert.throws(() => drawSubsetIndices(rng, 10, 0), RangeError);
  assert.throws(() => drawSubsetIndices(rng, 10, 11), RangeError);
});

test('每个原稿被抽中的边际概率一致（均匀性冒烟）', () => {
  const rng = makeRng('uniformity');
  const n = 8;
  const k = 3;
  const rounds = 40000;
  const counts = new Array(n).fill(0);
  const perm = identityPerm(n);
  const scratch = new Int32Array(k);
  for (let r = 0; r < rounds; r++) {
    const picked = drawSubsetIndices(rng, n, k, perm, scratch);
    for (const idx of picked) counts[idx] += 1;
  }
  const expected = (rounds * k) / n;
  for (const c of counts) {
    assert.ok(
      Math.abs(c - expected) < expected * 0.05,
      `命中 ${c} 偏离期望 ${expected} 超过 5%`
    );
  }
});

test('drawCards 以原稿为单位且页码落在页数范围内', () => {
  const rng = makeRng('cards');
  const manuscripts = [
    { id: 'a', lang: 'zh', kind: 'long', text: 'x' },
    { id: 'b', lang: 'zh', kind: 'long', text: 'x' },
    { id: 'c', lang: 'zh', kind: 'single', text: 'x' },
  ];
  const paginateFn = (m) => (m.id === 'a' ? [['1'], ['2'], ['3']] : [['1']]);
  const cards = drawCards(rng, manuscripts, 3, paginateFn);
  assert.equal(cards.length, 3);
  assert.equal(new Set(cards.map((c) => c.mid)).size, 3);
  for (const card of cards) {
    assert.ok(card.page >= 1 && card.page <= card.pages);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { binomialCdf, binomialInterval, binomialQuantile, ibeta } from '../src/calibration.js';

test('ibeta 边界与已知值', () => {
  assert.equal(ibeta(0, 2, 3), 0);
  assert.equal(ibeta(1, 2, 3), 1);
  assert.ok(Math.abs(ibeta(0.5, 1, 1) - 0.5) < 1e-12);
  assert.ok(Math.abs(ibeta(0.5, 2, 2) - 0.5) < 1e-9);
});

test('binomialCdf 已知值', () => {
  assert.ok(Math.abs(binomialCdf(0, 10, 0.5) - 1 / 1024) < 1e-9);
  assert.equal(binomialCdf(10, 10, 0.5), 1);
  assert.ok(Math.abs(binomialCdf(5, 10, 0.5) - 0.623046875) < 1e-9);
});

test('binomialCdf 单调递增', () => {
  let prev = 0;
  for (let k = 0; k <= 100; k += 5) {
    const c = binomialCdf(k, 100, 0.3);
    assert.ok(c >= prev);
    prev = c;
  }
});

test('binomialQuantile 与 CDF 互逆', () => {
  const q = binomialQuantile(0.975, 1000, 0.1);
  assert.ok(binomialCdf(q, 1000, 0.1) >= 0.975);
  assert.ok(binomialCdf(q - 1, 1000, 0.1) < 0.975);
});

test('标定区间包含均值且宽度合理', () => {
  const [lo, hi] = binomialInterval(10000, 0.05, 0.999);
  const mean = 500;
  assert.ok(lo < mean && hi > mean);
  assert.ok(hi - lo > 80 && hi - lo < 250, `区间宽度 ${hi - lo}`);
});

test('区间随置信水平加宽', () => {
  const narrow = binomialInterval(10000, 0.05, 0.95);
  const wide = binomialInterval(10000, 0.05, 0.999);
  assert.ok(wide[1] - wide[0] > narrow[1] - narrow[0]);
});

test('非法参数报错', () => {
  assert.throws(() => binomialInterval(0, 0.5), RangeError);
  assert.throws(() => binomialInterval(100, 0), RangeError);
  assert.throws(() => binomialInterval(100, 0.5, 1.5), RangeError);
});

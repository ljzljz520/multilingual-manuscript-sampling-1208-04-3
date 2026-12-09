import test from 'node:test';
import assert from 'node:assert/strict';
import { paginate, pageCount, wrapLine, toDisplayLines } from '../src/pagination.js';

test('wrapLine 按码点切分，兼容 CJK', () => {
  assert.deepEqual(wrapLine('abcdefghij', 4), ['abcd', 'efgh', 'ij']);
  assert.deepEqual(wrapLine('翻译稿件抽查台', 3), ['翻译稿', '件抽查', '台']);
  assert.deepEqual(wrapLine('', 5), ['']);
});

test('toDisplayLines 先按源行再按宽度折行', () => {
  const text = 'abcd\nef';
  assert.deepEqual(toDisplayLines(text, 2), ['ab', 'cd', 'ef']);
});

test('paginate 按每页行数分页', () => {
  const text = Array.from({ length: 25 }, (_, i) => `line${i}`).join('\n');
  const pages = paginate(text, 80, 12);
  assert.equal(pages.length, 3);
  assert.equal(pages[0].length, 12);
  assert.equal(pages[2].length, 1);
});

test('页宽变窄时长稿页数增多', () => {
  const text = Array.from({ length: 10 }, () => 'x'.repeat(100)).join('\n');
  const wide = pageCount(text, 100, 12);
  const narrow = pageCount(text, 40, 12);
  assert.equal(wide, 1);
  assert.ok(narrow > wide);
});

test('单行稿在任意合法页宽下始终为 1 页', () => {
  const text = '单行稿件的正文内容，用于标定抽样频次。';
  for (const width of [8, 24, 40, 60, 80, 120, 200]) {
    assert.equal(pageCount(text, width, 12), 1, `页宽 ${width}`);
  }
});

test('非法页宽报错', () => {
  assert.throws(() => paginate('abc', 0), RangeError);
  assert.throws(() => paginate('abc', 3.5), RangeError);
});

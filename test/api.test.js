import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, createState } from '../src/server.js';

let server;
let base;

test.before(async () => {
  server = createServer(createState());
  server.listen(0);
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());

async function api(path, options = {}) {
  const res = await fetch(`${base}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  return { status: res.status, data: await res.json() };
}

test('初始状态：未导入语料', async () => {
  const { status, data } = await api('/api/state');
  assert.equal(status, 200);
  assert.equal(data.imported, false);
});

test('未导入语料时抽取返回 409', async () => {
  const { status } = await api('/api/draw', {
    method: 'POST',
    body: JSON.stringify({ lang: 'zh', k: 5 }),
  });
  assert.equal(status, 409);
});

test('导入示例语料：九语种', async () => {
  const { status, data } = await api('/api/import', {
    method: 'POST',
    body: JSON.stringify({ sample: true }),
  });
  assert.equal(status, 200);
  assert.equal(data.languages.length, 9);
  for (const lang of data.languages) {
    assert.equal(lang.manuscripts, 200);
    assert.equal(lang.singleLine, 40);
  }
});

test('导入非法语料（八语种）返回 400', async () => {
  const languages = {};
  for (let i = 0; i < 8; i++) {
    languages[`l${i}`] = [
      ...Array.from({ length: 2 }, (_, j) => ({ id: `L${j}`, text: 'a\nb', kind: 'long' })),
      ...Array.from({ length: 40 }, (_, j) => ({ id: `S${j}`, text: 'x', kind: 'single' })),
    ];
  }
  const { status, data } = await api('/api/import', {
    method: 'POST',
    body: JSON.stringify({ languages }),
  });
  assert.equal(status, 400);
  assert.match(data.error, /9 个语种/);
});

test('导入单行稿数量不足的语料返回 400', async () => {
  const languages = {};
  for (let i = 0; i < 9; i++) {
    languages[`l${i}`] = [
      { id: 'L1', text: 'a\nb', kind: 'long' },
      ...Array.from({ length: 39 }, (_, j) => ({ id: `S${j}`, text: 'x', kind: 'single' })),
    ];
  }
  const { status, data } = await api('/api/import', {
    method: 'POST',
    body: JSON.stringify({ languages }),
  });
  assert.equal(status, 400);
  assert.match(data.error, /40 份单行稿/);
});

test('改变分页宽度后各语种总页数随之变化', async () => {
  const narrow = await api('/api/width', { method: 'POST', body: JSON.stringify({ width: 40 }) });
  assert.equal(narrow.status, 200);
  const wide = await api('/api/width', { method: 'POST', body: JSON.stringify({ width: 120 }) });
  assert.equal(wide.status, 200);
  for (let i = 0; i < 9; i++) {
    assert.ok(
      narrow.data.languages[i].totalPages > wide.data.languages[i].totalPages,
      `语种 ${narrow.data.languages[i].code} 页数应随页宽变窄而增多`
    );
  }
});

test('非法页宽返回 400', async () => {
  const { status } = await api('/api/width', { method: 'POST', body: JSON.stringify({ width: 1 }) });
  assert.equal(status, 400);
});

test('抽取：同一长稿不占多个名额，抽查卡可回到入选页', async () => {
  await api('/api/width', { method: 'POST', body: JSON.stringify({ width: 48 }) });
  const { status, data } = await api('/api/draw', {
    method: 'POST',
    body: JSON.stringify({ lang: 'zh', k: 12 }),
  });
  assert.equal(status, 200);
  assert.equal(data.cards.length, 12);
  const mids = data.cards.map((c) => c.mid);
  assert.equal(new Set(mids).size, 12, '同一原稿不得占用多个名额');
  for (const card of data.cards) {
    assert.ok(card.page >= 1 && card.page <= card.pages);
    const page = await api(`/api/page?lang=${card.lang}&mid=${card.mid}&page=${card.page}`);
    assert.equal(page.status, 200);
    assert.equal(page.data.mid, card.mid);
    assert.equal(page.data.page, card.page);
    assert.ok(Array.isArray(page.data.lines) && page.data.lines.length > 0);
    for (const line of page.data.lines) {
      assert.ok([...line].length <= 48, '每行不超过当前页宽');
    }
  }
});

test('抽取名额越界返回 400', async () => {
  const { status } = await api('/api/draw', {
    method: 'POST',
    body: JSON.stringify({ lang: 'zh', k: 201 }),
  });
  assert.equal(status, 400);
});

test('回放接口：4 秒内返回，可按稿号打开结果', async () => {
  const started = performance.now();
  const { status, data } = await api('/api/replay', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  const elapsed = performance.now() - started;
  assert.equal(status, 200);
  assert.ok(elapsed < 4000, `接口耗时 ${elapsed.toFixed(0)} ms`);
  assert.ok(data.elapsedMs < 4000);
  assert.equal(Object.keys(data.languages).length, 9);
  for (const [code, lang] of Object.entries(data.languages)) {
    assert.equal(lang.rounds, 10000);
    assert.ok(lang.singleLineSummary.allPass, `语种 ${code} 单行稿越界`);
  }
  const single = await api('/api/replay/result?lang=zh&mid=zh-0161');
  assert.equal(single.status, 200);
  assert.equal(single.data.kind, 'single');
  assert.equal(single.data.calibrationSet, true);
  assert.ok(single.data.pass);
  const long = await api('/api/replay/result?lang=ar&mid=ar-0007');
  assert.equal(long.status, 200);
  assert.equal(long.data.kind, 'long');
  const missing = await api('/api/replay/result?lang=zh&mid=zh-9999');
  assert.equal(missing.status, 404);
});

test('换页宽后回放结果保持一致且仍在区间内', async () => {
  await api('/api/width', { method: 'POST', body: JSON.stringify({ width: 40 }) });
  const a = await api('/api/replay', { method: 'POST', body: JSON.stringify({}) });
  await api('/api/width', { method: 'POST', body: JSON.stringify({ width: 96 }) });
  const b = await api('/api/replay', { method: 'POST', body: JSON.stringify({}) });
  for (const code of Object.keys(a.data.languages)) {
    assert.deepEqual(a.data.languages[code].counts, b.data.languages[code].counts);
    assert.ok(b.data.languages[code].singleLineSummary.allPass);
  }
});

test('静态页面可访问', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /多语抽查台/);
});

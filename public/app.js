const $ = (sel) => document.querySelector(sel);

const state = {
  languages: [],
  width: 80,
  cards: [],
  replay: null,
};

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `请求失败：${res.status}`);
  return data;
}

function setStatus(sel, text, isError = false) {
  const el = $(sel);
  el.textContent = text;
  el.classList.toggle('error', isError);
}

function renderLanguages() {
  const chips = $('#lang-chips');
  chips.innerHTML = '';
  for (const lang of state.languages) {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.textContent = `${lang.code} · ${lang.manuscripts} 稿`;
    chips.appendChild(chip);
  }
  const drawLang = $('#draw-lang');
  const lookupLang = $('#lookup-lang');
  drawLang.innerHTML = '';
  lookupLang.innerHTML = '';
  for (const lang of state.languages) {
    for (const sel of [drawLang, lookupLang]) {
      const opt = document.createElement('option');
      opt.value = lang.code;
      opt.textContent = lang.code;
      sel.appendChild(opt);
    }
  }
  renderWidthTable();
}

function renderWidthTable() {
  const tbody = $('#width-table tbody');
  tbody.innerHTML = '';
  for (const lang of state.languages) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${lang.code}</td><td>${lang.manuscripts}</td>` +
      `<td>${lang.singleLine}</td><td>${lang.totalPages}</td>`;
    tbody.appendChild(tr);
  }
}

function clearCards(notice) {
  state.cards = [];
  $('#cards').innerHTML = notice ? `<p class="hint">${notice}</p>` : '';
  $('#page-view').classList.add('hidden');
}

async function refreshState() {
  const data = await api('/api/state');
  state.width = data.width;
  state.languages = data.languages;
  $('#width-slider').value = data.width;
  $('#width-input').value = data.width;
  if (data.imported) {
    setStatus('#import-status', `已导入 ${data.languages.length} 个语种`);
    renderLanguages();
  }
  if (data.lastReplay) {
    setStatus(
      '#replay-status',
      `上次回放：${data.lastReplay.rounds} 轮/语种，耗时 ${data.lastReplay.elapsedMs.toFixed(0)} ms（页宽 ${data.lastReplay.width}）`
    );
  }
}

async function importPayload(payload) {
  try {
    const data = await api('/api/import', { method: 'POST', body: JSON.stringify(payload) });
    state.languages = data.languages;
    setStatus('#import-status', `已导入 ${data.languages.length} 个语种`);
    state.replay = null;
    $('#replay-table').classList.add('hidden');
    $('#lookup-result').classList.add('hidden');
    setStatus('#replay-status', '');
    clearCards();
    renderLanguages();
  } catch (err) {
    setStatus('#import-status', `导入失败：${err.message}`, true);
  }
}

async function applyWidth(width) {
  try {
    const data = await api('/api/width', { method: 'POST', body: JSON.stringify({ width }) });
    state.width = data.width;
    state.languages = data.languages;
    renderWidthTable();
    setStatus('#width-status', `页宽已设为 ${data.width}`);
    clearCards('页宽已变更，请重新抽取。');
  } catch (err) {
    setStatus('#width-status', err.message, true);
  }
}

function renderCards() {
  const wrap = $('#cards');
  wrap.innerHTML = '';
  $('#page-view').classList.add('hidden');
  for (const card of state.cards) {
    const el = document.createElement('button');
    el.className = 'card';
    el.innerHTML =
      `<span class="card-mid">${card.mid}</span>` +
      `<span class="card-page">第 ${card.page} / ${card.pages} 页</span>` +
      `<span class="card-kind ${card.kind}">${card.kind === 'single' ? '单行稿' : '长稿'}</span>`;
    el.addEventListener('click', () => openPage(card));
    wrap.appendChild(el);
  }
}

async function openPage(card) {
  try {
    const data = await api(`/api/page?lang=${card.lang}&mid=${card.mid}&page=${card.page}`);
    $('#page-meta').textContent =
      `稿号 ${data.mid} · 语种 ${data.lang} · 第 ${data.page} / ${data.pages} 页 · 页宽 ${data.width}`;
    $('#page-lines').textContent = data.lines.join('\n');
    $('#page-view').classList.remove('hidden');
    $('#page-view').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (err) {
    alert(err.message);
  }
}

async function draw() {
  try {
    const lang = $('#draw-lang').value;
    const k = Number($('#draw-k').value);
    const data = await api('/api/draw', { method: 'POST', body: JSON.stringify({ lang, k }) });
    state.cards = data.cards;
    renderCards();
  } catch (err) {
    alert(err.message);
  }
}

function renderReplay(result) {
  state.replay = result;
  setStatus(
    '#replay-status',
    `回放完成：${result.rounds} 轮/语种 × ${Object.keys(result.languages).length} 语种，` +
      `${result.workers} 核并行，耗时 ${result.elapsedMs.toFixed(0)} ms（页宽 ${result.width}）`
  );
  const tbody = $('#replay-table tbody');
  tbody.innerHTML = '';
  for (const [code, lang] of Object.entries(result.languages)) {
    const s = lang.singleLineSummary;
    const tr = document.createElement('tr');
    tr.innerHTML =
      `<td>${code}</td><td>${lang.expected.toFixed(1)}</td>` +
      `<td>[${lang.interval[0]}, ${lang.interval[1]}]</td>` +
      `<td>${s.min} – ${s.max}（${s.checked} 份）</td>` +
      `<td class="${s.allPass ? 'pass' : 'fail'}">${s.allPass ? '全部落在区间内' : '存在越界'}</td>`;
    tbody.appendChild(tr);
  }
  $('#replay-table').classList.remove('hidden');
}

async function runReplay() {
  const btn = $('#btn-replay');
  btn.disabled = true;
  setStatus('#replay-status', '回放中…');
  try {
    const result = await api('/api/replay', { method: 'POST', body: JSON.stringify({}) });
    renderReplay(result);
  } catch (err) {
    setStatus('#replay-status', `回放失败：${err.message}`, true);
  } finally {
    btn.disabled = false;
  }
}

async function lookup() {
  const lang = $('#lookup-lang').value;
  const mid = $('#lookup-mid').value.trim();
  const box = $('#lookup-result');
  if (!mid) return;
  try {
    const data = await api(`/api/replay/result?lang=${lang}&mid=${encodeURIComponent(mid)}`);
    box.classList.remove('hidden');
    box.innerHTML =
      `<strong>稿号 ${data.mid}</strong>（${data.lang} · ${data.kind === 'single' ? '单行稿 · 标定组' : '长稿'}）<br>` +
      `命中 ${data.hits} 次 / ${data.rounds} 轮，频率 ${(data.frequency * 100).toFixed(2)}%，` +
      `期望 ${data.expected.toFixed(1)} 次，标定区间 [${data.interval[0]}, ${data.interval[1]}]，` +
      `<span class="${data.pass ? 'pass' : 'fail'}">${data.pass ? '落在区间内' : '越界'}</span>`;
  } catch (err) {
    box.classList.remove('hidden');
    box.innerHTML = `<span class="fail">${err.message}</span>`;
  }
}

$('#file-input').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    await importPayload(JSON.parse(text));
  } catch (err) {
    setStatus('#import-status', `文件解析失败：${err.message}`, true);
  } finally {
    event.target.value = '';
  }
});

$('#btn-sample').addEventListener('click', () => importPayload({ sample: true }));

$('#width-slider').addEventListener('change', (e) => {
  $('#width-input').value = e.target.value;
  applyWidth(Number(e.target.value));
});
$('#width-input').addEventListener('change', (e) => {
  $('#width-slider').value = e.target.value;
  applyWidth(Number(e.target.value));
});

$('#btn-draw').addEventListener('click', draw);
$('#btn-back').addEventListener('click', renderCards);
$('#btn-replay').addEventListener('click', runReplay);
$('#btn-lookup').addEventListener('click', lookup);

refreshState().catch((err) => setStatus('#import-status', err.message, true));

export function identityPerm(n) {
  const p = new Int32Array(n);
  for (let i = 0; i < n; i++) p[i] = i;
  return p;
}

export function drawSubsetIndices(rng, n, k, perm, scratch) {
  if (!Number.isInteger(k) || k < 1 || k > n) {
    throw new RangeError(`抽取名额须为 1..${n} 的整数，收到：${k}`);
  }
  const ownPerm = perm == null;
  if (ownPerm) perm = identityPerm(n);
  const js = scratch ?? new Int32Array(k);
  const out = new Int32Array(k);
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rng() * (n - i));
    js[i] = j;
    const t = perm[i];
    perm[i] = perm[j];
    perm[j] = t;
    out[i] = perm[i];
  }
  for (let i = k - 1; i >= 0; i--) {
    const j = js[i];
    const t = perm[i];
    perm[i] = perm[j];
    perm[j] = t;
  }
  return out;
}

export function drawCards(rng, manuscripts, k, paginateFn) {
  const picked = drawSubsetIndices(rng, manuscripts.length, k);
  const cards = [];
  for (const idx of picked) {
    const m = manuscripts[idx];
    const pages = paginateFn(m);
    const page = 1 + Math.floor(rng() * pages.length);
    cards.push({ lang: m.lang, mid: m.id, kind: m.kind, page, pages: pages.length });
  }
  return cards;
}

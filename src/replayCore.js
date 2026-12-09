import { makeRng } from './rng.js';
import { drawSubsetIndices, identityPerm } from './sampler.js';

export function replayLanguage({ ids, rounds, drawSize, seed }) {
  const rng = makeRng(seed);
  const n = ids.length;
  const counts = new Array(n).fill(0);
  const perm = identityPerm(n);
  const scratch = new Int32Array(drawSize);
  for (let r = 0; r < rounds; r++) {
    const picked = drawSubsetIndices(rng, n, drawSize, perm, scratch);
    for (const idx of picked) counts[idx] += 1;
  }
  const out = {};
  for (let i = 0; i < n; i++) out[ids[i]] = counts[i];
  return out;
}

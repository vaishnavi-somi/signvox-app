// Sign comparison. A frame is 75 points [x0,y0,x1,y1,...]: 33 body, 21 left hand, 21 right hand.
// x is already multiplied by the video's aspect ratio. Missing parts are zeros.
export const LEN = 24;
const P = 33, LH = 33, RH = 54;
const has = (f, i) => f[2 * i] !== 0 || f[2 * i + 1] !== 0;

const MIRROR_POSE = [0,4,5,6,1,2,3,8,7,10,9,12,11,14,13,16,15,18,17,20,19,22,21,24,23,26,25,28,27,30,29,32,31];
export function mirror(frames) {
  return frames.map((f) => {
    const g = new Array(f.length).fill(0);
    const put = (to, from) => { if (has(f, from)) { g[2 * to] = 10 - f[2 * from]; g[2 * to + 1] = f[2 * from + 1]; } };
    for (let i = 0; i < P; i++) put(i, MIRROR_POSE[i]);
    for (let i = 0; i < 21; i++) { put(LH + i, RH + i); put(RH + i, LH + i); }
    return g;
  });
}

function median(a) { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; }

// Per-video body frame of reference (centre between shoulders, shoulder width), then per-frame hands.
export function features(frames) {
  const ok = frames.filter((f) => has(f, 11) && has(f, 12));
  if (ok.length < 4) return null;
  const cx = median(ok.map((f) => (f[22] + f[24]) / 2));
  const cy = median(ok.map((f) => (f[23] + f[25]) / 2));
  const w = median(ok.map((f) => Math.hypot(f[22] - f[24], f[23] - f[25]))) || 1e-6;
  const rows = ok.map((f) => {
    const side = (off, wr, el) => {
      const seen = has(f, off);
      const i = seen ? off : wr;
      const pos = [(f[2 * i] - cx) / w, (f[2 * i + 1] - cy) / w];
      const elbow = [(f[2 * el] - cx) / w, (f[2 * el + 1] - cy) / w];
      let shape = null;
      if (seen) {
        let s = 0;
        for (const k of [5, 9, 13, 17]) s += Math.hypot(f[2 * (off + k)] - f[2 * off], f[2 * (off + k) + 1] - f[2 * off + 1]);
        for (const [a, b] of [[5, 8], [9, 12], [13, 16], [17, 20]]) s += Math.hypot(f[2 * (off + a)] - f[2 * (off + b)], f[2 * (off + a) + 1] - f[2 * (off + b) + 1]);
        s = s / 8 || 1e-6;
        s = Math.max(s, 0.12 * w);
        shape = [];
        for (let k = 1; k < 21; k++) shape.push((f[2 * (off + k)] - f[2 * off]) / s, (f[2 * (off + k) + 1] - f[2 * off + 1]) / s);
      }
      return { pos, elbow, shape, up: pos[1] < W.up };
    };
    return { l: side(LH, 15, 13), r: side(RH, 16, 14) };
  });
  // Keep only the part where a hand is raised.
  let a = rows.findIndex((r) => r.l.up || r.r.up), b = rows.length - 1;
  while (b > a && !(rows[b].l.up || rows[b].r.up)) b--;
  if (a < 0 || b - a < 3) return null;
  const cut = rows.slice(a, b + 1);
  return Array.from({ length: LEN }, (_, i) => cut[Math.round((i * (cut.length - 1)) / (LEN - 1))]);
}

export const W = { pos: 1, elbow: 0.3, shape: 2, miss: 1, band: 7, ends: 4, up: 1.35 };
function handCost(p, q) {
  // Two resting hands are the same whatever their exact place.
  if (!p.up && !q.up) return 0;
  let d = W.pos * Math.min(1.5, Math.hypot(p.pos[0] - q.pos[0], p.pos[1] - q.pos[1]));
  d += W.elbow * Math.min(1.5, Math.hypot(p.elbow[0] - q.elbow[0], p.elbow[1] - q.elbow[1]));
  if (p.shape && q.shape) {
    let s = 0;
    for (let k = 0; k < 40; k += 2) s += Math.hypot(p.shape[k] - q.shape[k], p.shape[k + 1] - q.shape[k + 1]);
    d += W.shape * Math.min(1.5, s / 20);
  } else d += W.miss;
  return d;
}

export function distance(A, B) {
  const n = LEN, e = W.ends, w = n + 1;
  const D = new Float64Array(w * w).fill(Infinity), L = new Float64Array(w * w);
  // People start and stop at different moments, so a few frames at each end may be skipped for free.
  for (let i = 0; i <= e; i++) D[i] = D[i * w] = 0;
  for (let i = 1; i <= n; i++)
    for (let j = Math.max(1, i - W.band); j <= Math.min(n, i + W.band); j++) {
      const c = handCost(A[i - 1].l, B[j - 1].l) + handCost(A[i - 1].r, B[j - 1].r);
      const at = i * w + j, x = D[at - w - 1] + 2 * c, y = D[at - w] + c, z = D[at - 1] + c;
      if (x <= y && x <= z) { D[at] = x; L[at] = L[at - w - 1] + 2; }
      else if (y <= z) { D[at] = y; L[at] = L[at - w] + 1; }
      else { D[at] = z; L[at] = L[at - 1] + 1; }
    }
  let best = Infinity;
  for (let k = 0; k <= e; k++)
    for (const at of [n * w + n - k, (n - k) * w + n]) if (L[at]) best = Math.min(best, D[at] / L[at]);
  return best;
}

// Compact storage for the known signs in data/signs.json.
const packHand = (h) => [h.up ? 1 : 0, ...[...h.pos, ...h.elbow, ...(h.shape || [])].map((n) => Math.round(n * 100))];
const unpackHand = (a) => { const n = a.slice(1).map((v) => v / 100); return { up: !!a[0], pos: n.slice(0, 2), elbow: n.slice(2, 4), shape: n.length > 4 ? n.slice(4) : null }; };
export const pack = (F) => F.map((r) => [packHand(r.l), packHand(r.r)]);
export const unpack = (P) => P.map(([l, r]) => ({ l: unpackHand(l), r: unpackHand(r) }));

// Two videos match when they are closer to each other than either is to its most similar known signs.
// `known` is the list of unpacked signs. Lower is better; SAME is the limit.
export const SAME = 1.12;
const near = (A, M, F) => Math.min(distance(A, F), M ? distance(M, F) : Infinity);
export function compareSigns(a, b, known) {
  const A = features(a), B = features(b);
  if (!A || !B) return null;
  const AM = features(mirror(a)), BM = features(mirror(b));
  const rival = (X, XM) => {
    const all = known.map((k) => near(X, XM, k.F));
    // Below 0.2 it is the same clip, which says nothing about how crowded this sign's surroundings are.
    const d = all.filter((v) => v >= 0.2).sort((x, y) => x - y).slice(0, 10);
    const low = all.indexOf(Math.min(...all));
    return { mean: d.reduce((x, y) => x + y, 0) / d.length, best: all[low], word: known[low].w };
  };
  const ra = rival(A, AM), rb = rival(B, BM);
  const score = near(A, AM, B) / ((ra.mean + rb.mean) / 2);
  // Name the sign only when one of the videos is clearly a known one.
  const sure = [rb, ra].find((r) => r.best < 0.55);
  return { score, same: score <= SAME, word: sure ? sure.word : '' };
}

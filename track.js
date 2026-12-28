// Reads a video in the browser and returns body + hand points per frame. Nothing is sent anywhere.
import { FilesetResolver, HolisticLandmarker } from './vendor/vision_bundle.mjs';
const url = (p) => new URL(p, import.meta.url).href;
const FPS = 12, MAX_FRAMES = 144;
let tracker, clock = 0;

export function loadTracker() {
  tracker ??= (async () => {
    const files = await FilesetResolver.forVisionTasks(url('vendor/wasm'));
    const make = (delegate) => HolisticLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: url('models/holistic_landmarker.task'), delegate }, runningMode: 'VIDEO',
    });
    try { return await make(globalThis.SIGNVOX_CPU ? 'CPU' : 'GPU'); } catch { return make('CPU'); }
  })().catch((e) => { tracker = null; throw e; });
  return tracker;
}

const until = (el, ev, ms = 8000) => new Promise((res, rej) => {
  const t = setTimeout(() => done(rej, new Error('video timeout')), ms);
  const ok = () => done(res), bad = () => done(rej, new Error('video error'));
  const done = (f, v) => { clearTimeout(t); el.removeEventListener(ev, ok); el.removeEventListener('error', bad); f(v); };
  el.addEventListener(ev, ok); el.addEventListener('error', bad);
});

export async function readVideo(src, onProgress = () => {}) {
  const lm = await loadTracker();
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  const ready = until(v, 'loadeddata');
  v.src = src; await ready;
  const seek = async (t) => { const p = until(v, 'seeked'); v.currentTime = t; await p; };
  // Browser recordings do not store their length; seeking past the end reveals it.
  if (!Number.isFinite(v.duration)) await seek(1e7);
  const length = Number.isFinite(v.duration) ? v.duration : v.currentTime;
  const n = Math.max(2, Math.min(MAX_FRAMES, Math.floor(length * FPS)));
  const c = document.createElement('canvas'), k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
  c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
  const g = c.getContext('2d'), aspect = c.width / c.height, frames = [];
  clock += 5000;
  for (let i = 0; i < n; i++) {
    await seek(Math.min(length - 0.01, (i + 0.5) * (length / n)));
    g.drawImage(v, 0, 0, c.width, c.height);
    clock += 80;
    const r = lm.detectForVideo(c, clock);
    const part = (list, count) => list?.[0]?.length ? list[0].flatMap((p) => [p.x * aspect, p.y]) : new Array(count * 2).fill(0);
    const pose = part(r.poseLandmarks, 33);
    if (pose[22] || pose[24]) frames.push([...pose, ...part(r.leftHandLandmarks, 21), ...part(r.rightHandLandmarks, 21)]);
    onProgress((i + 1) / n);
  }
  v.removeAttribute('src'); v.load();
  return frames;
}

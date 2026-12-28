import { features, unpack, compareSigns, SAME } from './match.js';
import { loadTracker, readVideo } from './track.js';
const $ = (id) => document.getElementById(id);
const say = (t) => { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'en-IN'; speechSynthesis.speak(u); };

/* ---------- pages ---------- */
function show() {
  const id = ['text', 'match'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
  for (const p of ['home', 'text', 'match']) $(p).hidden = p !== id;
  if (id !== 'match') stopCamera(); else loadTracker().catch(() => {});
  if (id !== 'text') playId++;
  scrollTo(0, 0);
}

/* ---------- text to sign ---------- */
const SAME_WORD = { me: 'i', im: 'i', "i'm": 'i', my: 'i', mine: 'i', and: '', to: '', of: '', in: '', at: '', am: '', is: '', are: '', the: '', a: '', an: '', hi: 'hello', hey: 'hello', namaste: 'hello', thanks: 'thank you', okay: 'alright', ok: 'alright', fine: 'alright', glad: 'pleased', us: 'we', our: 'we', your: 'you', his: 'he', him: 'he', her: 'she', them: 'they', their: 'they', dad: 'father', daddy: 'father', mom: 'mother', mum: 'mother', mummy: 'mother', tv: 'television', home: 'house', mobile: 'cell phone', cellphone: 'cell phone', smartphone: 'cell phone', phone: 'telephone', photo: 'photograph', picture: 'photograph', cycle: 'bicycle', bike: 'bicycle', kid: 'child', children: 'child', men: 'man', women: 'woman', people: 'crowd', autumn: 'fall', rain: 'monsoon', color: 'colour', gray: 'grey', trousers: 'pant', clothes: 'clothing', college: 'university', shop: 'store', road: 'street', big: 'large', little: 'small', ill: 'sick', work: 'job', aeroplane: 'plane', airplane: 'plane', marry: 'marriage', wedding: 'marriage', neighbor: 'neighbour', ticket: 'train ticket' };
let words = null, playId = 0, clip = null;
const stage = $('stage'), ctx = stage.getContext('2d');
const getWords = async () => (words ??= new Map(Object.entries(await (await fetch('data/words.json')).json())));

export function toSigns(text, known) {
  const toks = text.toLowerCase().replace(/[’]/g, "'").replace(/t-shirt/g, 'tshirt').match(/[\p{L}\p{N}']+/gu) || [];
  const signs = [], missing = [];
  for (let i = 0; i < toks.length; i++) {
    const n = [3, 2].find((k) => i + k <= toks.length && known.has(toks.slice(i, i + k).join(' ')));
    if (n) { signs.push(toks.slice(i, i + n).join(' ')); i += n - 1; continue; }
    const t = toks[i], alt = SAME_WORD[t];
    if (alt === '') continue;
    const tries = [alt, t, t.replace(/'s$/, ''), t.replace(/(es|s|ed|d|ing)$/, ''), t.replace(/ing$/, 'e'), t.replace(/(.)\1ing$/, '$1')];
    const hit = tries.find((w) => w && known.has(w));
    hit ? signs.push(hit) : missing.push(t);
  }
  return { signs, missing };
}

const signUrl = (w) => `signs/${words.get(w)}.mp4`;
function playOne(word, mine) {
  return new Promise((done, fail) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.src = signUrl(word); 
    const draw = () => {
      if (mine !== playId) { v.pause(); return done(false); }
      if (v.readyState >= 2) {
        ctx.drawImage(v, 0, 0, stage.width, stage.height);
        ctx.font = '700 52px Bricolage, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
        ctx.lineWidth = 10; ctx.lineJoin = 'round'; ctx.strokeStyle = '#10221d'; ctx.strokeText(word.toUpperCase(), stage.width / 2, stage.height - 36);
        ctx.fillText(word.toUpperCase(), stage.width / 2, stage.height - 36);
      }
      if (v.ended) return done(true);
      requestAnimationFrame(draw);
    };
    v.onerror = () => fail(new Error('missing'));
    v.play().then(draw, fail);
  });
}

const recType = () => ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => window.MediaRecorder?.isTypeSupported(t));

async function playText(e) {
  e.preventDefault();
  const mine = ++playId, text = $('textInput').value.trim();
  $('downloadBtn').disabled = true; clip = null; $('textNote').textContent = '';
  if (!text) { $('textNote').textContent = 'Type some text first.'; $('textInput').focus(); return; }
  let rec;
  try {
    const { signs, missing } = toSigns(text, await getWords());
    if (missing.length) $('textNote').textContent = `No sign for: ${[...new Set(missing)].join(', ')}`;
    if (!signs.length) return;
    const type = recType(), parts = [];
    if (type && stage.captureStream) {
      rec = new MediaRecorder(stage.captureStream(30), { mimeType: type, videoBitsPerSecond: 4e6 });
      rec.ondataavailable = (ev) => ev.data.size && parts.push(ev.data);
      rec.start();
    }
    for (const w of signs) if (!(await playOne(w, mine))) return;
    if (rec) {
      await new Promise((r) => { rec.onstop = r; rec.stop(); });
      if (mine !== playId) return;
      clip = { blob: new Blob(parts, { type }), name: `${signs.join('-').replace(/ /g, '-').slice(0, 60)}.${type.includes('mp4') ? 'mp4' : 'webm'}` };
      $('downloadBtn').disabled = false;
    } else $('textNote').textContent = 'This browser cannot save the video. Use Chrome.';
  } catch { if (mine === playId) $('textNote').textContent = 'The sign could not be played. Check your internet and try again.'; }
  finally { if (rec?.state === 'recording') rec.stop(); }
}

function download() {
  if (!clip) return;
  const a = document.createElement('a'); a.href = URL.createObjectURL(clip.blob); a.download = clip.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function setupMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;
  const b = $('micBtn'); b.hidden = false;
  b.onclick = () => {
    const r = new SR(); r.lang = 'en-IN'; b.disabled = true; b.textContent = 'Listening';
    r.onresult = (e) => { $('textInput').value = e.results[0][0].transcript; $('textForm').requestSubmit(); };
    r.onerror = () => { $('textNote').textContent = 'Could not hear you. Try again.'; };
    r.onend = () => { b.disabled = false; b.textContent = 'Speak'; };
    r.start();
  };
}

/* ---------- match signs ---------- */
let stream = null, recorder = null, busy = false, refs = null, heard = '';
const take = { live: null, up: null };
const note = (t = '') => { $('matchNote').textContent = t; };
const refresh = () => { $('cmpBtn').disabled = busy || !take.live || !take.up; };
const clearResult = () => { $('result').hidden = true; };

function stopCamera() {
  if (recorder?.state === 'recording') { recorder.onstop = null; recorder.stop(); }
  recorder = null; stream?.getTracks().forEach((t) => t.stop()); stream = null;
  const b = $('recBtn'); b.disabled = false; b.classList.remove('stop'); b.textContent = take.live ? 'Record again' : 'Record';
  $('recDot').hidden = true; $('count').textContent = '';
}

async function record() {
  if (recorder?.state === 'recording') return recorder.stop();
  const live = $('live'), b = $('recBtn');
  note(); clearResult(); b.disabled = true;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false }); }
  catch { b.disabled = false; return note('Allow the camera in your browser, then press Record.'); }
  if ($('match').hidden) return stopCamera();
  const s = stream;
  live.loop = false; live.removeAttribute('src'); live.srcObject = s; await live.play().catch(() => {});
  for (const n of [3, 2, 1]) { $('count').textContent = n; await new Promise((r) => setTimeout(r, 800)); if (stream !== s) return; }
  $('count').textContent = '';
  const type = recType(), parts = [];
  if (!type) { stopCamera(); return note('This browser cannot record video. Use Chrome.'); }
  recorder = new MediaRecorder(s, { mimeType: type });
  recorder.ondataavailable = (e) => e.data.size && parts.push(e.data);
  recorder.onstop = () => {
    clearTimeout(limit);
    if (take.live) URL.revokeObjectURL(take.live);
    take.live = URL.createObjectURL(new Blob(parts, { type }));
    stopCamera(); live.srcObject = null; live.src = take.live; live.loop = true; live.play().catch(() => {});
    refresh();
  };
  recorder.start();
  const limit = setTimeout(() => recorder?.state === 'recording' && recorder.stop(), 10000);
  $('recDot').hidden = false; b.disabled = false; b.textContent = 'Stop'; b.classList.add('stop');
}

function useFile(file) {
  if (!file) return;
  note(); clearResult();
  const v = $('up');
  if (take.up) URL.revokeObjectURL(take.up);
  take.up = null; refresh();
  const src = URL.createObjectURL(file);
  v.onloadeddata = () => { take.up = src; $('upBtn').textContent = 'Change video'; refresh(); };
  v.onerror = () => note('This video cannot be opened. Use an MP4 file.');
  v.src = src; v.play().catch(() => {});
}

const percent = (s) => Math.round(s <= SAME ? 100 - (30 * s) / SAME : Math.max(0, 69 - 69 * (s - SAME) / 1.2));
const getRefs = async () => (refs ??= (await (await fetch('data/signs.json')).json()).map((r) => ({ w: r.w, F: unpack(r.f) })));

async function compare() {
  busy = true; refresh(); clearResult(); $('recBtn').disabled = $('upBtn').disabled = true;
  const btn = $('cmpBtn');
  try {
    btn.textContent = 'Loading';
    await Promise.all([loadTracker(), getRefs()]);
    const a = await readVideo(take.live, (p) => { btn.textContent = `Checking ${Math.round(p * 50)}%`; });
    const b = await readVideo(take.up, (p) => { btn.textContent = `Checking ${50 + Math.round(p * 50)}%`; });
    const missing = !features(a) ? 'live' : !features(b) ? 'uploaded' : '';
    if (missing) { note(`No sign found in the ${missing} video. Keep your face, shoulders and hands in view.`); return; }
    const { score, same: good, word } = compareSigns(a, b, await getRefs());
    heard = good ? word : '';
    $('result').className = good ? 'result good' : 'result';
    $('verdict').textContent = good ? 'Match' : 'Not a match';
    $('score').textContent = `${percent(score)}% same${heard ? `, ${heard.toUpperCase()}` : ''}`;
    $('sayBtn').hidden = !heard; $('result').hidden = false;
    $('result').scrollIntoView({ block: 'nearest' });
  } catch (e) { console.error(e); note('The videos could not be checked. Reload the page and try again.'); }
  finally { busy = false; btn.textContent = 'Compare'; $('recBtn').disabled = $('upBtn').disabled = false; refresh(); }
}

$('textForm').onsubmit = playText; $('downloadBtn').onclick = download; setupMic();
$('recBtn').onclick = record; $('upBtn').onclick = () => $('upFile').click();
$('upFile').onchange = (e) => { useFile(e.target.files[0]); e.target.value = ''; };
$('cmpBtn').onclick = compare; $('sayBtn').onclick = () => say(heard);
const drop = $('drop');
drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (!busy) useFile(e.dataTransfer.files[0]); };
addEventListener('hashchange', show); show();

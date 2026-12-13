/* Canteen Notes — shared library (Supabase) */
'use strict';
(function () {

/* =====================================================================
   DATA & STATE
   ===================================================================== */
const KEY = 'canteenNotes.v1';
const MAX_MB = 25, MAX_PHOTOS = 30;
const BUCKET = 'resources';   // Supabase Storage bucket

const state = {
  user: '', college: '',
  page: 'home', paper: 'internal', paperSubject: 'All', exams: ['internal','external'],
  subject: 'All', query: '', tourSeen: false,
  saved: new Set(),                      // persisted on this device only
  items: [], uid: '', loading: true, loadError: '', authError: false   // shared library (Supabase)
};

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const everything = () => state.items;
const mineOnly = () => state.items.filter(r => r.ownerId && r.ownerId === state.uid);
const all = () => everything().filter(r => !r.exam || state.exams.includes(r.exam));
const EXAM_NAME = {internal: 'Internal', external: 'External'};
const subjectOf = r => r.meta.split('·')[0].trim();
const knownSubjects = () => [...new Set(everything().map(subjectOf))].sort((a, b) => a.localeCompare(b));
const hue = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

/* =====================================================================
   BUDDY THE BOT (one drawing, used everywhere)
   ===================================================================== */
const BOT = `<svg class="bot-svg" viewBox="-8 -6 116 110" aria-hidden="true">
  <ellipse class="b-shadow" cx="50" cy="96" rx="22" ry="3.5" fill="#000" opacity=".35"/>
  <g class="b-float">
    <rect class="arm-l" x="14" y="74" width="10" height="17" rx="5" fill="#0d0d13" stroke="#3d3d50" stroke-width="2"/>
    <rect class="arm-r" x="76" y="74" width="10" height="17" rx="5" fill="#0d0d13" stroke="#3d3d50" stroke-width="2"/>
    <rect x="32" y="70" width="36" height="22" rx="11" fill="#0d0d13" stroke="#3d3d50" stroke-width="2"/>
    <circle class="tip" cx="50" cy="82" r="3" fill="#d7f36a"/>
    <g class="ant"><line x1="50" y1="21" x2="50" y2="10" stroke="#3d3d50" stroke-width="3" stroke-linecap="round"/><circle class="tip" cx="50" cy="7.5" r="4.6" fill="#d7f36a"/></g>
    <rect x="9" y="38" width="10" height="17" rx="5" fill="#16161f" stroke="#3d3d50" stroke-width="2"/>
    <rect x="81" y="38" width="10" height="17" rx="5" fill="#16161f" stroke="#3d3d50" stroke-width="2"/>
    <rect x="17" y="20" width="66" height="58" rx="24" fill="#0d0d13" stroke="#3d3d50" stroke-width="2.5"/>
    <path d="M26 31 Q30 23 42 23" stroke="#fff" opacity=".14" fill="none" stroke-width="3" stroke-linecap="round"/>
    <rect x="25" y="31" width="50" height="34" rx="15" fill="#050508"/>
    <ellipse class="eye" cx="39" cy="46" rx="5.2" ry="7" fill="#d7f36a"/>
    <ellipse class="eye" cx="61" cy="46" rx="5.2" ry="7" fill="#d7f36a"/>
    <circle cx="40.8" cy="43" r="1.8" fill="#fff" opacity=".9"/><circle cx="62.8" cy="43" r="1.8" fill="#fff" opacity=".9"/>
    <path class="mouth" d="M45 57 Q50 61.5 55 57" stroke="#d7f36a" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <circle cx="31" cy="56" r="3" fill="#ff9caa" opacity=".45"/><circle cx="69" cy="56" r="3" fill="#ff9caa" opacity=".45"/>
  </g>
</svg>`;
function hydrateBots() {
  $$('[data-bot]').forEach(el => {
    el.classList.add('bot');
    (el.dataset.bot || '').split(' ').filter(Boolean).forEach(c => el.classList.add(c));
    el.innerHTML = BOT;
  });
}

/* =====================================================================
   SHARED LIBRARY (Supabase: database table + file storage)
   ===================================================================== */
const sb = window.sb || null;

function fromRow(x) {
  return {id: x.id, title: x.title, meta: x.detail ? `${x.subject} · ${x.detail}` : x.subject,
    type: x.file_type || 'PDF', exam: x.category === 'note' ? '' : x.category,
    owner: x.uploader_name, ownerId: x.owner_id, college: x.college || '',
    fileName: x.file_name || '', filePath: x.file_path || '', pages: x.pages || 0, hasFile: !!x.file_path};
}
async function ensureUser() {
  if (!sb) return;
  try {
    let {data: {session}} = await sb.auth.getSession();
    if (!session) {
      const {data, error} = await sb.auth.signInAnonymously();
      if (error) throw error;
      session = data.session;
    }
    state.uid = session.user.id; state.authError = false;
  } catch (e) { state.authError = true; console.error('Sign-in to Supabase failed', e); }
}
async function loadResources() {
  if (!sb) {
    state.loading = false;
    state.loadError = 'The shared library isn’t connected yet. Add your Supabase keys in supabase.js.';
    return render();
  }
  const {data, error} = await sb.from('resources').select('*').order('created_at', {ascending: false}).limit(1000);
  state.loading = false;
  if (error) { state.loadError = 'Couldn’t load the shared library. Check your connection and try again.'; console.error(error); }
  else { state.loadError = ''; state.items = data.map(fromRow); }
  render();
}
let refreshT;
const refreshSoon = () => { clearTimeout(refreshT); refreshT = setTimeout(loadResources, 400); };
function subscribeLive() {
  if (!sb) return;
  sb.channel('resources-feed').on('postgres_changes', {event: '*', schema: 'public', table: 'resources'}, refreshSoon).subscribe();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshSoon(); });
}
const fileUrl = (path, downloadName) => sb.storage.from(BUCKET).getPublicUrl(path, downloadName ? {download: downloadName} : undefined).data.publicUrl;
async function uploadFile(path, blob) {
  const {error} = await sb.storage.from(BUCKET).upload(path, blob, {contentType: blob.type || 'application/octet-stream', upsert: false});
  if (error) throw error;
}
async function removeFile(path) { try { await sb.storage.from(BUCKET).remove([path]); } catch {} }

/* =====================================================================
   PHOTOS → PDF  (no libraries: writes a standard PDF 1.4 file itself)
   ===================================================================== */
async function imageToJpeg(file, max = 1800) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('decode')); i.src = url; });
    let w = img.naturalWidth, h = img.naturalHeight;
    const s = Math.min(1, max / Math.max(w, h)); w = Math.max(1, Math.round(w * s)); h = Math.max(1, Math.round(h * s));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    if (!blob) throw new Error('encode');
    return {w, h, bytes: new Uint8Array(await blob.arrayBuffer())};
  } finally { URL.revokeObjectURL(url); }
}
function buildPdf(imgs) {
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0;
  const push = b => { if (typeof b === 'string') b = enc.encode(b); parts.push(b); len += b.length; };
  const obj = (n, head, stream) => {
    offs[n] = len; push(`${n} 0 obj\n${head}\n`);
    if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); }
    push('endobj\n');
  };
  push('%PDF-1.4\n'); push(new Uint8Array([37, 226, 227, 207, 211, 10]));
  const kids = imgs.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${imgs.length} >>`);
  imgs.forEach((im, i) => {
    const pg = 3 + i * 3, ct = pg + 1, xi = pg + 2, M = 24;
    const [PW, PH] = im.w > im.h ? [842, 595] : [595, 842];
    const sc = Math.min((PW - 2 * M) / im.w, (PH - 2 * M) / im.h);
    const dw = im.w * sc, dh = im.h * sc, x = (PW - dw) / 2, y = (PH - dh) / 2;
    const content = `q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`;
    obj(pg, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${xi} 0 R >> >> /Contents ${ct} 0 R >>`);
    obj(ct, `<< /Length ${content.length} >>`, content);
    obj(xi, `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>`, im.bytes);
  });
  const count = 2 + imgs.length * 3, xref = len;
  let x = `xref\n0 ${count + 1}\n0000000000 65535 f \n`;
  for (let n = 1; n <= count; n++) x += String(offs[n]).padStart(10, '0') + ' 00000 n \n';
  push(x + `trailer\n<< /Size ${count + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, {type: 'application/pdf'});
}
const slug = s => (s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60)) || 'notes';

/* =====================================================================
   PERSISTENCE (safe if storage is blocked)
   ===================================================================== */
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!d) return null;
    state.saved = new Set(d.saved || []);
    state.tourSeen = !!d.tourSeen;
    if (Array.isArray(d.exams) && d.exams.length) state.exams = d.exams;
    return d;
  } catch { return null; }
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      user: state.user, college: state.college, exams: state.exams, tourSeen: state.tourSeen,
      saved: [...state.saved]
    }));
  } catch { /* storage unavailable — prototype still works in memory */ }
}
function clearSession() {
  try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); d.user = ''; localStorage.setItem(KEY, JSON.stringify(d)); } catch {}
}

/* =====================================================================
   SIGN IN / OUT
   ===================================================================== */
function enter(name, college, exams) {
  state.user = name; state.college = college; if (exams) state.exams = exams;
  state.paper = state.exams[0]; state.paperSubject = 'All'; document.body.classList.remove('login-on');
  $('#login').hidden = true; $('#app').hidden = false; $('#buddyFab').hidden = false;
  $('#helloName').textContent = name.split(/\s+/)[0];
  $('#whoName').textContent = name;
  $('#whoCollege').textContent = college;
  const initial = name[0].toUpperCase();
  $('#avatar').textContent = initial; $('#sideAvatar').textContent = initial;
  save(); go('home');
  if (!state.tourSeen) setTimeout(() => { if (!$('#app').hidden && !state.tourSeen) startTour(); }, 700);
}
function signOut() {
  endTour(false); clearSession();
  $('#app').hidden = true; $('#buddyFab').hidden = true; $('#buddyPanel').hidden = true;
  document.body.classList.add('login-on'); $('#login').hidden = false; $('#searchInput').value = ''; state.query = '';
  $('#studentName').focus();
}

/* =====================================================================
   RENDERING
   ===================================================================== */
function card(r) {
  const isSaved = state.saved.has(r.id);
  const tag = r.exam ? (r.exam === 'internal' ? 'Internal paper' : 'External paper') : 'Notes';
  return `<article class="resource">
    <button class="resource-main" data-view="${esc(r.id)}" aria-label="View ${esc(r.title)}">
      <div class="file-icon ${r.type === 'IMG' ? 'img' : ''}" aria-hidden="true">${r.type}</div>
      <div class="rtext"><h3>${esc(r.title)}</h3><p>${esc(r.meta)}</p><span class="tag">${tag}</span></div>
    </button>
    <button class="open ${isSaved ? 'on' : ''}" data-save="${esc(r.id)}" aria-pressed="${isSaved}">${isSaved ? '♥ Saved' : '♡ Save'}</button>
  </article>`;
}
function matches(r) {
  const q = state.query.trim().toLowerCase();
  return !q || (r.title + ' ' + r.meta).toLowerCase().includes(q);
}
function fill(id, list, empty) {
  const msg = state.loading ? 'Loading the shared library…' : state.loadError ? esc(state.loadError) : empty;
  $('#' + id).innerHTML = list.length ? list.map(card).join('') : (msg ? `<p class="empty">${msg}</p>` : '');
}
function chipRow(subjects, active, attr) {
  return subjects.map(s => `<button class="chip ${s === active ? 'active' : ''}" ${attr}="${esc(s)}">${esc(s)}</button>`).join('');
}
function renderPapers() {
  if (!state.exams.includes(state.paper)) state.paper = state.exams[0];
  const multi = state.exams.length > 1;
  $('#paperTabs').hidden = !multi;
  $('#paperTabs').innerHTML = state.exams.map(t => `<button class="tab ${t === state.paper ? 'active' : ''}" role="tab" aria-selected="${t === state.paper}" data-paper="${t}">${EXAM_NAME[t]} exams</button>`).join('');
  $('#paperTitle').textContent = `${EXAM_NAME[state.paper]} exam papers`;
  const subs = [...new Set(all().filter(r => r.exam === state.paper).map(subjectOf))].sort((a, b) => a.localeCompare(b));
  if (state.paperSubject !== 'All' && !subs.includes(state.paperSubject)) state.paperSubject = 'All';
  $('#paperChips').innerHTML = subs.length > 1 ? chipRow(['All', ...subs], state.paperSubject, 'data-psubject') : '';
}
function renderSubjects() {
  const counts = new Map();
  all().forEach(r => { const s = subjectOf(r); counts.set(s, (counts.get(s) || 0) + 1); });
  $('#subjects').innerHTML = [...counts].sort((a, b) => a[0].localeCompare(b[0])).map(([s, n]) =>
    `<button class="subj" data-page="notes" data-filter="${esc(s)}"><i style="--c:hsl(${hue(s)} 80% 70%)"></i>${esc(s)}<b>${n}</b></button>`).join('') +
    `<button class="subj add" data-action="upload">＋ Add subject</button>`;
}
function render() {
  renderPapers(); renderSubjects();
  const q = !!state.query.trim();
  const none = q ? `No results for “${esc(state.query.trim())}”. Try a different word.` : null;
  fill('homeResources', all().slice(0, 4), 'Nothing has been shared yet. Be the first to upload!');
  fill('paperResources', all().filter(r => r.exam === state.paper && matches(r) && (state.paperSubject === 'All' || subjectOf(r) === state.paperSubject)),
    none || 'No papers here yet. Be the first to share one.');
  fill('savedResources', all().filter(r => state.saved.has(r.id) && matches(r)), none || 'Nothing saved yet. Tap ♡ Save on any resource to keep it here.');
  fill('myResources', mineOnly().filter(matches), none || 'You haven’t uploaded anything yet.');

  if (state.subject !== 'All' && state.subject !== 'Notes' && !knownSubjects().includes(state.subject)) state.subject = 'All';
  $('#chips').innerHTML = chipRow(['All', 'Notes', ...new Set(all().map(subjectOf))], state.subject, 'data-subject');
  const lib = all().filter(r => matches(r) && (state.subject === 'All' || (state.subject === 'Notes' ? !r.exam : subjectOf(r) === state.subject)));
  fill('allResources', lib, none || 'No resources match this filter.');

  const n = all().filter(r => state.saved.has(r.id)).length, c = $('#savedCount');
  c.hidden = !n; c.textContent = n;
  $('#stats').innerHTML =
    stat(all().length, 'resources') + stat(new Set(all().map(subjectOf)).size, 'subjects') +
    stat(n, 'saved by you') + stat(mineOnly().length, 'shared by you');
}
const stat = (n, l) => `<div class="stat"><strong>${n}</strong><span>${l}</span></div>`;

/* =====================================================================
   NAVIGATION
   ===================================================================== */
function go(page, opts = {}) {
  state.page = page;
  if (opts.subject !== undefined) state.subject = opts.subject;
  $$('.page').forEach(s => s.hidden = s.id !== 'page-' + page);
  $$('.nav[data-page]').forEach(a => {
    const on = a.dataset.page === page;
    a.classList.toggle('active', on);
    on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  });
  render(); window.scrollTo(0, 0);
}
function toggleSave(id) {
  state.saved.has(id) ? state.saved.delete(id) : state.saved.add(id);
  save(); render();
  toast(state.saved.has(id) ? 'Saved to your collection' : 'Removed from saved');
}

/* =====================================================================
   MODALS
   ===================================================================== */
let lastFocus = null;
function openModal(html) {
  lastFocus = document.activeElement;
  $('#modalHost').innerHTML = `<div class="modal-backdrop" data-close-backdrop><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  const f = $('#modalHost input:not([type=file]):not([hidden]), #modalHost button');
  f && f.focus();
}
function closeModal() {
  clearPending();
  $('#modalHost').innerHTML = '';
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}

/* ---------- upload ---------- */
let pending = [];            // [{file, url?, pdf?}]
let asPdf = true, busy = false;
function clearPending() { pending.forEach(p => p.url && URL.revokeObjectURL(p.url)); pending = []; asPdf = true; }

function openUpload(focusFiles) {
  clearPending();
  openModal(`<h2>Share a resource</h2><p class="muted">Add a question paper, notes or study material for your campus community.</p>
  <form id="uploadForm" novalidate>
    <label for="upTitle">Resource title</label><input class="field" id="upTitle" placeholder="e.g. Biology — Semester 2 notes" required>
    <label for="upSubject">Subject</label>
    <input class="field" id="upSubject" list="subjectOptions" placeholder="Pick one or type a new subject" autocomplete="off" required>
    <datalist id="subjectOptions">${knownSubjects().map(s => `<option value="${esc(s)}">`).join('')}</datalist>
    <p class="hint" id="subjectHint"></p>
    <label for="upDetail">Semester · Year <span class="optional">(optional)</span></label><input class="field" id="upDetail" placeholder="e.g. Semester 2 · 2025">
    <label for="upType">Resource category</label>
    <select class="field" id="upType"><option value="note">Notes / study material</option>${state.exams.map(t => `<option value="${t}">${EXAM_NAME[t]} exam paper</option>`).join('')}</select>
    <label>File or photos</label>
    <div class="dropzone" id="dropzone" tabindex="0" role="button" data-action="pick-files">
      <b>📎 Choose files or drop them here</b><small>One PDF — or several photos, and I’ll turn them into one PDF</small>
    </div>
    <input id="upFile" type="file" multiple accept=".pdf,image/*" hidden>
    <div id="fileList" class="file-list"></div>
    <p class="pdf-note" id="pdfNote" hidden></p>
    <p class="form-error" id="upError" role="alert" hidden></p>
    <div class="notice">Everything you upload is shared with all Canteen Notes students.</div>
    <div class="modal-actions"><button type="button" class="secondary" data-close>Cancel</button><button class="primary" type="button" data-action="upload-submit">Add resource</button></div>
  </form>`);
  if (focusFiles) { const d = $('#dropzone'); d.classList.add('pulse'); d.focus(); }
}
function showErr(m) { const e = $('#upError'); if (e) { e.textContent = m; e.hidden = !m; } }
function addFiles(list) {
  showErr('');
  for (const f of [...list]) {
    const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name), isImg = f.type.startsWith('image/');
    if (!isPdf && !isImg) { showErr(`“${f.name}” isn’t a PDF or an image.`); continue; }
    if (f.size > MAX_MB * 1024 * 1024) { showErr(`“${f.name}” is over ${MAX_MB} MB.`); continue; }
    if (isPdf) {
      if (pending.length) { showErr('A PDF has to be uploaded on its own. Remove the other files first.'); continue; }
      pending.push({file: f, pdf: true});
    } else {
      if (pending.some(p => p.pdf)) { showErr('Remove the PDF first if you want to add photos.'); continue; }
      if (pending.length >= MAX_PHOTOS) { showErr(`You can combine up to ${MAX_PHOTOS} photos at a time.`); continue; }
      pending.push({file: f, url: URL.createObjectURL(f)});
    }
  }
  renderPending();
}
function renderPending() {
  const box = $('#fileList'), note = $('#pdfNote'); if (!box) return;
  box.innerHTML = pending.map((p, i) => `<div class="pf">
      ${p.pdf ? '<div class="pf-icon">PDF</div>' : `<img src="${p.url}" alt="" class="pf-thumb"><span class="pf-n">${i + 1}</span>`}
      <span class="pf-name">${esc(p.file.name)}</span>
      ${pending.length > 1 ? `<button type="button" class="pf-btn" data-action="move-up" data-i="${i}" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" class="pf-btn" data-action="move-down" data-i="${i}" aria-label="Move down" ${i === pending.length - 1 ? 'disabled' : ''}>↓</button>` : ''}
      <button type="button" class="pf-btn" data-action="remove-file" data-i="${i}" aria-label="Remove ${esc(p.file.name)}">✕</button>
    </div>`).join('');
  const imgs = pending.filter(p => !p.pdf).length;
  note.hidden = !pending.length;
  if (imgs > 1) note.innerHTML = `📄 <b>${imgs} photos</b> will be combined into <b>one PDF</b> automatically, page by page in the order shown. Use ↑ ↓ to reorder.`;
  else if (imgs === 1) note.innerHTML = `<label class="check"><input type="checkbox" id="asPdf" ${asPdf ? 'checked' : ''}> Convert this photo to a PDF</label>`;
  else if (pending.length) note.textContent = '✓ PDF ready to upload.';
}
function normSubject(s) {
  s = s.replace(/·/g, ' ').replace(/\s+/g, ' ').trim();
  const ex = knownSubjects().find(k => k.toLowerCase() === s.toLowerCase());
  return ex || s.replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}
function updateSubjectHint() {
  const v = $('#upSubject').value.replace(/·/g, ' ').replace(/\s+/g, ' ').trim(), h = $('#subjectHint');
  if (!v) { h.textContent = ''; return; }
  const known = knownSubjects().some(k => k.toLowerCase() === v.toLowerCase());
  h.innerHTML = known ? 'Adding to an existing subject.' : '✨ <b>New subject</b> — it will be added to the library when you upload.';
  h.classList.toggle('new', !known);
}
async function addResource() {
  if (busy) return;
  const title = $('#upTitle').value.trim(), subjectRaw = $('#upSubject').value.trim(), detail = $('#upDetail').value.trim().replace(/·/g, ' '),
        cat = $('#upType').value, btn = $('[data-action="upload-submit"]');
  if (!title) return showErr('Please enter a title.');
  if (!subjectRaw) return showErr('Please enter or pick a subject.');
  const subject = normSubject(subjectRaw);
  if (!subject) return showErr('Please enter or pick a subject.');
  if (!pending.length) return showErr('Please attach a PDF or at least one photo.');
  if (!sb) return showErr('The shared library isn’t connected yet. Add your Supabase keys in supabase.js.');
  const isNew = !knownSubjects().some(k => k.toLowerCase() === subject.toLowerCase());
  busy = true; btn.disabled = true; showErr('');
  let path = '';
  try {
    if (!state.uid) await ensureUser();
    if (!state.uid) throw new Error('Couldn’t connect to the server. Check your internet. (Owner: turn on Anonymous sign-ins in Supabase.)');
    let blob = null, type = 'PDF', fileName = '', pages = 0;
    const imgs = pending.filter(p => !p.pdf);
    if (pending[0].pdf) { blob = pending[0].file; fileName = blob.name; }
    else if (imgs.length > 1 || asPdf) {
      const jpgs = [];
      for (let i = 0; i < imgs.length; i++) {
        btn.textContent = `Making PDF… ${i + 1}/${imgs.length}`;
        try { jpgs.push(await imageToJpeg(imgs[i].file)); }
        catch { throw new Error(`I couldn’t read “${imgs[i].file.name}”. Try a JPG or PNG version of it.`); }
      }
      blob = buildPdf(jpgs); pages = jpgs.length; fileName = slug(title) + '.pdf';
    } else { blob = imgs[0].file; type = 'IMG'; fileName = blob.name; }

    const ext = type === 'PDF' ? 'pdf' : ((fileName.match(/\.(\w{1,5})$/) || [])[1] || 'jpg').toLowerCase();
    path = `${state.uid}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    btn.textContent = 'Uploading…';
    try { await uploadFile(path, blob); }
    catch (e) { console.error(e); path = ''; throw new Error('The file couldn’t be uploaded. Check your internet and try again.'); }
    const {data, error} = await sb.from('resources').insert({
      title, subject, detail, category: cat, file_type: type, file_path: path, file_name: fileName, pages,
      uploader_name: state.user, college: state.college
    }).select().single();
    if (error) { console.error(error); await removeFile(path); throw new Error('Couldn’t save the resource. Please try again.'); }
    state.items.unshift(fromRow(data));
    save(); closeModal(); go('uploads');
    toast(isNew ? `New subject “${subject}” added ✨` : pages ? `PDF made from ${pages} photo${pages > 1 ? 's' : ''} and shared ✓` : 'Shared with everyone ✓');
  } catch (e) {
    showErr(e.message || 'Something went wrong. Please try again.');
    if (btn) { btn.disabled = false; btn.textContent = 'Add resource'; }
  } finally { busy = false; }
}

/* ---------- view / delete ---------- */
function viewResource(id) {
  const r = everything().find(x => x.id === id); if (!r) return;
  const isSaved = state.saved.has(id), mine = !!r.ownerId && r.ownerId === state.uid;
  const kind = r.exam ? (r.exam === 'internal' ? 'Internal exam paper' : 'External exam paper') : 'Notes / study material';
  openModal(`<div class="detail-head"><div class="file-icon ${r.type === 'IMG' ? 'img' : ''}">${r.type}</div><div><h2>${esc(r.title)}</h2><p class="muted">${esc(r.meta)}</p></div></div>
    <dl class="detail"><dt>Subject</dt><dd>${esc(subjectOf(r))}</dd><dt>Category</dt><dd>${kind}</dd><dt>Shared by</dt><dd>${esc(r.owner || 'A student')}${r.college ? ' · ' + esc(r.college) : ''}</dd>${r.fileName ? `<dt>File</dt><dd>${esc(r.fileName)}${r.pages ? ` · ${r.pages} page${r.pages > 1 ? 's' : ''}` : ''}</dd>` : ''}</dl>
    <div class="notice" id="fileNote">${r.hasFile ? 'File ready — anyone on Canteen Notes can open it.' : 'No file is attached to this entry.'}</div>
    <div class="modal-actions">
      ${mine ? `<button class="danger" data-action="delete" data-id="${esc(id)}">Delete</button>` : ''}
      <button class="secondary" data-close>Close</button>
      <button class="secondary" data-save="${esc(id)}" data-keep-open>${isSaved ? '♥ Saved' : '♡ Save'}</button>
      <span id="fileActions" class="file-actions">${r.hasFile && sb ? `<a class="secondary linkbtn" href="${esc(fileUrl(r.filePath, r.fileName || 'canteen-notes'))}">Download</a><a class="primary linkbtn" href="${esc(fileUrl(r.filePath))}" target="_blank" rel="noopener">Open file ↗</a>` : ''}</span></div>`);
}
async function deleteResource(id) {
  const r = state.items.find(x => x.id === id); if (!r || !sb) return;
  const {error} = await sb.from('resources').delete().eq('id', id);
  if (error) { console.error(error); return toast('Couldn’t delete. Please try again.'); }
  if (r.filePath) await removeFile(r.filePath);
  state.items = state.items.filter(x => x.id !== id); state.saved.delete(id);
  save(); closeModal(); render(); toast('Resource deleted');
}

/* ---------- toast ---------- */
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 2600);
}

/* =====================================================================
   BUDDY CHAT
   ===================================================================== */
function setBuddy(open) {
  const p = $('#buddyPanel'); p.hidden = !open;
  $('#buddyFab').setAttribute('aria-expanded', open);
  if (open) $('#buddyText').focus();
}
function buddyReply(q) {
  const s = q.toLowerCase();
  if (/tour|around|guide me|walk me|how does this (site|work)/.test(s)) return {text: 'Sure! Let me show you around 🚀', tour: true};
  if (/pdf|photo|image|scan|picture|camera/.test(s)) return {text: 'Tap Upload (or the Photos → PDF tile), pick several photos of your notes and I’ll stitch them into one PDF automatically. You can reorder the pages with ↑ ↓ before adding.'};
  if (/subject/.test(s)) return {text: 'Subjects are created for you! When you upload, type a subject that doesn’t exist yet and it appears in the library right away.'};
  if (/upload|share|add/.test(s)) return {text: 'Tap “＋ Upload” at the top. Add a title, pick or type a subject, choose a category and attach a PDF or photos.'};
  if (/save|bookmark/.test(s)) return {text: 'Tap ♡ Save on any resource. Everything you save is collected under “Saved” in the menu.'};
  if (/search|find/.test(s)) return {text: 'Use the search bar (or press /) to search titles, subjects and papers. Subject chips on the Notes page filter quickly too.'};
  return {text: 'Thanks for your question! The Buddy AI interface is ready. Once the AI service is connected, I’ll be able to explain this topic, summarise notes and create practice questions.'};
}
function sendBuddy(text) {
  const box = $('#buddyMessages'), head = $('#buddyHeadBot'), r = buddyReply(text);
  box.insertAdjacentHTML('beforeend', `<div class="bubble user">${esc(text)}</div><div class="bubble typing" id="typing"><i></i><i></i><i></i></div>`);
  box.scrollTop = box.scrollHeight;
  $('#buddySuggest').hidden = true; head.classList.add('talk');
  setTimeout(() => {
    const t = $('#typing'); if (t) t.outerHTML = `<div class="bubble">${esc(r.text)}</div>`;
    head.classList.remove('talk'); box.scrollTop = box.scrollHeight;
    if (r.tour) setTimeout(() => { setBuddy(false); startTour(); }, 900);
  }, 800);
}

/* =====================================================================
   FIRST-VISIT TOUR (Buddy guides the user)
   ===================================================================== */
const STEPS = [
  {t: 'Hi, I’m Buddy! 👋', d: 'I’ll show you around Canteen Notes. It only takes a minute.', mood: 'wave'},
  {t: 'Papers & notes', d: 'Find previous question papers and class notes, neatly sorted by subject.', sel: '.nav[data-page="papers"]'},
  {t: 'Subjects grow by themselves', d: 'Upload something for a subject nobody has added yet and it appears here automatically.', sel: '#subjects'},
  {t: 'Share your own', d: 'Tap Upload to share a question paper, notes or study material. Type a brand-new subject and I’ll create it.', sel: '#uploadTop'},
  {t: 'Photos → PDF, automatically', d: 'Pick several photos of your notes and I’ll stitch them into one PDF for you. You can reorder the pages first.', sel: '.tile[data-action="pdfmaker"]'},
  {t: 'Search & save', d: 'Press / to search anything. Tap ♡ Save on a resource to keep it in your Saved list.', sel: '#searchInput'},
  {t: 'I’m always here', d: 'Stuck on a topic or on how something works? Tap me any time. Have fun!', sel: '#buddyFab', mood: 'wave'}
];
let tourI = 0, hlEl = null;
function startTour() {
  if ($('#app').hidden) return;
  closeModal(); setBuddy(false); go('home'); tourI = 0;
  $('#tour').hidden = false; renderTour();
}
function clearHl() { if (hlEl) hlEl.classList.remove('tour-hl'); hlEl = null; }
function renderTour() {
  const s = STEPS[tourI], last = tourI === STEPS.length - 1, tour = $('#tour');
  tour.innerHTML = `<div class="tour-card"><span class="bot hop ${s.mood || ''}">${BOT}</span>
    <div class="tour-body"><div class="tour-step">Step ${tourI + 1} of ${STEPS.length}</div><h3>${s.t}</h3><p>${s.d}</p>
      <div class="tour-foot"><div class="dots">${STEPS.map((_, i) => `<button class="dot ${i === tourI ? 'on' : ''}" data-action="tour-go" data-i="${i}" aria-label="Go to step ${i + 1}"></button>`).join('')}</div>
      <div class="tour-btns"><button class="text-button" data-action="tour-skip">${last ? '' : 'Skip'}</button>
      ${tourI ? '<button class="secondary sm" data-action="tour-back">Back</button>' : ''}
      <button class="primary sm" data-action="tour-next">${last ? 'Got it!' : tourI ? 'Next' : 'Show me'}</button></div></div></div></div>`;
  clearHl(); tour.classList.remove('top');
  const el = s.sel && $(s.sel);
  if (el && el.getClientRects().length) {
    hlEl = el; el.classList.add('tour-hl');
    el.scrollIntoView({block: 'center', behavior: 'smooth'});
    const r = el.getBoundingClientRect();
    tour.classList.toggle('top', r.top + r.height / 2 > innerHeight / 2);
  }
}
function endTour(markSeen = true) {
  clearHl(); $('#tour').hidden = true; $('#tour').innerHTML = '';
  if (markSeen && !state.tourSeen) { state.tourSeen = true; save(); }
}
function tourGo(i) { tourI = Math.max(0, Math.min(STEPS.length - 1, i)); renderTour(); }

/* =====================================================================
   EVENTS (delegated)
   ===================================================================== */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-page],[data-action],[data-paper],[data-subject],[data-psubject],[data-save],[data-view],[data-close],[data-suggest],[data-close-backdrop]');
  if (!t) return;
  if (t.matches('[data-close-backdrop]')) { if (e.target === t) closeModal(); return; }
  if (t.dataset.save) {
    toggleSave(t.dataset.save);
    if (t.hasAttribute('data-keep-open')) t.textContent = state.saved.has(t.dataset.save) ? '♥ Saved' : '♡ Save';
    return;
  }
  if (t.dataset.view) return viewResource(t.dataset.view);
  if (t.hasAttribute('data-close')) return closeModal();
  if (t.dataset.suggest) return sendBuddy(t.dataset.suggest);
  if (t.dataset.paper) { state.paper = t.dataset.paper; state.paperSubject = 'All'; return render(); }
  if (t.dataset.psubject) { state.paperSubject = t.dataset.psubject; return render(); }
  if (t.dataset.subject) { state.subject = t.dataset.subject; return render(); }
  if (t.dataset.page) {
    if (t.dataset.page !== 'notes' || t.dataset.filter === undefined) {
      if (state.query) { state.query = ''; $('#searchInput').value = ''; }
    }
    return go(t.dataset.page, t.dataset.page === 'notes' ? {subject: t.dataset.filter || 'All'} : {});
  }
  const i = +t.dataset.i;
  switch (t.dataset.action) {
    case 'login': return doLogin();
    case 'buddy-send': return doBuddy();
    case 'upload-submit': return addResource();
    case 'upload': return openUpload();
    case 'pdfmaker': return openUpload(true);
    case 'pick-files': return $('#upFile').click();
    case 'remove-file': { const p = pending.splice(i, 1)[0]; p && p.url && URL.revokeObjectURL(p.url); return renderPending(); }
    case 'move-up': if (i > 0) { [pending[i - 1], pending[i]] = [pending[i], pending[i - 1]]; } return renderPending();
    case 'move-down': if (i < pending.length - 1) { [pending[i + 1], pending[i]] = [pending[i], pending[i + 1]]; } return renderPending();
    case 'delete':
      if (t.dataset.armed) return deleteResource(t.dataset.id);
      t.dataset.armed = '1'; t.textContent = 'Tap again to delete'; return;
    case 'signout': return signOut();
    case 'buddy': return setBuddy(true);
    case 'buddy-toggle': return setBuddy($('#buddyPanel').hidden);
    case 'tour': return startTour();
    case 'tour-next': return tourI === STEPS.length - 1 ? endTour() : tourGo(tourI + 1);
    case 'tour-back': return tourGo(tourI - 1);
    case 'tour-go': return tourGo(i);
    case 'tour-skip': return endTour();
  }
});

function doLogin() {
  const n = $('#studentName').value.trim(), col = $('#college').value.trim(), err = $('#loginError');
  const exams = [$('#exInternal').checked && 'internal', $('#exExternal').checked && 'external'].filter(Boolean);
  const fail = (m, el) => { err.textContent = m; err.hidden = false; el && el.focus(); };
  if (!n) return fail('Please enter your name to continue.', $('#studentName'));
  if (!col) return fail('Please enter your college name to continue.', $('#college'));
  if (!exams.length) return fail('Select at least one exam type your college has.', $('#exInternal'));
  err.hidden = true; enter(n, col, exams);
}
function doBuddy() {
  const i = $('#buddyText'), v = i.value.trim(); if (!v) return; i.value = ''; sendBuddy(v);
}
// Forms are handled by click/Enter (not the submit event) so they also work inside sandboxed previews.
document.addEventListener('submit', e => e.preventDefault());

document.addEventListener('change', e => {
  if (e.target.id === 'upFile') { addFiles(e.target.files); e.target.value = ''; }
  else if (e.target.id === 'asPdf') asPdf = e.target.checked;
});
document.addEventListener('input', e => { if (e.target.id === 'upSubject') updateSubjectHint(); });
document.addEventListener('dragover', e => { if (e.target.closest && e.target.closest('#dropzone')) { e.preventDefault(); $('#dropzone').classList.add('over'); } });
document.addEventListener('dragleave', e => { const d = $('#dropzone'); if (d) d.classList.remove('over'); });
document.addEventListener('drop', e => {
  if (e.target.closest && e.target.closest('#dropzone')) { e.preventDefault(); $('#dropzone').classList.remove('over'); addFiles(e.dataTransfer.files); }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.isComposing) {
    const id = e.target.id;
    if (id === 'studentName' || id === 'college') { e.preventDefault(); doLogin(); }
    else if (id === 'buddyText') { e.preventDefault(); doBuddy(); }
    else if (id === 'upTitle' || id === 'upSubject' || id === 'upDetail') { e.preventDefault(); addResource(); }
    else if (id === 'dropzone') { e.preventDefault(); $('#upFile').click(); }
  } else if (e.key === ' ' && e.target.id === 'dropzone') { e.preventDefault(); $('#upFile').click(); }
  else if (e.key === 'Escape') {
    if (!$('#tour').hidden) endTour();
    else if ($('#modalHost').firstChild) closeModal();
    else if (!$('#buddyPanel').hidden) setBuddy(false);
  } else if (e.key === '/' && !$('#app').hidden && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
    e.preventDefault(); $('#searchInput').focus();
  }
});

$('#searchInput').addEventListener('input', e => {
  state.query = e.target.value;
  if (state.page === 'home' && state.query.trim()) { state.subject = 'All'; go('notes'); } else render();
});

/* =====================================================================
   INIT
   ===================================================================== */
hydrateBots();
const saved = load();
document.body.classList.add('login-on');
if (saved && saved.user && saved.college) enter(saved.user, saved.college);
ensureUser().finally(() => { loadResources(); subscribeLive(); });
})();
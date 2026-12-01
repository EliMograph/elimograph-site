// Home page: everything visible comes from public/content.json (texts, links) and public/works.json (videos).
import './style.css';
import { PALETTES } from '../palettes.js';
import { icon } from './icons.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const pad2 = (n) => String(n).padStart(2, '0');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isTouch = matchMedia('(hover: none)').matches || matchMedia('(pointer: coarse)').matches;
const ink = PALETTES.ink;
document.documentElement.classList.toggle('touch', isTouch);

// ---------- data ----------
async function getJSON(url, fallback) {
  try { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw 0; return await r.json(); } catch { return fallback; }
}
const params = new URLSearchParams(location.search);
const worksUrl = import.meta.env.DEV && params.get('works') ? params.get('works') : '/works.json'; // dev: ?works=/dev-fixtures/works.json
const base = worksUrl.slice(0, worksUrl.lastIndexOf('/') + 1);
const abs = (p) => (!p ? '' : /^(https?:)?\//.test(p) ? p : base + p);
const [content, rawWorks] = await Promise.all([getJSON('/content.json', {}), getJSON(worksUrl, [])]);
const C = { hero: {}, services: [], categories: [], experience: [], education: [], contacts: {}, ...content };
const works = (Array.isArray(rawWorks) ? rawWorks : []).filter((w) => w && w.video)
  .map((w) => ({ ...w, video: abs(w.video), poster: abs(w.poster), preview: abs(w.preview) }));

// text helper: real text, or a dim mono placeholder while the field is empty
function fill(el, value, ph) {
  const v = (value ?? '').toString().trim();
  el.textContent = v || ph || '';
  el.classList.toggle('ph', !v);
}
const get = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), C);
for (const el of $$('[data-c]')) {
  const v = get(el.dataset.c);
  if (v != null && String(v).trim()) fill(el, v); else if (el.dataset.ph) fill(el, '', el.dataset.ph);
}
for (const el of $$('[data-ph]:not([data-c])')) if (!el.textContent.trim()) fill(el, '', el.dataset.ph);
$('#year').textContent = new Date().getFullYear();
if (C.hero.available === false) for (const el of $$('.status')) { el.classList.add('is-off'); fill($('span', el), C.hero.busyText || 'Booked'); }

// ---------- 3. What I do ----------
const svcList = $('#servicesList');
(C.services.length ? C.services : Array(6).fill({})).forEach((s, i) => {
  const li = document.createElement('li');
  li.className = 'svc rv fade';
  li.style.setProperty('--d', i % 3);
  li.innerHTML = `<div class="svc__top"><span class="svc__ico">${icon(s.icon)}</span><span class="svc__n">${pad2(i + 1)}</span></div>
    <h3 class="svc__t"></h3><p class="svc__p"></p>`;
  fill($('.svc__t', li), s.title, 'Service title');
  fill($('.svc__p', li), s.text, 'One or two lines about what this is and who it is for.');
  svcList.appendChild(li);
});

// ---------- 4. Work rail ----------
const rail = $('#rail');
const cats = C.categories.length ? C.categories : [{ slug: 'work', title: 'Work', frame: 'plain' }];
const isWide = (w) => { const [a, b] = String(w.format || '9:16').split(/[:×x]/).map(Number); return a > b; };

function deviceHTML(frame, wide) {
  if (frame === 'laptop') return `<div class="dev dev--laptop"><div class="dev__screen"></div><div class="dev__base"></div></div>`;
  if (frame === 'phone') return `<div class="dev dev--phone"><div class="dev__screen"></div></div>`;
  return `<div class="dev dev--plain ${wide ? 'is-wide' : ''}"><div class="dev__screen"></div></div>`;
}
function makeVideo(w) {
  const v = document.createElement('video');
  Object.assign(v, { muted: true, loop: true, playsInline: true, preload: 'none' });
  v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
  if (w.poster) v.poster = w.poster;
  v.dataset.src = w.preview || w.video;
  return v;
}
const cards = [];
cats.forEach((cat, ci) => {
  const list = works.filter((w) => w.category === cat.slug);
  const top = list.slice(0, 3);
  const frame = cat.frame || 'plain';
  // horizontal work → one screen that cycles through the top works; vertical/square → up to three side by side
  const wide = frame === 'laptop' || (frame === 'plain' && (!top.length || isWide(top[0])));
  const slots = wide ? 1 : frame === 'phone' || top.length > 1 ? 3 : Math.max(1, top.length);
  const a = document.createElement('a');
  a.className = 'cat rv fade';
  a.style.setProperty('--d', Math.min(ci, 3));
  a.href = `/work/${cat.slug}`;
  a.draggable = false;
  a.innerHTML = `<div class="cat__stage ${slots === 3 ? 'is-three' : ''}">${Array.from({ length: slots }, () => deviceHTML(frame, wide)).join('')}</div>
    <div class="cat__info">
      <span class="cat__i">${pad2(ci + 1)}</span>
      <h3 class="cat__t"></h3>
      <span class="cat__n">${pad2(list.length)} ${list.length === 1 ? 'work' : 'works'}</span>
      <span class="cat__all">See all <span aria-hidden="true">→</span></span>
    </div>`;
  fill($('.cat__t', a), cat.title, 'Category');
  const screens = $$('.dev__screen', a);
  const vids = [];
  if (wide && top.length) {
    const v = makeVideo(top[0]);
    if (top.length > 1) { // play the top works one after another
      v.loop = false; let k = 0;
      v.addEventListener('ended', () => { k = (k + 1) % top.length; const w = top[k]; v.poster = w.poster || ''; v.src = w.preview || w.video; v.play().catch(() => {}); });
    }
    screens[0].appendChild(v); vids.push(v);
  } else {
    // three slots: middle one gets the best work
    const at = slots === 3 ? [1, 0, 2] : [0];
    top.forEach((w, i) => { const v = makeVideo(w); screens[at[i]].appendChild(v); vids.push(v); });
  }
  screens.forEach((s) => { if (!s.children.length) s.innerHTML = '<span class="dev__empty">—</span>'; });
  const play = () => vids.forEach((v) => { if (!v.src) v.src = v.dataset.src; v.play().catch(() => {}); });
  const pause = () => vids.forEach((v) => v.pause());
  if (!isTouch) { a.addEventListener('pointerenter', play); a.addEventListener('pointerleave', pause); }
  cards.push({ el: a, play, pause, vids });
  rail.appendChild(a);
});
// touch: play whatever card is mostly in view
if (isTouch) {
  const io = new IntersectionObserver((ents) => ents.forEach((en) => {
    const c = cards.find((x) => x.el === en.target);
    if (en.isIntersecting && en.intersectionRatio > 0.6) c.play(); else c.pause();
  }), { threshold: [0, 0.6, 1] });
  cards.forEach((c) => io.observe(c.el));
}

// rail navigation: native horizontal scroll (trackpad, swipe, shift+wheel) + mouse drag + buttons + arrow keys
const railCount = $('#railCount'), railBar = $('#railBar');
const step = () => (cards[1] ? cards[1].el.offsetLeft - cards[0].el.offsetLeft : rail.clientWidth);
const current = () => Math.round(rail.scrollLeft / step());
const go = (dir) => rail.scrollBy({ left: dir * step(), behavior: reducedMotion ? 'auto' : 'smooth' });
$('#railPrev').addEventListener('click', () => go(-1));
$('#railNext').addEventListener('click', () => go(1));
function onRail() {
  const max = rail.scrollWidth - rail.clientWidth;
  const p = max > 0 ? rail.scrollLeft / max : 0;
  railBar.style.transform = `scaleX(${Math.max(0.04, Math.min(1, (rail.clientWidth + rail.scrollLeft) / rail.scrollWidth))})`;
  const at = Math.min(cards.length - 1, max > 0 && p > 0.995 ? cards.length - 1 : current());
  railCount.textContent = `${pad2(at + 1)} / ${pad2(cards.length)}`;
  $('#railPrev').disabled = rail.scrollLeft < 4;
  $('#railNext').disabled = rail.scrollLeft > max - 4;
}
rail.addEventListener('scroll', onRail, { passive: true });
addEventListener('resize', onRail);
onRail();
// keyboard: ← → while the Work section is on screen (and nothing else is being typed in)
let workInView = false;
new IntersectionObserver(([en]) => { workInView = en.isIntersecting; }, { threshold: 0.35 }).observe($('#work'));
addEventListener('keydown', (e) => {
  if (!workInView || e.altKey || e.ctrlKey || e.metaKey || /input|textarea|select/i.test(document.activeElement?.tagName || '')) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
});
// mouse drag (touch already scrolls natively)
const drag = { on: false, x: 0, left: 0, moved: 0, id: 0 };
rail.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 0) return;
  Object.assign(drag, { on: true, x: e.clientX, left: rail.scrollLeft, moved: 0, id: e.pointerId });
});
addEventListener('pointermove', (e) => {
  if (!drag.on) return;
  const dx = e.clientX - drag.x;
  drag.moved = Math.max(drag.moved, Math.abs(dx));
  if (drag.moved > 4) { rail.classList.add('is-drag'); rail.scrollLeft = drag.left - dx; }
});
addEventListener('pointerup', () => {
  if (!drag.on) return;
  drag.on = false;
  if (rail.classList.contains('is-drag')) {
    rail.classList.remove('is-drag'); // snap takes over again and settles on the nearest card
    const i = Math.round(rail.scrollLeft / step());
    rail.scrollTo({ left: i * step(), behavior: reducedMotion ? 'auto' : 'smooth' });
  }
});
// a drag is not a click
rail.addEventListener('click', (e) => { if (drag.moved > 4) { e.preventDefault(); drag.moved = 0; } }, true);

// ---------- 5–6. timelines ----------
function timeline(listEl, items, fields, n) {
  (items.length ? items : Array(n).fill({})).forEach((it, i) => {
    const li = document.createElement('li');
    li.className = 'tl__it rv fade';
    li.style.setProperty('--d', Math.min(i, 3));
    li.innerHTML = `<span class="tl__dot" aria-hidden="true"></span><span class="tl__per"></span>
      <div class="tl__body"><h3 class="tl__t"><span class="tl__a"></span><span class="tl__b"></span></h3><p class="tl__p"></p></div>`;
    fill($('.tl__per', li), it.period, '20XX — 20XX');
    fill($('.tl__a', li), it[fields[0]], fields[2]);
    fill($('.tl__b', li), it[fields[1]], fields[3]);
    fill($('.tl__p', li), it.text, 'One line about what you did there.');
    listEl.appendChild(li);
  });
}
timeline($('#expList'), C.experience, ['role', 'company', 'Role', 'Company'], 3);
timeline($('#eduList'), C.education, ['title', 'place', 'Degree / course', 'School'], 2);

// ---------- 7. contact ----------
const ct = C.contacts || {};
const mail = (ct.email || '').trim();
const big = $('#bigMail');
fill($('span', big), mail, 'hello@yourdomain.com');
if (mail) big.href = `mailto:${mail}`;
$('#copyMail').addEventListener('click', async (e) => {
  if (!mail) return;
  try { await navigator.clipboard.writeText(mail); e.currentTarget.textContent = 'Copied'; setTimeout(() => { e.currentTarget.textContent = 'Copy'; }, 1600); } catch {}
});
$('#copyMail').hidden = !mail;
const SOCIALS = [['email', 'Email'], ['x', 'X'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['upwork', 'Upwork'], ['contra', 'Contra'], ['fiverr', 'Fiverr']];
const soc = $('#socials');
SOCIALS.forEach(([k, label], i) => {
  const href = k === 'email' ? (mail ? `mailto:${mail}` : '') : (ct[k] || '').trim();
  const li = document.createElement('li');
  li.className = 'rv fade';
  li.style.setProperty('--d', Math.min(i, 4));
  li.innerHTML = `<a class="btn btn--line soc ${href ? '' : 'is-empty'}" href="${href || '#contact'}"${href && k !== 'email' ? ' target="_blank" rel="noopener"' : ''}>${label} <span aria-hidden="true">↗</span></a>`;
  if (!href) li.firstElementChild.title = `Add contacts.${k} in content.json`;
  soc.appendChild(li);
});

// ---------- reveal on scroll: text comes up from under a mask, blocks rise a little ----------
const rvIO = new IntersectionObserver((ents) => ents.forEach((en) => {
  if (en.isIntersecting) { en.target.classList.add('in'); rvIO.unobserve(en.target); }
}), { rootMargin: '0px 0px -8% 0px', threshold: 0.01 });
if (reducedMotion) $$('.rv').forEach((el) => el.classList.add('in'));
else $$('.rv').forEach((el) => rvIO.observe(el));
// timeline line draws with the scroll
const lines = $$('.tl');
function onScroll() {
  for (const l of lines) {
    const r = l.getBoundingClientRect(), vh = innerHeight;
    const p = Math.min(1, Math.max(0, (vh * 0.8 - r.top) / Math.max(1, r.height)));
    l.style.setProperty('--p', reducedMotion ? 1 : p.toFixed(3));
  }
  $('#bar').classList.toggle('is-solid', scrollY > innerHeight * 0.6);
  spy();
}
// top nav: the glass highlight follows the section in view (What I do counts as Home, Education as Experience)
const nav = $('#nav'), glow = $('.nav__glow', nav), navLinks = $$('.nav__a', nav);
const spyTargets = navLinks.map((a) => (a.hash === '#top' ? $('#hero') : $(a.hash)));
let navOn = -1;
function placeGlow(i, instant) {
  const a = navLinks[i];
  glow.classList.toggle('to-right', i > navOn); glow.classList.toggle('to-left', i < navOn);
  if (instant) glow.style.transition = 'none';
  glow.style.left = a.offsetLeft + 'px';
  glow.style.right = nav.clientWidth - a.offsetLeft - a.offsetWidth + 'px';
  if (instant) { void glow.offsetWidth; glow.style.transition = ''; }
  navLinks.forEach((l, j) => l.classList.toggle('is-on', j === i));
  navOn = i;
}
function spy() {
  const line = innerHeight * 0.4, bottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
  let i = 0;
  spyTargets.forEach((el, j) => { if (el && el.getBoundingClientRect().top <= line) i = j; });
  if (bottom) i = navLinks.length - 1;
  if (i !== navOn) placeGlow(i, navOn < 0);
}
addEventListener('resize', () => navOn >= 0 && placeGlow(navOn, true));
document.fonts.ready.then(() => navOn >= 0 && placeGlow(navOn, true));

addEventListener('scroll', onScroll, { passive: true });
onScroll();

// smooth in-page links (scroll-behavior is CSS; this keeps the bar from covering section heads)
for (const a of $$('a[href^="#"]')) a.addEventListener('click', (e) => {
  const id = a.getAttribute('href').slice(1);
  const t = id === 'top' ? document.body : document.getElementById(id);
  if (!t || a.classList.contains('is-empty')) { if (a.classList.contains('is-empty')) e.preventDefault(); return; }
  e.preventDefault();
  const y = id === 'top' ? 0 : t.getBoundingClientRect().top + scrollY - 80;
  scrollTo({ top: y, behavior: reducedMotion ? 'auto' : 'smooth' });
});

// ---------- 1. hero cube (loaded after the page is usable) ----------
const hero = $('#hero');
try {
  await Promise.all([document.fonts.load('500 40px Mono'), document.fonts.load('900 100px Disp')]);
} catch {}
try {
  const { createParticleCube } = await import('./particle-cube.js');
  const cube = createParticleCube(hero, {
    fg: ink.ui.fg, acc: ink.ui.acc, bg: ink.bg, faces: ink.faces, reducedMotion, isTouch,
    nameEl: $('#heroName'),
    // background: the silhouette overflows the hero a little; on a phone it is wider than the screen
    fit: (w, h) => ({ top: -0.12 * h, bottom: 1.12 * h }), widthFill: (w, h) => (w / h < 0.8 ? 2 : 1.3), dim: 0.72,
  });
  if (import.meta.env.DEV) window.__pcube = cube;
} catch (e) {
  console.warn('WebGL unavailable', e);
  hero.classList.add('no-gl');
}

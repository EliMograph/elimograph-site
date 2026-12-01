// /work/<category> — placeholder until the category pages are built.
import '../home/style.css';
import './style.css';

const get = async (u, f) => { try { const r = await fetch(u, { cache: 'no-cache' }); return r.ok ? await r.json() : f; } catch { return f; } };
const slug = decodeURIComponent(location.pathname.replace(/\/+$/, '').split('/').pop() || '');
const [content, works] = await Promise.all([get('/content.json', {}), get('/works.json', [])]);
const cat = (content.categories || []).find((c) => c.slug === slug);
const n = (Array.isArray(works) ? works : []).filter((w) => w && w.video && w.category === slug).length;
const title = cat?.title || 'Work';
document.getElementById('catTitle').textContent = title;
document.getElementById('catSlug').textContent = slug || 'work';
document.getElementById('catN').textContent = String(n).padStart(2, '0');
document.title = `${title} — elimograph`;
requestAnimationFrame(() => document.querySelectorAll('.rv').forEach((el) => el.classList.add('in')));

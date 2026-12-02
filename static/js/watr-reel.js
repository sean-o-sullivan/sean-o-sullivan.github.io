// Watr: the case, version by version. Scroll steps through sharp stills rendered from each version's own CAD (no
// meshes in the browser): every version first at the same angle, then the shots of what changed. A still is never
// scaled or blended by the scroll: the next one fades in over the last in a fixed 160 ms, then the last goes. The end is
// a photo. With reduced motion the steps show as a plain list instead. Claude (Opus 5.5), 2 Dec 2026.
(() => {
  const root = document.querySelector('.watr-reel');
  if (!root) return;
  const data = JSON.parse(root.querySelector('.wr-data').textContent);
  const steps = data.steps;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const url = (n, w) => data.src.replace('%s', n).replace('%d', w);
  const srcset = (n) => data.widths.map((w) => url(n, w) + ' ' + w + 'w').join(', ');
  const largest = (n) => url(n, data.widths[data.widths.length - 1]);

  // every still in order, then the photo
  const seq = [];
  steps.forEach((st, k) => st.shots.forEach((sh) => seq.push({ k, sh })));
  seq.push({ k: steps.length, sh: null });

  const list = root.querySelector('.wr-list');
  const buildList = () => {
    if (list.childElementCount) return;
    steps.concat([data.end]).forEach((st, k) => {
      const li = document.createElement('li');
      const fig = document.createElement('figure');
      const row = document.createElement('div');
      row.className = 'wr-shots';
      (k < steps.length ? st.shots : [null]).forEach((sh) => {
        const img = document.createElement('img');
        if (sh) { img.sizes = '(max-width: 820px) 45vw, 240px'; img.srcset = srcset(sh.n); img.src = largest(sh.n); img.alt = sh.alt; }
        else { img.src = data.end.photo; img.alt = data.end.alt; }
        img.width = 640; img.height = 640; img.loading = 'lazy'; img.decoding = 'async';
        row.append(img);
      });
      const cap = document.createElement('figcaption');
      const b = document.createElement('b');
      b.textContent = st.when;
      cap.append(b, ' ' + st.text);
      fig.append(row, cap); li.append(fig); list.append(li);
    });
  };
  if (reduce) { root.classList.add('is-static'); buildList(); return; }

  root.classList.add('is-live');
  root.style.setProperty('--wr-segs', seq.length);
  const track = root.querySelector('.wr-track');
  const stage = root.querySelector('.wr-stage');
  const frame = root.querySelector('.wr-frame');
  const label = root.querySelector('.wr-label');
  const when = root.querySelector('.wr-when');
  const what = root.querySelector('.wr-what');
  const ticks = root.querySelector('.wr-ticks');
  steps.forEach(() => ticks.append(document.createElement('span')));

  let cur = 0, z = 1, timer = 0, made = false, shown = -1;

  const caption = (k) => {
    if (k === shown) return; shown = k;
    const st = k < steps.length ? steps[k] : data.end;
    root.classList.add('is-switching');
    window.setTimeout(() => {
      when.textContent = st.when; what.textContent = st.text;
      root.classList.remove('is-switching');
    }, 120);
    [...ticks.children].forEach((t, j) => t.classList.toggle('is-on', j <= k));
  };

  const show = (i) => {
    const it = seq[i];
    frame.setAttribute('aria-label', it.sh ? it.sh.alt : data.end.alt);
    label.textContent = (it.sh && it.sh.label) || '';
    caption(it.k);
    if (!made) return;
    const im = it.img;
    const go = () => {
      if (cur !== i) return;                                         // scrolled on before it loaded
      im.style.zIndex = String(++z);
      im.classList.add('is-on');
      window.clearTimeout(timer);
      timer = window.setTimeout(() => seq.forEach((o) => { if (o.img !== im) o.img.classList.remove('is-on'); }), 200);
    };
    if (im.complete && im.naturalWidth) go(); else im.addEventListener('load', go, { once: true });
  };

  // one <img> per still, stacked in the frame; made when the reel comes near
  const make = () => {
    if (made) return; made = true;
    const w = Math.round(frame.getBoundingClientRect().width) + 'px';
    seq.forEach((it) => {
      const im = document.createElement('img');
      im.className = 'wr-still'; im.alt = ''; im.decoding = 'async'; im.draggable = false;
      if (it.sh) { im.sizes = w; im.srcset = srcset(it.sh.n); im.src = largest(it.sh.n); }
      else im.src = data.end.photo;
      frame.insertBefore(im, label); it.img = im;
    });
    show(cur);
  };

  const place = () => {
    stage.style.top = Math.max(64, (window.innerHeight - stage.offsetHeight) / 2) + 'px';
    if (!made) return;
    const w = Math.round(frame.getBoundingClientRect().width) + 'px';
    seq.forEach((it) => { if (it.sh && it.img.sizes !== w) it.img.sizes = w; });
  };
  const update = () => {
    const r = track.getBoundingClientRect();
    const span = Math.max(1, track.offsetHeight - stage.offsetHeight);
    const t = Math.min(0.99999, Math.max(0, -(r.top - parseFloat(stage.style.top || 0)) / span));
    const i = Math.floor(t * seq.length);
    if (i !== cur) { cur = i; show(i); }
  };
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return; ticking = true;
    window.requestAnimationFrame(() => { ticking = false; update(); });
  }, { passive: true });
  window.addEventListener('resize', () => { place(); update(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) make(); }, { rootMargin: '150% 0px' }).observe(root);
  } else make();
  place(); show(cur); update();
})();

// Watr: galleries, and a right column geared to the text.
// Each top-level child of the media column names its paragraphs: data-for="#a #b"; data-anchor (or the first of
// data-for) is where it should line up. Desktop layouts, chosen by ?layout= or body[data-watr-layout]:
//   gear    both columns scroll together at different rates: the figures run faster than the text, geared so each
//           section's label and figures reach the reading line with the text they belong to (the default)
//   follow  the column stays put and shows only the figures for the paragraph being read
//   stack   the plain column, as on the other pages
// On phones the site's own script moves every group after its data-mobile-after paragraph; nothing here changes that.
(() => {
  const body = document.body;
  const aside = document.querySelector('.container > .watr-media');
  const main = document.querySelector('.text-column > main');
  if (!aside || !main) return;

  const MODES = ['gear', 'follow', 'stack'];
  const asked = new URLSearchParams(location.search).get('layout');
  const fallback = MODES.includes(body.dataset.watrLayout) ? body.dataset.watrLayout : 'gear';
  const mode = MODES.includes(asked) ? asked : fallback;
  body.classList.add(`watr-layout-${mode}`);
  const desktop = matchMedia('(min-width: 821px)');
  let queued = false;
  let relayout = true;

  // Galleries ---------------------------------------------------------------------------------------------------
  const button = (text, label, dir) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'watr-gallery__btn';
    b.textContent = text;
    b.dataset.dir = String(dir);
    b.setAttribute('aria-label', label);
    return b;
  };

  document.querySelectorAll('.watr-gallery').forEach((gallery) => {
    const slides = Array.from(gallery.querySelectorAll('.watr-gallery__track > .watr-slide'));
    if (slides.length < 2) return;
    let index = 0;
    const bar = document.createElement('div');
    bar.className = 'watr-gallery__bar';
    const count = document.createElement('span');
    count.className = 'watr-gallery__count';
    count.setAttribute('aria-live', 'polite');
    bar.append(button('←', 'Previous figure', -1), count, button('→', 'Next figure', 1));
    gallery.append(bar);

    const show = (n) => {
      index = (n + slides.length) % slides.length;
      slides.forEach((slide, k) => {
        slide.hidden = k !== index;
        if (k !== index) slide.querySelectorAll('video').forEach((v) => v.pause());
      });
      count.textContent = `${index + 1} / ${slides.length}`;
      schedule(true);
    };

    bar.addEventListener('click', (event) => {
      const b = event.target.closest('button[data-dir]');
      if (b) show(index + Number(b.dataset.dir));
    });
    gallery.addEventListener('keydown', (event) => {
      if (event.target.closest('video, iframe')) return;
      if (event.key === 'ArrowLeft') show(index - 1);
      if (event.key === 'ArrowRight') show(index + 1);
    });
    let x0 = null;
    gallery.addEventListener('pointerdown', (event) => { if (event.pointerType !== 'mouse') x0 = event.clientX; });
    gallery.addEventListener('pointerup', (event) => {
      if (x0 === null) return;
      const dx = event.clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 40) show(index + (dx < 0 ? 1 : -1));
    });
    show(0);
  });

  const groups = () => Array.from(aside.children).filter((el) => el.nodeType === 1 && !el.classList.contains('watr-reel-label'));
  const ids = (el) => (el.dataset.for || '').split(/\s+/).filter(Boolean);
  const isLead = (el) => el.matches('.project-lead-media, .watr-film');

  // Gear ----------------------------------------------------------------------------------------------------------
  let labels = [];
  let keys = [[0, 0]];
  let slopes = [0];

  const addLabels = () => {
    if (labels.length) return;
    const seen = new Set();
    groups().forEach((g) => {
      if (isLead(g)) return;
      const first = ids(g)[0];
      const section = first ? main.querySelector(first)?.closest('section[id]') : null;
      if (!section || seen.has(section)) return;
      seen.add(section);
      const title = section.querySelector(':scope > p > b')?.textContent.trim();
      if (!title) return;
      const label = document.createElement('div');
      label.className = 'watr-reel-label';
      label.textContent = title;
      label.dataset.section = `#${section.id}`;
      label.setAttribute('aria-hidden', 'true');
      g.before(label);
      labels.push(label);
    });
  };

  const removeLabels = () => {
    labels.forEach((l) => l.remove());
    labels = [];
    aside.style.removeProperty('--watr-reel');
  };

  // Keyframes: (page scroll, reel offset) pairs. At each, a label's top or a group's top sits on the reading line
  // in the right column just as its section heading or paragraph does in the left.
  const computeKeys = () => {
    addLabels();
    const kids = Array.from(aside.children).filter((el) => el.nodeType === 1);
    const S = scrollY;
    const line = Math.round(innerHeight * 0.3);
    const stickyTop = parseFloat(getComputedStyle(aside).top) || 0;
    const textColumn = main.closest('.text-column');
    const columnTop = textColumn.getBoundingClientRect().top + S;
    const viewH = aside.clientHeight;
    const reelH = Math.max(...kids.map((k) => k.offsetTop + k.offsetHeight));
    const asideTopAt = (s) => Math.max(stickyTop, columnTop - s);
    // One keyframe per section: its label meets the reading line as the section's heading does. Inside a section
    // the column runs at one steady rate, the section's figures over its text, like gears of a fixed ratio.
    const raw = [[0, 0]];
    kids.forEach((k) => {
      if (!k.classList.contains('watr-reel-label')) return;
      const anchor = main.querySelector(k.dataset.section);
      if (!anchor) return;
      const s = anchor.getBoundingClientRect().top + S - line;
      raw.push([s, asideTopAt(s) + k.offsetTop - line]);
    });
    // A section with no figures that follows one with figures: by its heading, the last of the previous section's
    // figures has reached the reading line, so that section's figures are not spread over text that isn't theirs.
    const labelled = new Set(labels.map((l) => l.dataset.section));
    let lastGroup = null;
    Array.from(main.querySelectorAll(':scope > section')).forEach((section) => {
      const id = section.id ? `#${section.id}` : '';
      if (labelled.has(id)) {
        const label = labels.find((l) => l.dataset.section === id);
        let g = label.nextElementSibling;
        lastGroup = null;
        while (g && !g.classList.contains('watr-reel-label')) { lastGroup = g; g = g.nextElementSibling; }
        return;
      }
      if (!lastGroup) return;
      const s = section.getBoundingClientRect().top + S - line;
      raw.push([s, asideTopAt(s) + lastGroup.offsetTop - line]);
      lastGroup = null;
    });
    // Let the reel run past its last figure, so the last groups can still reach the reading line.
    const reelMax = Math.max(0, reelH - viewH, ...raw.map(([, r]) => r));
    const end = textColumn.getBoundingClientRect().bottom + S - stickyTop - viewH;
    raw.push([Math.max(end, 1), reelMax]);
    raw.sort((a, b) => a[0] - b[0]);
    keys = [];
    raw.forEach(([s, r0]) => {
      const last = keys[keys.length - 1];
      const r = Math.min(reelMax, Math.max(last ? last[1] : 0, r0));
      if (last && s <= last[0] + 1) { last[1] = Math.max(last[1], r); return; }
      keys.push([s, r]);
    });
    // Smooth gear changes: a monotone cubic through the keyframes (Fritsch-Carlson), so the right column's speed
    // eases from one section's rate to the next without overshooting or running backwards.
    const n = keys.length;
    slopes = new Array(n).fill(0);
    if (n < 2) return;
    const h = [];
    const d = [];
    for (let i = 0; i < n - 1; i++) {
      h[i] = keys[i + 1][0] - keys[i][0];
      d[i] = (keys[i + 1][1] - keys[i][1]) / h[i];
    }
    slopes[0] = d[0];
    slopes[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] <= 0 || d[i] <= 0) continue;
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      slopes[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  };

  const exact = (S) => {
    const n = keys.length;
    if (n < 2 || S <= keys[0][0]) return keys[0][1];
    if (S >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0;
    while (i < n - 2 && S > keys[i + 1][0]) i++;
    const [x0, y0] = keys[i];
    const [x1, y1] = keys[i + 1];
    const span = x1 - x0;
    const t = (S - x0) / span;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * span * slopes[i]
      + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * span * slopes[i + 1];
  };

  const applyGear = () => {
    const r = exact(Math.max(0, scrollY));
    aside.style.setProperty('--watr-reel', r.toFixed(1));
  };

  // Follow --------------------------------------------------------------------------------------------------------
  const paragraphs = Array.from(main.querySelectorAll('p[id]'));
  let current = [];
  const follow = () => {
    const kids = groups();
    const line = innerHeight * 0.35;
    let at = -1;
    paragraphs.forEach((p, k) => { if (p.getBoundingClientRect().top <= line) at = k; });
    const covering = (k) => kids.filter((g) => k >= 0 && ids(g).includes(`#${paragraphs[k].id}`));
    let hits = at < 0 ? kids.filter((g) => ids(g).includes('#summary')) : covering(at);
    for (let k = at - 1; !hits.length && k >= 0; k--) hits = covering(k);
    if (!hits.length) hits = kids.filter((g) => ids(g).includes('#summary'));
    const same = hits.length === current.length && hits.every((g) => current.includes(g));
    if (same) return;
    current = hits;
    kids.forEach((g) => {
      const on = hits.includes(g);
      g.classList.toggle('is-current', on);
      if (!on) g.querySelectorAll('video').forEach((v) => v.pause());
    });
  };
  const clearFollow = () => {
    current = [];
    groups().forEach((g) => g.classList.remove('is-current'));
  };

  // Scheduling ----------------------------------------------------------------------------------------------------
  function schedule(layoutChanged = false) {
    if (layoutChanged === true) relayout = true;
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (!desktop.matches) { removeLabels(); clearFollow(); relayout = true; return; }
      if (mode === 'gear') {
        if (relayout) { computeKeys(); relayout = false; }
        applyGear();
      }
      if (mode === 'follow') follow();
    });
  }
  const layoutChanged = () => schedule(true);

  addEventListener('scroll', () => schedule(), { passive: true });
  addEventListener('resize', layoutChanged, { passive: true });
  addEventListener('load', layoutChanged);
  if (desktop.addEventListener) desktop.addEventListener('change', layoutChanged); else desktop.addListener(layoutChanged);
  document.addEventListener('portfolio-fullscreen-restored', layoutChanged);
  if ('ResizeObserver' in window && mode === 'gear') {
    const ro = new ResizeObserver(layoutChanged);
    ro.observe(main);
    groups().forEach((g) => ro.observe(g));
  }
  document.fonts?.ready?.then(layoutChanged);
  schedule(true);

  // A small switcher while trying the layouts (only when ?layout= is in the address).
  if (asked) {
    const nav = document.createElement('div');
    nav.className = 'watr-layout-switch';
    nav.setAttribute('role', 'navigation');
    nav.setAttribute('aria-label', 'Layout experiments');
    MODES.forEach((m) => {
      const a = document.createElement('a');
      const url = new URL(location.href);
      url.searchParams.set('layout', m);
      a.href = url.pathname + url.search;
      a.textContent = m;
      if (m === mode) a.setAttribute('aria-current', 'true');
      nav.append(a);
    });
    body.append(nav);
  }
})();

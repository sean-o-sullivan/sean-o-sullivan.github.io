// Watr: the search, as a map. Scrolling through the section replays the search at the pace it happened: the
// path draws itself, each push and node appears when it happened, and a dot walks the path while the strip below
// keeps the date. The stage holds still in the middle of the screen while it plays; on a phone the map keeps its
// full width and the view follows the dot down it. With reduced motion (or no JS) the whole map shows at once.
// Hover or focus anything for the why.
(() => {
  const sec = document.getElementById('watr-map');
  if (!sec) return;
  const data = JSON.parse(sec.querySelector('.wm-data').textContent);
  const END = data.end;
  const events = data.events;
  const track = sec.querySelector('.wm-track');
  const stage = sec.querySelector('.wm-stage');
  const win = sec.querySelector('.wm-window');
  const tip = sec.querySelector('.wm-tip');
  const dateEl = sec.querySelector('.wm-date');
  const eventEl = sec.querySelector('.wm-event');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', 'July', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
  const DAY0 = Date.UTC(2026, 7, 11);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

  const maps = Array.from(sec.querySelectorAll('.wm-svg')).map((svg) => ({
    svg,
    tall: svg.classList.contains('wm-svg--tall'),
    segs: Array.from(svg.querySelectorAll('.wm-seg')).map((p) => ({ p, t0: +p.dataset.t0, t1: +p.dataset.t1, len: 0 })),
    spurs: Array.from(svg.querySelectorAll('.wm-spur')).map((p) => ({ p, t0: +p.dataset.t0, t1: +p.dataset.t1 })),
    timed: Array.from(svg.querySelectorAll('[data-t]')).map((el) => ({ el, t: +el.dataset.t })),
    cursor: svg.querySelector('.wm-cursor'),
    start: (() => { const c = svg.querySelector('.wm-ndot'); return c ? [+c.getAttribute('cx'), +c.getAttribute('cy')] : [0, 0]; })(),
  }));
  const strips = Array.from(sec.querySelectorAll('.wm-strip')).map((svg) => ({
    x0: +svg.dataset.x0, x1: +svg.dataset.x1, line: svg.querySelector('.wm-scursor'),
  }));

  const visible = (el) => el.getClientRects().length > 0;
  const lengthOf = (s) => {
    if (!s.len) { try { s.len = s.p.getTotalLength(); } catch (e) { s.len = 0; } }
    return s.len;
  };

  const label = (t) => {
    const d = new Date(DAY0 + t * 86400000);
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  };

  // Where the stage sits, and on a phone how much of the map the window shows. The stage is centred in the
  // viewport; on a phone the map keeps its full width and the window follows the dot down it.
  const view = { tall: false, scale: 1, winH: 0, mapH: 0, pan: null };
  const setPan = (m, y) => {
    if (view.pan === y) return;
    view.pan = y;
    m.svg.style.transform = y ? `translate3d(0, ${y.toFixed(1)}px, 0)` : '';
    // Fade the map out under the held column names once it has moved up under them, and at the bottom edge
    // while there's more below.
    const k = clamp(-y / 24);
    win.style.setProperty('--wm-fz', `${(28 * k).toFixed(1)}px`);
    win.style.setProperty('--wm-ft', `${(46 * k).toFixed(1)}px`);
    win.style.setProperty('--wm-fb', `${clamp(y - (view.winH - view.mapH), 0, 24).toFixed(1)}px`);
  };
  const layout = () => {
    const tallMap = maps.find((m) => m.tall);
    win.style.height = '';
    if (tallMap) { tallMap.svg.style.transform = ''; view.pan = null; }
    ['--wm-fz', '--wm-ft', '--wm-fb'].forEach((v) => win.style.removeProperty(v));
    if (!sec.classList.contains('is-replay')) { stage.style.top = ''; return; }
    const vh = document.documentElement.clientHeight || innerHeight;
    view.tall = !!tallMap && visible(tallMap.svg);
    if (view.tall) {
      const box = tallMap.svg.getBoundingClientRect();
      view.scale = box.width / tallMap.svg.viewBox.baseVal.width;
      view.mapH = box.height;
      const rest = stage.offsetHeight - win.offsetHeight;
      view.winH = Math.round(Math.max(220, Math.min(view.mapH, vh - 20 - rest)));
      win.style.height = `${view.winH}px`;
    }
    // Centre what you see: the wide map has a little air above its column names that the strip lacks below.
    let lift = 0;
    if (!view.tall) {
      const wide = maps.find((m) => !m.tall && visible(m.svg));
      if (wide) lift = (8 + 20 * (wide.svg.getBoundingClientRect().width / wide.svg.viewBox.baseVal.width) - 3) / 2;
    }
    stage.style.top = `${Math.max(view.tall ? 10 : 24, Math.round((vh - stage.offsetHeight) / 2 - lift))}px`;
    maps.forEach((m) => m.segs.forEach((s) => { s.len = 0; }));
  };

  let shownEvent = -1;
  const draw = (t) => {
    maps.forEach((m) => {
      if (!visible(m.svg)) return;
      let at = null;
      m.segs.forEach((s) => {
        const f = clamp((t - s.t0) / Math.max(1e-6, s.t1 - s.t0));
        s.p.style.strokeDashoffset = String(1 - f);
        if (f > 0) {
          const len = lengthOf(s);
          if (len) { const q = s.p.getPointAtLength(len * f); at = [q.x, q.y]; }
        }
      });
      m.spurs.forEach((s) => { s.p.style.strokeDashoffset = String(1 - clamp((t - s.t0) / Math.max(1e-6, s.t1 - s.t0))); });
      m.timed.forEach((x) => x.el.classList.toggle('is-on', t >= x.t - 1e-6));
      const [cx, cy] = at || m.start;
      m.cursor.setAttribute('cx', cx.toFixed(1));
      m.cursor.setAttribute('cy', cy.toFixed(1));
      if (m.tall && view.tall) {
        const lo = Math.min(0, view.winH - view.mapH);
        setPan(m, Math.round(clamp(view.winH * 0.45 - cy * view.scale, lo, 0) * 2) / 2);
      }
    });
    strips.forEach((s) => {
      const x = s.x0 + (s.x1 - s.x0) * clamp(t / END);
      s.line.setAttribute('x1', x.toFixed(1));
      s.line.setAttribute('x2', x.toFixed(1));
    });
    dateEl.textContent = label(t);
    let k = 0;
    for (let i = 0; i < events.length; i++) if (events[i][0] <= t + 1e-6) k = i;
    if (k !== shownEvent) { shownEvent = k; eventEl.textContent = events[k][1]; }
  };

  const showAll = () => {
    sec.classList.remove('is-replay');
    layout();
    maps.forEach((m) => {
      m.segs.forEach((s) => { s.p.style.strokeDashoffset = '0'; });
      m.spurs.forEach((s) => { s.p.style.strokeDashoffset = '0'; });
      m.timed.forEach((x) => x.el.classList.add('is-on'));
    });
  };

  // Scroll position -> time. The stage sticks while the track scrolls past; the last tenth holds the end.
  const timeNow = () => {
    const r = track.getBoundingClientRect();
    const top = parseFloat(getComputedStyle(stage).top) || 0;
    const span = Math.max(1, r.height - stage.offsetHeight);
    const p = clamp((top - r.top) / span);
    return END * clamp(p / 0.9);
  };

  let queued = false;
  const frame = () => {
    queued = false;
    if (sec.classList.contains('is-replay')) draw(timeNow());
  };
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };

  const setMode = () => {
    if (reduce.matches) { showAll(); return; }
    sec.classList.add('is-replay');
    layout();
    schedule();
  };
  setMode();
  if (reduce.addEventListener) reduce.addEventListener('change', setMode);
  addEventListener('scroll', schedule, { passive: true });
  let sized = 0;
  const relayout = () => { sized = 0; layout(); schedule(); };
  addEventListener('resize', () => { if (!sized) sized = requestAnimationFrame(relayout); }, { passive: true });
  // A longer caption or a late font can change the stage's height; keep it centred.
  if (window.ResizeObserver) {
    const clockEl = sec.querySelector('.wm-clock');
    let lastH = -1;
    new ResizeObserver(() => {
      const h = clockEl.offsetHeight;
      if (lastH >= 0 && Math.abs(h - lastH) > 1 && sec.classList.contains('is-replay') && !sized) sized = requestAnimationFrame(relayout);
      lastH = h;
    }).observe(clockEl);
  }

  // Tooltips: hover or focus anything with a reason behind it.
  const place = (el) => {
    const box = el.getBoundingClientRect();
    const host = stage.getBoundingClientRect();
    tip.hidden = false;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let x = box.left - host.left + box.width / 2 - w / 2;
    let y = box.top - host.top - h - 10;
    if (y < 0) y = box.bottom - host.top + 10;
    x = clamp(x, 0, host.width - w);
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  };
  const open = (el) => {
    if (sec.classList.contains('is-replay') && el.hasAttribute('data-t') && !el.classList.contains('is-on')) return;
    tip.textContent = el.dataset.tip + (el.dataset.go ? ' (Click to read it.)' : '');
    place(el);
  };
  const close = () => { tip.hidden = true; };
  sec.querySelectorAll('[data-tip]').forEach((el) => {
    el.addEventListener('pointerenter', () => open(el));
    el.addEventListener('pointerleave', close);
    el.addEventListener('focus', () => open(el));
    el.addEventListener('blur', close);
  });
  addEventListener('scroll', close, { passive: true });

  // The map is also a way into the story: a place on it jumps to the paragraph that tells it.
  const go = (el) => {
    const target = document.querySelector(el.dataset.go);
    if (!target) return;
    close();
    target.scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth', block: 'center' });
    target.classList.remove('wm-flash');
    void target.offsetWidth;
    target.classList.add('wm-flash');
  };
  sec.querySelectorAll('[data-go]').forEach((el) => {
    el.addEventListener('click', () => go(el));
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(el); } });
  });
})();

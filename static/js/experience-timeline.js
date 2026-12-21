// experience-timeline.js
//
// The Experience list as a timeline, drawn the way home-timeline.js draws the
// Other column: a line down the left with a dot level with each date, and an
// arm for each role that ran over more than a month, forking out of the line
// at the month it began and rejoining it at the entry's dot. Entries sit
// apart by the months between them: in proportion on wide screens, squashed
// on phones, the way the columns are. home-timeline.js moves the arms, so they
// draw themselves in and pulse as the columns' do; without it they stand still.
(() => {
  const list = document.querySelector('.experience-list');
  if (!list) return;
  const entries = [...list.querySelectorAll(':scope > .experience-entry')];
  if (!entries.length) return;

  const PX_PER_MONTH = 10;  // wide screens: room a month takes between entries
  const PHONE_ROOM = 110;   // phones: most room a gap takes, px, never reached
  const PHONE_MONTHS = 10;  // phones: months to cover about two thirds of it
  const LANE_IN = 10;       // first lane, from the line's centre (clears the dot)
  const LANE_PITCH = 7;     // room between two lanes, px
  const MIN_ARM = 30;       // shortest arm drawn, px
  const phone = matchMedia('(max-width: 720px)');

  const monthOf = (s) => {
    const [y, m] = s.split('-').map(Number);
    return y * 12 + (m - 1);
  };
  const items = entries.map((el) => {
    const time = el.querySelector(':scope > time');
    return {
      el,
      time,
      close: monthOf(time.getAttribute('datetime')),
      start: time.dataset.start ? monthOf(time.dataset.start) : null,
    };
  });

  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (name, attrs = {}) => {
    const el = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  let svg = null;
  let marks = [];

  const roomFor = (months) => (phone.matches
    ? PHONE_ROOM * (1 - Math.exp(-months / PHONE_MONTHS))
    : months * PX_PER_MONTH);

  const layout = () => {
    if (svg) svg.remove();
    marks.forEach((mark) => mark.remove());
    marks = [];
    list.style.paddingBottom = '';
    for (const it of items) it.el.style.marginTop = '';

    // Space the entries: the natural gap between two dates, or the room the
    // months between them call for, whichever is more.
    const tops = items.map((it) => it.el.offsetTop);
    const base = items.map((it) => parseFloat(getComputedStyle(it.el).marginTop) || 0);
    for (let i = 1; i < items.length; i += 1) {
      const natural = tops[i] - tops[i - 1];
      const wanted = roomFor(items[i - 1].close - items[i].close);
      if (wanted > natural) items[i].el.style.marginTop = `${base[i] + wanted - natural}px`;
    }

    const box = list.getBoundingClientRect();
    const body0 = items[0].el.querySelector('.experience-body').getBoundingClientRect();
    const xL = body0.left - box.left + 1;
    const textLeft = xL - 1 + (parseFloat(getComputedStyle(items[0].el.querySelector('.experience-body')).paddingLeft) || 39);
    for (const it of items) {
      const r = it.time.getBoundingClientRect();
      it.y = (r.top + r.bottom) / 2 - box.top;
    }

    // Where a month falls: at its dot, between the dots either side, or below
    // the oldest dot at the same rate the gaps use.
    const byMonth = new Map();
    for (const it of items) {
      const b = byMonth.get(it.close) || { top: Infinity, bot: -Infinity };
      b.top = Math.min(b.top, it.y);
      b.bot = Math.max(b.bot, it.y);
      byMonth.set(it.close, b);
    }
    const months = [...byMonth.keys()].sort((p, q) => p - q);
    const oldest = months[0];
    const yAt = (m) => {
      if (byMonth.has(m)) return byMonth.get(m).bot;
      if (m < oldest) return byMonth.get(oldest).bot + Math.max(MIN_ARM, roomFor(oldest - m));
      const hi = months.find((k) => k > m);
      if (hi === undefined) return byMonth.get(months[months.length - 1]).top;
      const lo = months[months.indexOf(hi) - 1];
      const ylo = byMonth.get(lo).top;
      return ylo + ((m - lo) / (hi - lo)) * (byMonth.get(hi).bot - ylo);
    };

    const arms = [];
    for (const it of items) {
      if (it.start === null || it.start >= it.close) continue;
      const yLow = Math.max(yAt(it.start), it.y + MIN_ARM);
      arms.push({ it, yClose: it.y, yLow, len: yLow - it.y });
    }
    // Lanes: oldest start first, each into the first lane free by then; the
    // lane with the longest arm goes outermost.
    arms.sort((p, q) => q.yLow - p.yLow);
    const laneTop = [];
    const laneArms = [];
    for (const arm of arms) {
      let k = laneTop.findIndex((top) => arm.yLow <= top - 22);
      if (k === -1) {
        k = laneTop.length;
        laneTop.push(0);
        laneArms.push([]);
      }
      laneTop[k] = arm.yClose;
      laneArms[k].push(arm);
      arm.lane = k;
    }
    const order = laneArms.map((as, k) => [k, Math.max(...as.map((a) => a.len))]).sort((p, q) => p[1] - q[1]);
    const place = new Map(order.map(([k], i) => [k, i]));

    const lastDot = items[items.length - 1].y;
    const end = Math.max(lastDot, ...arms.map((a) => a.yLow)) + 18;
    svg = svgEl('svg', { class: 'arms experience-arms', 'aria-hidden': 'true', focusable: 'false' });
    svg.style.width = `${Math.ceil(textLeft + 4)}px`;
    svg.style.height = `${Math.ceil(Math.max(box.height, end + 4))}px`;
    const grad = svgEl('linearGradient', { id: 'experience-fade', gradientUnits: 'userSpaceOnUse', x1: 0, y1: end - 26, x2: 0, y2: end });
    grad.append(svgEl('stop', { offset: 0, 'stop-color': 'currentColor' }),
      svgEl('stop', { offset: 1, 'stop-color': 'currentColor', 'stop-opacity': 0 }));
    svg.append(grad);
    svg.append(svgEl('line', {
      class: 'arm-line', x1: xL, x2: xL, y1: items[0].y, y2: end, 'stroke-width': 2, stroke: 'url(#experience-fade)',
    }));
    for (const arm of arms) {
      const x = xL + LANE_IN + place.get(arm.lane) * LANE_PITCH;
      const { yClose, yLow } = arm;
      const b = Math.min(8, x - xL - 2, arm.len / 2 - 1);
      const route = `M ${xL} ${yLow} L ${x - b} ${yLow} A ${b} ${b} 0 0 0 ${x} ${yLow - b} `
        + `L ${x} ${yClose + b} A ${b} ${b} 0 0 0 ${x - b} ${yClose} L ${xL} ${yClose}`;
      const g = svgEl('g', { class: 'arm' });
      // The arm shows through a window that opens as its first dot runs up it.
      const id = `experience-clip-${arms.indexOf(arm)}`;
      const clip = svgEl('clipPath', { id });
      const shown = svgEl('rect', { x: 0, y: yLow + 20, width: textLeft + 20, height: 0 });
      clip.append(shown);
      const reveal = (y) => {
        shown.setAttribute('y', y);
        shown.setAttribute('height', Math.max(0, yLow + 20 - y));
      };
      const drawn = svgEl('g', { 'clip-path': `url(#${id})` });
      drawn.append(svgEl('path', { class: 'arm-path', d: route, stroke: 'currentColor' }));
      const track = svgEl('path', { d: route, fill: 'none', stroke: 'none' });
      const runner = svgEl('circle', { class: 'arm-runner', r: 3.5, cx: xL, cy: yLow, opacity: 0 });
      g.append(clip, drawn, track, runner);
      svg.append(g);
      arm.it.arm = g;

      // A box over the whole arm, to know when any of it is in view.
      const mark = document.createElement('span');
      mark.className = 'arm-mark';
      mark.style.top = `${yClose}px`;
      mark.style.height = `${yLow - yClose}px`;
      mark.style.left = `${x}px`;
      marks.push(mark);
      const name = arm.it.el.querySelector('.experience-head a').getAttribute('href');
      Object.assign(arm, { key: `experience ${name}`, g, track, runner, reveal, mark });
    }
    for (const it of items) {
      it.dot = svgEl('circle', { class: 'arm-dot', cx: xL, cy: it.y, r: 6 });
      svg.append(it.dot);
    }

    list.prepend(svg);
    list.append(...marks);
    if (window.homeTimeline) {
      window.homeTimeline.adopt(arms.map(({ key, g, track, runner, reveal, mark, yLow, yClose, it }) => (
        { key, g, track, runner, reveal, mark, xL, yLow, yClose, dot: it.dot })));
    } else {
      arms.forEach((arm) => arm.reveal(arm.yClose - 20));
    }
    list.style.paddingBottom = `${Math.max(0, end - box.height + 8)}px`;
  };

  // Light an entry's arm while the entry is hovered or focused.
  for (const it of items) {
    const hot = (value) => { if (it.arm) it.arm.classList.toggle('is-hot', value); };
    it.el.addEventListener('mouseenter', () => hot(true));
    it.el.addEventListener('mouseleave', () => hot(false));
    it.el.addEventListener('focusin', () => hot(true));
    it.el.addEventListener('focusout', () => hot(false));
  }

  let queued = 0;
  const relayout = () => {
    cancelAnimationFrame(queued);
    queued = requestAnimationFrame(layout);
  };
  layout();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
  addEventListener('load', relayout);
  let width = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === width) return;  // a phone's toolbar showing or hiding
    width = innerWidth;
    relayout();
  });
})();

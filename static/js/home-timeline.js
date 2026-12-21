// home-timeline.js
//
// The homepage's three columns as one timeline. Each entry sits at the month it
// shipped, its <time datetime>. data-start on the <time> is the month it began,
// or "from/to" when only the window is known; data-quiet lists stretches it
// sat untouched, as "from/to" pairs. This script:
//   - makes the whole entry open its writeup;
//   - lays the columns on one time axis while they sit side by side: a month
//     never takes less than PX_PER_MONTH, and grows only where entries need
//     the room; Other follows the axis where the gallery leaves it room;
//   - draws each start as an arm off the column's line, joining it again at
//     the entry's dot; a start known only to a window forks out at the
//     window's middle month, the one its "~" names; a quiet stretch is dashed; the first time an arm comes into view a dot
//     runs up it and lands;
//   - while the page is scrolled, sends dots along the arms in view, so the
//     work has a pulse that answers the reader and goes still when they stop;
//   - names where an arm began while the arm or its entry is hovered or
//     focused ("~" before a month for a start known only to a window), and
//     goes there on a click.
// The Experience list below the columns (experience-timeline.js) draws its own
// arms and hands them over through window.homeTimeline.adopt, so they run in
// and pulse by this same code.
// Nothing moves with reduced motion, and only arms in view move.
(() => {
  const section = document.querySelector('.projects-section');
  if (!section) return;
  const otherCol = document.querySelector('.other-work');
  const gallery = document.querySelector('.work-gallery');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const PX_PER_MONTH = 30;  // least height a month takes on the axis
  const LANE_IN = 10;       // first lane, from the line's centre (clears the dot)
  const LANE_PITCH = 7;     // most room between two lanes, px
  const LANE_OUT = 6;       // least room between the last lane and the pictures, px
  const MIN_ARM = 30;       // shortest arm drawn, px
  // Stacked (phones), a start older than a column's oldest entry hangs below
  // it. The first months take about 9 px each, and the rest squash, so a
  // start years back (Sparky's, 2019) ends within TAIL px instead of running
  // on down the page.
  const TAIL = 160;         // px, never reached
  const TAIL_MONTHS = 18;   // months to cover about two thirds of it
  const tail = (months) => TAIL * (1 - Math.exp(-months / TAIL_MONTHS));

  // ------------------------------------------------- one target per entry
  document.addEventListener('click', (event) => {
    if (event.button !== 0) return;
    const entry = event.target.closest('.project-entry');
    if (!entry || event.target.closest('a, button')) return;
    const link = entry.querySelector(':scope > p a');
    if (!link || String(getSelection())) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.metaKey || event.ctrlKey) window.open(link.href, '_blank', 'noopener');
    else link.click();
  }, true);

  // ----------------------------------------------------------------- dates
  const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
    'September', 'October', 'November', 'December'];
  const monthOf = (s) => {
    const [y, m] = String(s).split('-').map(Number);
    return y * 12 + m - 1;
  };
  const span = (s) => {
    const [a, b = a] = s.split('/');
    return [monthOf(a), monthOf(b)];
  };
  const year = (m) => Math.floor(m / 12);
  const short = (m) => `${(m % 12) + 1} '${String(year(m)).slice(2)}`;
  const spoken = (m) => `${MONTH_NAMES[m % 12]} ${year(m)}`;
  const wholeYear = ([a, b]) => a % 12 === 0 && b === a + 11;
  // A start known only to a window is named by the month in its middle, "~" before it.
  const around = ([a, b]) => Math.floor((a + b) / 2);
  const startText = (s) => (s[0] === s[1] ? short(s[0]) : wholeYear(s) ? String(year(s[0])) : `~${short(around(s))}`);
  const begunText = (s) => (s[0] === s[1] ? `begun ${spoken(s[0])}`
    : wholeYear(s) ? `begun in ${year(s[0])}` : `begun around ${spoken(around(s))}`);

  // Every dated entry: the two timelines', Other's links and Thingiverse.
  const dated = [...document.querySelectorAll('.project-list > .project-entry, .other-software-entry, .other-work-entry')]
    .map((el) => {
      const time = el.querySelector(':scope > time');
      const link = el.querySelector(':scope > p a');
      if (!time || !link) return null;
      const start = time.dataset.start ? span(time.dataset.start) : null;
      return {
        el,
        time,
        name: link.textContent.trim(),
        key: link.getAttribute('href'),
        m: monthOf(time.getAttribute('datetime')),
        // Pinned (an ongoing entry, e.g. the Logbook): off the axis, but its arm still runs from its start.
        pinned: time.hasAttribute('data-pinned'),
        start: start && start.every(Number.isFinite) ? start : null,
        quiet: (time.dataset.quiet || '').split(/\s+/).filter(Boolean).map(span),
      };
    })
    .filter((x) => x && Number.isFinite(x.m));
  const entryOf = new Map(dated.map((x) => [x.el, x]));

  // When each began, for screen readers and as the date's tooltip.
  for (const x of dated) {
    if (!x.start) continue;
    const sr = document.createElement('span');
    sr.className = 'timeline-sr';
    sr.textContent = `, ${begunText(x.start)}`;
    x.time.append(sr);
    x.time.title = `${startText(x.start)} to ${short(x.m)}`;
  }

  // ------------------------------------------------------------- the axis
  let axisTops = null;   // month -> page y of that month's entries, while the axis is laid out

  const clearAxis = () => {
    axisTops = null;
    document.querySelectorAll('[data-axis]').forEach((el) => {
      el.style.paddingTop = '';
      el.style.minHeight = '';
      delete el.dataset.axis;
    });
  };

  const sideBySide = () => {
    const p = document.querySelector('.project-column .project-entry');
    const t = document.querySelector('.tooling-column .project-entry');
    if (!p || !t || !otherCol) return false;
    const a = p.getBoundingClientRect();
    const b = t.getBoundingClientRect();
    return Math.abs(a.top - b.top) <= 40 && b.left > a.right;
  };

  // A month's place on the axis, between the months that have entries.
  const axisAt = (m) => {
    const ks = [...axisTops.keys()].sort((p, q) => p - q);
    if (m <= ks[0]) return axisTops.get(ks[0]) + (ks[0] - m) * PX_PER_MONTH;
    if (m >= ks[ks.length - 1]) return axisTops.get(ks[ks.length - 1]) - (m - ks[ks.length - 1]) * PX_PER_MONTH;
    const hi = ks.find((k) => k >= m);
    if (hi === m) return axisTops.get(m);
    const lo = ks[ks.indexOf(hi) - 1];
    return axisTops.get(lo) + ((m - lo) / (hi - lo)) * (axisTops.get(hi) - axisTops.get(lo));
  };

  const layAxis = () => {
    const projects = [...document.querySelectorAll('.project-column .project-list > .project-entry')];
    const tooling = [...document.querySelectorAll('.tooling-column .project-list > .project-entry')];
    const other = [...otherCol.children].filter((el) => entryOf.has(el) || el === gallery);
    const cols = [projects, tooling, other].map((items, c) => items.map((el) => {
      const r = el.getBoundingClientRect();
      const x = entryOf.get(el);
      return { el, c, m: x && !x.pinned ? x.m : null, top: r.top + scrollY, h: r.height };
    }));

    const placed = new Map();
    const tops = new Map();
    const next = [0, 0, 0];
    // Where column c's next entry would start if it simply followed the last one placed.
    const follow = (c) => {
      const i = next[c];
      const it = cols[c][i];
      if (i === 0) return it.top;
      const prev = cols[c][i - 1];
      return placed.get(prev.el) + prev.h + (it.top - (prev.top + prev.h));
    };
    // The gallery and pinned entries have no place on the axis: they follow whatever is above them.
    const placeUndated = (c) => {
      while (cols[c][next[c]] && cols[c][next[c]].m === null) {
        placed.set(cols[c][next[c]].el, follow(c));
        next[c] += 1;
      }
    };
    [0, 1, 2].forEach(placeUndated);

    const months = [...new Set(cols.flat().filter((x) => x.m !== null).map((x) => x.m))].sort((p, q) => q - p);
    let prevTop = null;
    let prevM = null;
    for (const m of months) {
      const here = [0, 1, 2].filter((c) => cols[c][next[c]]?.m === m);
      // Projects and Tooling hold the axis; Other follows it where it can.
      const timelines = here.filter((c) => c < 2);
      const need = timelines.length ? Math.max(...timelines.map(follow)) : -Infinity;
      let top = prevTop === null ? need : Math.max(prevTop + PX_PER_MONTH * (prevM - m), need);
      if (top === -Infinity) top = Math.max(...here.map(follow));
      tops.set(m, top);
      for (const c of here) {
        let first = true;
        while (cols[c][next[c]]?.m === m) {
          placed.set(cols[c][next[c]].el, first ? Math.max(top, follow(c)) : follow(c));
          next[c] += 1;
          first = false;
        }
        placeUndated(c);
      }
      prevTop = top;
      prevM = m;
    }
    axisTops = tops;

    // Spacing goes in as padding, not margin: a margin here would merge with
    // the heading's or the gallery's and vanish.
    const pad = new Map();
    for (const col of cols) {
      col.forEach((it, i) => {
        const prev = col[i - 1];
        const gap = i === 0 ? 0 : it.top - (prev.top + prev.h);
        const extra = i === 0
          ? placed.get(it.el) - it.top
          : placed.get(it.el) - (placed.get(prev.el) + prev.h + gap);
        if (extra < 0.5) return;
        if (i > 0 && it.c < 2) {
          // Lengthen the entry above, so its line runs on to the next dot.
          const prevBoxTop = placed.get(prev.el) - (pad.get(prev.el) || 0);
          prev.el.style.minHeight = `${placed.get(it.el) - gap - prevBoxTop}px`;
          prev.el.dataset.axis = '1';
        } else {
          it.el.style.paddingTop = `${extra}px`;
          it.el.dataset.axis = '1';
          pad.set(it.el, extra);
        }
      });
    }
  };

  // ------------------------------------------------------------- the arms
  const SVG = 'http://www.w3.org/2000/svg';
  const svgEl = (name, attrs = {}) => {
    const el = document.createElementNS(SVG, name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  let overlays = [];
  let arms = [];
  let guests = [];            // the Experience list's arms, handed over by adopt
  const moving = () => arms.concat(guests);
  const played = new Set();   // arms that have landed; they stay drawn through relayouts
  let observer = null;
  let ready = false;          // no arm runs before the page has settled
  let armId = 0;
  const armByEntry = new Map();

  const rateOf = (key) => 0.25 + 0.5 * hash01(key);   // dots a second at full stir: each arm its own
  // The entry's dot swells as a dot lands in it; a pulse's landing only nods.
  const landOn = (target) => (soft) => {
    if (!target) return;
    const cls = soft ? 'arm-ping' : 'arm-landed';
    target.classList.remove(cls);
    void target.getBoundingClientRect();
    target.classList.add(cls);
    setTimeout(() => target.classList.remove(cls), 600);
  };

  // The three columns as the arms see them: where the line runs, where each
  // dot sits, and where the pictures or words begin.
  const columnsForArms = () => {
    const cols = [];
    for (const list of document.querySelectorAll('.project-column .project-list, .tooling-column .project-list')) {
      const entries = [...list.querySelectorAll(':scope > .project-entry')];
      if (!entries.length) continue;
      const box = list.getBoundingClientRect();
      const media0 = entries[0].querySelector('.project-media');
      const mbox = media0.getBoundingClientRect();
      const lineW = parseFloat(getComputedStyle(media0).borderLeftWidth) || 2;
      const dot = getComputedStyle(media0, '::before');
      const dotMid = (parseFloat(dot.top) || 0) + (parseFloat(dot.height) || 14) / 2;
      const pic = media0.querySelector('img, .project-placeholder');
      cols.push({
        host: list, box, lineW, dotMid, drawLine: false,
        xL: mbox.left - box.left + lineW / 2,
        picLeft: (pic ? pic.getBoundingClientRect().left : mbox.right) - box.left,
        items: entries.filter((el) => entryOf.has(el)).map((el) => {
          const media = el.querySelector('.project-media');
          const r = media.getBoundingClientRect();
          return { el, x: entryOf.get(el), media, y: r.top - box.top + dotMid, top: r.top - box.top, bottom: r.bottom - box.top };
        }),
      });
    }
    // Other has no line of its own; its dots sit level with the dates.
    const entries = otherCol ? [...otherCol.children].filter((el) => entryOf.has(el)) : [];
    if (entries.length) {
      const box = otherCol.getBoundingClientRect();
      const cell = (el) => el.querySelector('.other-work-link') || el.querySelector('.project-media');
      const c0 = cell(entries[0]);
      const c0box = c0.getBoundingClientRect();
      const items = entries.map((el) => {
        const r = entryOf.get(el).time.getBoundingClientRect();
        const er = el.getBoundingClientRect();
        return { el, x: entryOf.get(el), media: null, y: (r.top + r.bottom) / 2 - box.top, top: er.top - box.top, bottom: er.bottom - box.top };
      });
      const g = gallery && gallery.parentElement === otherCol ? gallery.getBoundingClientRect() : null;
      cols.push({
        host: otherCol, box, lineW: 2, dotMid: items[0].y - items[0].top, drawLine: true,
        xL: c0box.left - box.left + 1,
        picLeft: c0box.left - box.left + (parseFloat(getComputedStyle(c0).paddingLeft) || 0),
        items,
        gap: g ? { top: g.top - box.top, bottom: g.bottom - box.top } : null,
      });
    }
    return cols.filter((col) => col.items.length);
  };

  const layArms = (axis) => {
    clearArms();
    for (const col of columnsForArms()) {
      const { host, box, xL, picLeft, items, lineW } = col;

      // Where a month falls in this column. On the time axis, where the axis
      // puts it; otherwise between the dots of the months either side.
      const byMonth = new Map();
      for (const it of items) {
        const b = byMonth.get(it.x.m) || { top: Infinity, bot: -Infinity };
        b.top = Math.min(b.top, it.y);
        b.bot = Math.max(b.bot, it.y);
        byMonth.set(it.x.m, b);
      }
      const months = [...byMonth.keys()].sort((p, q) => p - q);
      const oldest = months[0];
      const yAt = (m) => {
        if (axis && axisTops) return axisAt(m) - (box.top + scrollY) + col.dotMid;
        if (byMonth.has(m)) return byMonth.get(m).bot;
        if (m < oldest) return byMonth.get(oldest).bot + tail(oldest - m);
        const hi = months.find((k) => k > m);
        if (hi === undefined) return byMonth.get(months[months.length - 1]).top;
        const lo = months[months.indexOf(hi) - 1];
        const ylo = byMonth.get(lo).top;
        return ylo + ((m - lo) / (hi - lo)) * (byMonth.get(hi).bot - ylo);
      };

      const list = [];
      for (const it of items) {
        if (!it.x.start) continue;
        const [early, late] = it.x.start;
        if (early >= it.x.m) continue;   // began and shipped in the same month: the dot says it all
        // Where it began: the start, or for a rough start the month its "~" tag names.
        const began = early === late ? early : around(it.x.start);
        // Where the axis squeezes months together, an arm still gets room for its two bends.
        const yLow = Math.max(yAt(began), it.y + MIN_ARM);
        const quiet = it.x.quiet.map(([a, b]) => [yAt(a), yAt(b)]);
        list.push({ it, yClose: it.y, yLow, quiet, len: yLow - it.y });
      }

      // Lanes: oldest start first, each into the first lane that is free by then.
      list.sort((p, q) => q.yLow - p.yLow);
      const laneTop = [];
      const laneArms = [];
      for (const arm of list) {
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
      // The lane with the longest arm goes outermost, so short arms nest inside long ones.
      const order = laneArms.map((as, k) => [k, Math.max(...as.map((a) => a.len))]).sort((p, q) => p[1] - q[1]);
      const place = new Map(order.map(([k], i) => [k, i]));
      const room = Math.max(0, picLeft - LANE_OUT - (xL + LANE_IN));
      const pitch = laneArms.length > 1 ? Math.min(LANE_PITCH, room / (laneArms.length - 1)) : 0;

      const lowest = Math.max(items[items.length - 1].bottom, ...list.map((a) => a.yLow + 30));
      const size = (svg) => {
        svg.style.width = `${Math.ceil(picLeft + 4)}px`;
        svg.style.height = `${Math.ceil(Math.max(box.height, lowest))}px`;
      };
      const svg = svgEl('svg', { class: 'arms', 'aria-hidden': 'true', focusable: 'false' });
      const hits = svgEl('svg', { class: 'arm-hits', 'aria-hidden': 'true', focusable: 'false' });
      size(svg);
      size(hits);
      host.prepend(svg);
      host.append(hits);
      overlays.push(svg, hits);

      const fade = (y0, y1) => {
        const id = `arm-fade-${armId += 1}`;
        const grad = svgEl('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: 0, y1: y0, x2: 0, y2: y1 });
        grad.append(svgEl('stop', { offset: 0, 'stop-color': 'currentColor' }),
          svgEl('stop', { offset: 1, 'stop-color': 'currentColor', 'stop-opacity': 0 }));
        svg.append(grad);
        return `url(#${id})`;
      };

      // Other has no line of its own: draw it, with a dot for each entry,
      // broken where the gallery sits.
      const dots = new Map();
      if (col.drawLine) {
        const first = items[0].y;
        const lastDot = items[items.length - 1].y;
        const end = Math.max(lastDot, ...list.map((a) => a.yLow)) + 18;
        const pieces = col.gap && col.gap.top > first && col.gap.bottom < end
          ? [[first, col.gap.top - 14], [col.gap.bottom + 14, end]]
          : [[first, end]];
        pieces.forEach(([y0, y1], i) => {
          const last = i === pieces.length - 1;
          svg.append(svgEl('line', {
            class: 'arm-line', x1: xL, x2: xL, y1: y0, y2: y1, 'stroke-width': lineW,
            stroke: last && y1 - y0 > 30 ? fade(y1 - 26, y1) : 'currentColor',
          }));
        });
        for (const it of items) {
          const dot = svgEl('circle', { class: 'arm-dot', cx: xL, cy: it.y, r: 6 });
          svg.append(dot);
          dots.set(it.el, dot);
        }
        host.style.paddingBottom = `${Math.max(0, end - box.height + 8)}px`;
      } else {
        // If an arm starts below the column's last entry, the line carries on down to it.
        const last = items[items.length - 1];
        const deepest = Math.max(...list.map((a) => a.yLow), 0);
        if (deepest > last.bottom - 20) {
          const end = deepest + 18;
          svg.append(svgEl('line', {
            class: 'arm-line', x1: xL, x2: xL, y1: last.bottom - 20, y2: end, stroke: fade(end - 26, end), 'stroke-width': lineW,
          }));
          last.media.classList.add('arm-continues');
          host.style.paddingBottom = `${Math.max(0, end - box.height + 8)}px`;
        }
      }

      for (const arm of list) {
        const id = armId += 1;
        const x = xL + LANE_IN + place.get(arm.lane) * pitch;
        const { yClose, yLow } = arm;
        // An elbow: straight out of the dot, a rounded corner, down the lane;
        // at the start the same, forking out of the line at the month it began.
        const b = Math.min(8, x - xL - 2, arm.len / 2 - 1);
        const route = `M ${xL} ${yLow} L ${x - b} ${yLow} A ${b} ${b} 0 0 0 ${x} ${yLow - b} `
          + `L ${x} ${yClose + b} A ${b} ${b} 0 0 0 ${x - b} ${yClose} L ${xL} ${yClose}`;

        const g = svgEl('g', { class: 'arm' });
        const clip = svgEl('clipPath', { id: `arm-clip-${id}` });
        const shown = svgEl('rect', { x: 0, y: yLow + 20, width: picLeft + 20, height: 0 });
        clip.append(shown);
        g.append(clip);
        const drawn = svgEl('g', { 'clip-path': `url(#arm-clip-${id})` });
        const stroke = 'currentColor';
        // Quiet stretches: the lane is dashed there.
        const quiet = arm.quiet
          .map(([lo, hi]) => [Math.min(lo, yLow - b), Math.max(hi, yClose + b)])
          .filter(([lo, hi]) => lo - hi > 6);
        if (quiet.length) {
          // The mask's own box defaults to 120% of the svg, which an arm below the list outruns.
          const area = { x: 0, y: yClose - 20, width: picLeft + 20, height: yLow - yClose + 40 };
          const mask = svgEl('mask', { id: `arm-mask-${id}`, maskUnits: 'userSpaceOnUse', ...area });
          mask.append(svgEl('rect', { ...area, fill: 'white' }));
          for (const [lo, hi] of quiet) {
            mask.append(svgEl('rect', { x: x - 3, y: hi, width: 6, height: lo - hi, fill: 'black' }));
            drawn.append(svgEl('line', { class: 'arm-quiet', x1: x, x2: x, y1: lo, y2: hi, stroke, 'stroke-dasharray': '1.5 4' }));
          }
          g.append(mask);
          drawn.prepend(svgEl('path', { class: 'arm-path', d: route, stroke, mask: `url(#arm-mask-${id})` }));
        } else {
          drawn.prepend(svgEl('path', { class: 'arm-path', d: route, stroke }));
        }
        // Where it began, shown while the arm is lit.
        const fork = svgEl('circle', { class: 'arm-fork', cx: xL, cy: yLow, r: 3 });
        const runner = svgEl('circle', { class: 'arm-runner', r: 3.5, cx: xL, cy: yLow, opacity: 0 });
        const track = svgEl('path', { d: route, fill: 'none', stroke: 'none' });
        g.append(drawn, fork, track, runner);
        svg.append(g);

        // A wider, invisible copy above the entries, to hover and click.
        const hit = svgEl('path', { class: 'arm-hit', d: route });
        hits.append(hit);

        const reveal = (y) => {
          shown.setAttribute('y', y);
          shown.setAttribute('height', Math.max(0, yLow + 20 - y));
        };
        const target = arm.it.media || dots.get(arm.it.el);
        const record = {
          key: arm.it.x.key, name: arm.it.x.name, began: startText(arm.it.x.start),
          host, x, xL, yLow, yClose, forkY: yLow,
          g, track, runner, reveal, visible: false, running: false, answerAt: 0,
          rate: rateOf(arm.it.x.key),
          land: landOn(target),
        };
        arms.push(record);
        armByEntry.set(arm.it.el, record);
        hit.addEventListener('pointerenter', (event) => { if (event.pointerType !== 'touch') setHot(record, true); });
        hit.addEventListener('pointerleave', (event) => { if (event.pointerType !== 'touch') setHot(record, false); });
        hit.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          goTo(record);
        });

        if (played.has(record.key) || reduceMotion.matches) {
          reveal(yClose - 20);
          played.add(record.key);
        }
        // A box over the whole arm, to know when any of it is in view.
        const mark = document.createElement('span');
        mark.className = 'arm-mark';
        mark.style.top = `${yClose}px`;
        mark.style.height = `${yLow - yClose}px`;
        mark.style.left = `${x}px`;
        host.append(mark);
        overlays.push(mark);
        record.mark = mark;
      }
    }
    watchArms();
  };

  // First sight: the arm draws itself as a dot runs up it and lands.
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const firstRun = (r, delay) => {
    played.add(r.key);
    setTimeout(() => {
      const len = r.track.getTotalLength();
      const duration = Math.min(2000, Math.max(650, 420 + len * 0.55));
      const t0 = performance.now();
      r.running = true;
      const step = (now) => {
        if (!r.runner.isConnected) return;
        const t = Math.min(1, (now - t0) / duration);
        const pt = r.track.getPointAtLength(ease(t) * len);
        r.runner.setAttribute('cx', pt.x);
        r.runner.setAttribute('cy', pt.y);
        // The dot fades in as it leaves the line; at the end it sinks into the entry's dot.
        const fadeIn = Math.min(1, t * 8);
        r.runner.setAttribute('opacity', String(fadeIn * (t > 0.94 ? (1 - t) / 0.06 : 1)));
        r.reveal(pt.y);
        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          r.reveal(r.yClose - 20);
          r.running = false;
          r.land(false);
        }
      };
      requestAnimationFrame(step);
    }, delay);
  };

  const watchArms = () => {
    observer = new IntersectionObserver((seen) => {
      let beat = 0;
      for (const e of seen) {
        const r = moving().find((a) => a.mark === e.target);
        if (!r) continue;
        r.visible = e.isIntersecting;
        if (e.isIntersecting && ready && !played.has(r.key) && !reduceMotion.matches) {
          firstRun(r, 110 * beat);
          beat += 1;
        }
      }
    }, { rootMargin: '0px 0px -8% 0px' });
    moving().forEach((r) => observer.observe(r.mark));
  };

  // ------------------------------------------------------------ the pulse
  // Scrolling stirs the arms. Each pixel scrolled raises a level that halves
  // every STIR_HALF ms. Each arm in view, once it has drawn itself, sends a dot
  // from where it began to where it shipped at its own rate times that level:
  // a flick sets off a scatter, a slow drift a few, stillness none. While the
  // page is still stirred, a landing is sometimes answered at once. A few
  // seconds after the scrolling stops everything is still, and the loop stops
  // with it.
  const STIR_FULL = 900;     // px of scrolling that fills the level
  const STIR_STEP = 240;     // most one scroll event adds, px: a jump (the page restoring its place) is no stir
  const STIR_HALF = 450;     // ms for the level to halve
  const STIR_MIN = 0.08;     // below this no dot starts
  const STIR_ANSWER = 0.2;   // a landing is answered only above this
  const hash01 = (s) => {
    let h = 2166136261;
    for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return ((h >>> 0) % 1000) / 1000;
  };
  const runs = new Set();
  let stir = 0;
  let stirAt = 0;
  let lastY = scrollY;
  let lastFrame = 0;
  let pulseFrame = 0;
  const pulseOn = () => ready && !reduceMotion.matches && !document.hidden;
  const settle = (now) => {
    stir *= 2 ** (-(now - stirAt) / STIR_HALF);
    stirAt = now;
  };

  const send = (r, now) => {
    const len = r.track.getTotalLength();
    const tail = Math.min(36, len * 0.35);
    const trail = svgEl('path', {
      class: 'pulse-trail', d: r.track.getAttribute('d'), 'stroke-dasharray': `${tail} ${len + tail}`, opacity: 0,
    });
    const dot = svgEl('circle', { class: 'pulse-dot', r: 2.6, cx: r.xL, cy: r.yLow, opacity: 0 });
    r.g.append(trail, dot);
    r.running = true;
    // About 1 to 3 s by length, so even the last dot lands soon after the scrolling stops.
    const duration = Math.min(3000, Math.min(3400, Math.max(900, 320 + len * 0.9)) * (0.8 + 0.4 * Math.random()));
    runs.add({ r, t0: now, duration, len, tail, trail, dot });
  };

  const frame = (now) => {
    const dt = Math.min(100, now - (lastFrame || now));
    lastFrame = now;
    settle(now);
    const on = pulseOn();
    for (const r of moving()) {
      if (r.answerAt && now >= r.answerAt) {
        r.answerAt = 0;
        if (on && r.visible && !r.running) send(r, now);
        continue;
      }
      if (!on || r.answerAt || !r.visible || r.running || !played.has(r.key)) continue;
      if (stir > STIR_MIN && Math.random() < 1 - Math.exp((-r.rate * stir * dt) / 1000)) send(r, now);
    }
    for (const run of runs) {
      const t = Math.min(1, (now - run.t0) / run.duration);
      const p = 0.5 - Math.cos(Math.PI * t) / 2;
      const pos = p * run.len;
      const pt = run.r.track.getPointAtLength(pos);
      run.dot.setAttribute('cx', pt.x);
      run.dot.setAttribute('cy', pt.y);
      run.trail.setAttribute('stroke-dashoffset', String(run.tail - pos));
      const o = Math.min(1, t / 0.12, (1 - t) / 0.1);
      run.dot.setAttribute('opacity', String(o));
      run.trail.setAttribute('opacity', String(o * 0.9));
      if (t >= 1) {
        run.dot.remove();
        run.trail.remove();
        runs.delete(run);
        run.r.running = false;
        run.r.land(true);
        if (stir > STIR_ANSWER && Math.random() < 0.14) run.r.answerAt = now + 280 + Math.random() * 500;
      }
    }
    if (stir > STIR_MIN || runs.size || moving().some((r) => r.answerAt)) {
      pulseFrame = requestAnimationFrame(frame);
    } else {
      pulseFrame = 0;
      lastFrame = 0;
    }
  };

  const stopPulses = () => {
    for (const run of runs) {
      run.dot.remove();
      run.trail.remove();
      run.r.running = false;
    }
    runs.clear();
    moving().forEach((r) => { r.answerAt = 0; });
    stir = 0;
  };

  addEventListener('scroll', () => {
    const moved = Math.min(STIR_STEP, Math.abs(scrollY - lastY));
    lastY = scrollY;
    if (!pulseOn()) return;
    settle(performance.now());
    stir = Math.min(1, stir + moved / STIR_FULL);
    if (!pulseFrame) pulseFrame = requestAnimationFrame(frame);
  }, { passive: true });
  const calm = () => { if (!pulseOn()) stopPulses(); };
  document.addEventListener('visibilitychange', calm);
  reduceMotion.addEventListener?.('change', calm);

  // Another list's arms, moved by the code above. Each comes with its key, g,
  // track, runner, reveal, mark, xL, yLow, yClose and dot; a new set replaces
  // the last one.
  window.homeTimeline = {
    adopt: (list) => {
      for (const run of runs) if (guests.includes(run.r)) runs.delete(run);
      guests.forEach((r) => observer?.unobserve(r.mark));
      guests = list.map((r) => ({
        ...r, visible: false, running: false, answerAt: 0, rate: rateOf(r.key), land: landOn(r.dot),
      }));
      for (const r of guests) {
        if (played.has(r.key) || reduceMotion.matches) {
          r.reveal(r.yClose - 20);
          played.add(r.key);
        }
        observer?.observe(r.mark);
      }
    },
  };

  // --------------------------------------------------------- where it began
  // Hovering an arm or its entry lights the arm and names where it began. If
  // that is off screen, the name waits at the edge of the window with an arrow;
  // click it, or the arm, to go there (and from there, back to the entry).
  const tag = document.createElement('button');
  tag.type = 'button';
  tag.className = 'arm-tag';
  tag.hidden = true;
  tag.setAttribute('aria-hidden', 'true');
  tag.tabIndex = -1;
  const GRACE = 250;   // ms the name stays after the pointer leaves, so it can cross from the entry onto its arm
  let hot = null;
  let cool = 0;
  let fadeTimer = 0;
  const placeTag = () => {
    if (!hot) return;
    const r = hot.host.getBoundingClientRect();
    const fy = r.top + hot.forkY;
    const below = fy > innerHeight - 36;
    const above = fy < 36;
    tag.textContent = `${below ? '↓ ' : above ? '↑ ' : ''}${hot.name} began ${hot.began}`;
    tag.classList.toggle('is-pinned', below || above);
    const x = Math.min(innerWidth - tag.offsetWidth - 8, r.left + hot.x + 12);
    tag.style.left = `${Math.max(8, x)}px`;
    tag.style.top = `${below ? innerHeight - tag.offsetHeight - 12 : above ? 12 : fy - tag.offsetHeight / 2}px`;
  };
  function setHot(record, value) {
    clearTimeout(cool);
    if (!record) {
      hot?.g.classList.remove('is-hot');
      hot = null;
      // The name fades out quickly rather than vanishing.
      tag.classList.add('is-leaving');
      clearTimeout(fadeTimer);
      fadeTimer = setTimeout(() => {
        tag.hidden = true;
        tag.classList.remove('is-leaving');
      }, 120);
      return;
    }
    if (value) {
      clearTimeout(fadeTimer);
      tag.classList.remove('is-leaving');
      if (hot && hot !== record) hot.g.classList.remove('is-hot');
      hot = record;
      record.g.classList.add('is-hot');
      tag.hidden = !record.began;
      placeTag();
    } else if (hot === record) {
      cool = setTimeout(() => setHot(null), GRACE);
    }
  }
  const goTo = (record) => {
    const r = record.host.getBoundingClientRect();
    const fy = r.top + record.forkY;
    const atFork = fy > 0 && fy < innerHeight;
    const y = atFork ? r.top + record.yClose : fy;
    scrollTo({ top: scrollY + y - innerHeight / 2, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
  };
  tag.addEventListener('pointerenter', () => clearTimeout(cool));
  tag.addEventListener('pointerleave', () => { if (hot) setHot(hot, false); });
  tag.addEventListener('click', () => hot && goTo(hot));
  document.body.append(tag);
  addEventListener('scroll', () => { if (hot) requestAnimationFrame(placeTag); }, { passive: true });

  const entryHot = (event, value) => {
    const entry = event.target.closest?.('.project-list > .project-entry, .other-software-entry, .other-work-entry');
    const record = entry && armByEntry.get(entry);
    if (record) setHot(record, value);
  };
  // A touch is a tap into the writeup, not a hover: showing the name on it
  // made phones hold back the tap for a second one. Focus shows the name only
  // when it comes from the keyboard.
  const byTouch = (event) => event.pointerType === 'touch';
  document.addEventListener('pointerover', (event) => { if (!byTouch(event)) entryHot(event, true); });
  document.addEventListener('pointerout', (event) => { if (!byTouch(event)) entryHot(event, false); });
  document.addEventListener('focusin', (event) => {
    if (event.target.matches?.(':focus-visible')) entryHot(event, true);
  });
  document.addEventListener('focusout', (event) => entryHot(event, false));

  // ---------------------------------------------------------------- layout
  function clearArms() {
    observer?.disconnect();
    observer = null;
    stopPulses();
    overlays.forEach((o) => o.remove());
    overlays = [];
    arms = [];
    armByEntry.clear();
    document.querySelectorAll('.project-list, .other-work').forEach((el) => { el.style.paddingBottom = ''; });
    document.querySelectorAll('.arm-continues').forEach((el) => el.classList.remove('arm-continues'));
    setHot(null);
  }

  let pending = 0;
  // Clearing the arms briefly shortens the page, and the browser clamps the
  // scroll position to the shorter page; put it back once they're redrawn.
  const layout = () => {
    const y = scrollY;
    clearArms();
    clearAxis();
    const axis = sideBySide();
    if (axis) layAxis();
    layArms(axis);
    if (scrollY !== y) scrollTo(0, y);
  };
  const relayout = () => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(layout);
  };
  // Phones resize the viewport's height as their toolbars show and hide while
  // scrolling. Nothing here depends on the height, so only a new width redraws.
  let width = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === width) return;
    width = innerWidth;
    relayout();
  });
  const loaded = new Promise((done) => {
    if (document.readyState === 'complete') done();
    else addEventListener('load', done, { once: true });
  });
  Promise.all([loaded, document.fonts?.ready]).then(() => {
    ready = true;
    relayout();
  });
  relayout();
})();

// Insights: time spent per day from history.js, in M3 Expressive cards. A fifth
// destination that covers the face (main.js opens and closes it). Plain HTML and CSS
// charts, no library.
//
//   hero (the 7 days' total, progress to the weekly goal, previous/next week)
//   filter chips (All, Focus, Timer, Stopwatch)
//   bar chart (7 days, goal line, bars that hit the goal in primary)
//   2×2 tiles (daily average, personal best, streak, goal rate)
//   Focus intentions (time per intention)
//   session log
//   lifetime line

import * as hist from './history.js';
import { h, iconEl, iconButton, button, SPRING, reducedMotion, dragDismiss } from './ui.js';
import { haptic } from './haptics.js';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'focus', label: 'Focus' },
  { id: 'timer', label: 'Timer' },
  { id: 'stopwatch', label: 'Stopwatch' },
];
const KIND_ICON = { focus: 'timer', timer: 'hourglass_top', stopwatch: 'avg_pace' };
const KIND_NAME = { all: 'All', focus: 'Focus', timer: 'Timer', stopwatch: 'Stopwatch' };
const BAR_H = 136; // px of the tallest bar
const LOG_SHOWN = 6;

const dayFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const yearFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const wdFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

/** 1 h 20 min, 45 min, 30 s */
export function dur(secs) {
  if (secs > 0 && secs < 60) return `${Math.round(secs)} s`;
  const m = Math.round(secs / 60);
  const hr = Math.floor(m / 60);
  const mm = m % 60;
  return hr ? (mm ? `${hr} h ${mm} min` : `${hr} h`) : `${mm} min`;
}
/** 1h 20m, 45m: for the bar labels */
const durShort = (secs) => {
  if (secs < 60) return '<1m';
  const m = Math.round(secs / 60);
  const hr = Math.floor(m / 60);
  return hr ? `${hr}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`;
};

const keyToDate = (k) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

/** An entry's title in the log: its kind, and its name if it has one. */
const titleOf = (e) => (e.kind === 'focus' ? (e.label ? `Focus · ${e.label}` : 'Focus') : e.label || (e.kind === 'timer' ? 'Timer' : 'Stopwatch'));

export function createInsights({ makeDialog, snack, textField }) {
  let filter = 'all';
  let week = 0; // 0: the 7 days ending today; 1: the 7 before that; …
  let logOpen = false;

  // ---- hero
  const prevBtn = iconButton('chevron_left', 'Previous week', { onClick: () => go(1) });
  const nextBtn = iconButton('chevron_right', 'Next week', { onClick: () => go(-1) });
  const heroTitle = h('span', { class: 'ins-hero__title' });
  const heroRange = h('span', { class: 'ins-hero__range' });
  const heroTotal = h('div', { class: 'ins-hero__total' });
  const heroBar = h('m3e-linear-progress-indicator', { variant: 'wavy', max: 100, value: 0, class: 'ins-hero__bar', 'aria-label': 'Progress to the weekly goal' });
  const heroGoal = h('span', { class: 'ins-hero__goal' });
  const goalBtn = button('Goal', { variant: 'tonal', size: 'small', iconName: 'track_changes', class: 'ins-hero__goalbtn', onClick: () => openGoals() });
  const hero = h(
    'section',
    { class: 'ins-hero', 'aria-label': 'Week total' },
    h('div', { class: 'ins-hero__nav' }, prevBtn, h('div', { class: 'ins-hero__when', 'aria-live': 'polite' }, heroTitle, heroRange), nextBtn),
    heroTotal,
    heroBar,
    h('div', { class: 'ins-hero__foot' }, heroGoal, goalBtn),
  );

  // ---- filter chips (single, required selection)
  const chipSet = h('m3e-filter-chip-set', { class: 'ins-filters', 'aria-label': 'Show' });
  const chips = FILTERS.map((f) => {
    const c = h('m3e-filter-chip', { value: f.id, selected: f.id === filter }, f.label);
    c.addEventListener('beforeinput', (e) => c.selected && e.preventDefault());
    c.addEventListener('change', () => {
      if (!c.selected) return;
      chips.forEach((x) => x !== c && (x.selected = false));
      haptic('tap');
      filter = f.id;
      logOpen = false;
      render(true);
    });
    return c;
  });
  chipSet.append(...chips);

  // ---- bar chart
  const plot = h('div', { class: 'ins-plot' });
  const daysRow = h('div', { class: 'ins-days', 'aria-hidden': 'true' });
  const chartEmpty = h('p', { class: 'ins-empty' }, 'Start a session to see your breakdown');
  const legend = h('div', { class: 'ins-legend', 'aria-hidden': 'true' }, h('span', { class: 'ins-legend__dot' }), 'Goal hit');
  const chart = h('div', { class: 'ins-chart', role: 'img' }, plot, daysRow);
  const chartCard = h('section', { class: 'ins-card' }, h('div', { class: 'ins-card__head' }, h('h3', { class: 'ins-card__title' }, 'Daily time'), legend), chart, chartEmpty);

  // ---- tiles
  const tile = (iconName, label) => {
    const value = h('span', { class: 'ins-tile__value' });
    const sub = h('span', { class: 'ins-tile__sub' });
    const el = h('div', { class: 'ins-tile' }, h('span', { class: 'ins-tile__label' }, iconEl(iconName), label), value, sub);
    return { el, set: (v, s) => ((value.textContent = v), (sub.textContent = s)) };
  };
  const tAvg = tile('avg_time', 'Daily average');
  const tBest = tile('trophy', 'Personal best');
  const tStreak = tile('local_fire_department', 'Streak');
  const tRate = tile('track_changes', 'Goal rate');
  const tiles = h('section', { class: 'ins-tiles', 'aria-label': 'Stats' }, tAvg.el, tBest.el, tStreak.el, tRate.el);

  // ---- intentions
  const intentList = h('div', { class: 'ins-intents' });
  const intentCard = h('section', { class: 'ins-card' }, h('div', { class: 'ins-card__head' }, h('h3', { class: 'ins-card__title' }, 'Focus intentions')), intentList);

  // ---- session log
  const logList = h('ol', { class: 'ins-log' });
  const logEmpty = h('p', { class: 'ins-empty' }, 'No sessions found for this period');
  const logMore = button('', { variant: 'text', size: 'small', class: 'ins-log__more', onClick: () => ((logOpen = !logOpen), haptic('tap'), renderLog()) });
  const logCard = h('section', { class: 'ins-card ins-card--log' }, h('div', { class: 'ins-card__head' }, h('h3', { class: 'ins-card__title' }, 'Sessions')), logList, logEmpty, logMore);

  const lifetime = h('p', { class: 'ins-lifetime' });

  const body = h('div', { class: 'ins-body' }, h('h2', { class: 'ins-heading' }, 'Insights'), hero, chipSet, chartCard, tiles, intentCard, logCard, lifetime);
  const element = h('section', { id: 'insights', 'aria-label': 'Insights', tabindex: '-1', hidden: true }, body);

  // ---- goals dialog
  const goalValue = h('span', { class: 'ins-goal__value' });
  const goalThumb = h('m3e-slider-thumb', { value: 0, 'aria-label': 'Daily goal in minutes' });
  const goalSlider = h('m3e-slider', { min: 0, max: 240, step: 5, labelled: true, class: 'settings-slider' }, goalThumb);
  const goalFor = h('span', { class: 'ins-goal__for' });
  const goalText = (m) => (m ? `${dur(m * 60)} a day` : 'No goal');
  let goalLast = 0;
  goalThumb.addEventListener('input', () => {
    const v = Math.round(Number(goalThumb.value));
    if (v === goalLast) return;
    goalLast = v;
    haptic('tick');
    goalValue.textContent = goalText(v);
  });
  const goalDialog = makeDialog({
    title: 'Daily goal',
    content: [
      h('p', { class: 'dialog-text' }, 'Goals can be set differently for each filter. The weekly goal is seven days of it.'),
      h('div', { class: 'ins-goal' }, h('div', { class: 'ins-goal__row' }, goalFor, goalValue), goalSlider),
    ],
    actions: [
      { text: 'Cancel' },
      { text: 'Save', confirm: true, onClick: () => hist.setGoal(filter, Math.round(Number(goalThumb.value))) },
    ],
    cls: 'goal-dialog',
  });
  function openGoals() {
    haptic('tap');
    goalLast = hist.goal(filter);
    goalThumb.value = goalLast;
    goalFor.textContent = KIND_NAME[filter];
    goalValue.textContent = goalText(goalLast);
    goalDialog.show();
  }

  function go(delta) {
    const next = Math.max(0, week + delta);
    if (next === week) return;
    haptic('tap');
    week = next;
    logOpen = false;
    render(true);
  }

  // ---------------------------------------------------------------------------

  /** The 7 day keys of the window, oldest first. */
  function windowKeys(offset = week) {
    const end = addDays(new Date(), -7 * offset);
    return Array.from({ length: 7 }, (_, i) => hist.dayKey(addDays(end, i - 6).getTime()));
  }

  const secs = (k) => hist.secondsOn(k, filter);

  function render(animate = false) {
    const keys = windowKeys();
    const today = hist.dayKey();
    const vals = keys.map(secs);
    const total = vals.reduce((a, b) => a + b, 0);
    const goalMin = hist.goal(filter);
    const goalS = goalMin * 60;
    const anyEver = Object.keys(hist.allDays()).length > 0 || total > 0;

    // hero
    heroTitle.textContent = week === 0 ? 'Past 7 days' : week === 1 ? 'The week before' : `${week} weeks back`;
    heroRange.textContent = `${dayFmt.format(keyToDate(keys[0]))} – ${dayFmt.format(keyToDate(keys[6]))}`;
    heroTotal.textContent = dur(total);
    nextBtn.disabled = week === 0;
    const firstKey = hist.firstDay();
    prevBtn.disabled = !firstKey || firstKey >= keys[0];
    const weekGoal = goalS * 7;
    heroBar.hidden = !weekGoal;
    heroBar.value = weekGoal ? Math.min(100, (total / weekGoal) * 100) : 0;
    heroGoal.textContent = weekGoal ? `${Math.round((total / weekGoal) * 100)}% of the ${dur(weekGoal)} weekly goal` : 'No daily goal set';
    hero.dataset.kind = filter;

    // chart
    const max = Math.max(...vals, goalS ? goalS * 1.1 : 0, 1);
    plot.replaceChildren();
    plot.classList.toggle('no-goal', !goalS);
    daysRow.replaceChildren();
    if (goalS) {
      const y = Math.round((goalS / max) * BAR_H);
      plot.append(h('div', { class: 'ins-goal-line', style: `bottom:${y}px` }, h('span', {}, durShort(goalS))));
    }
    const bars = keys.map((k, i) => {
      const v = vals[i];
      const hit = goalS > 0 && v >= goalS;
      const bar = h('div', { class: 'ins-bar', style: `height:${v > 0 ? Math.max(6, Math.round((v / max) * BAR_H)) : 4}px` });
      const col = h('div', { class: `ins-col${hit ? ' hit' : ''}${v > 0 ? '' : ' zero'}${k === today ? ' today' : ''}` }, h('span', { class: 'ins-val' }, v > 0 ? durShort(v) : ''), bar);
      plot.append(col);
      daysRow.append(h('span', { class: k === today ? 'today' : '' }, wdFmt.format(keyToDate(k))));
      return bar;
    });
    chart.setAttribute(
      'aria-label',
      `${KIND_NAME[filter]} time per day: ${keys.map((k, i) => `${wdFmt.format(keyToDate(k))} ${dur(vals[i])}`).join(', ')}${goalS ? `. Daily goal ${dur(goalS)}` : ''}`,
    );
    chart.hidden = !anyEver;
    chartEmpty.hidden = anyEver;
    legend.hidden = !goalS || !anyEver;
    if (animate && !reducedMotion()) {
      bars.forEach((b, i) =>
        b.animate([{ transform: 'scaleY(0)' }, { transform: 'none' }], { ...SPRING.defaultSpatial, delay: i * 30, fill: 'backwards' }),
      );
    }

    // tiles
    const prevTotal = windowKeys(week + 1).reduce((a, k) => a + secs(k), 0);
    const change = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;
    tAvg.set(dur(total / 7), change === null ? (total ? 'No time the week before' : '—') : change === 0 ? 'Same as the week before' : `${Math.abs(change)}% ${change > 0 ? 'more' : 'less'} than the week before`);

    let best = 0;
    let bestKey = null;
    for (const k of Object.keys(hist.allDays())) {
      const v = secs(k);
      if (v > best) (best = v), (bestKey = k);
    }
    if (secs(today) > best) (best = secs(today)), (bestKey = today);
    tBest.set(best ? dur(best) : '—', bestKey ? (bestKey === today ? 'Today' : dayFmt.format(keyToDate(bestKey))) : 'Nothing yet');

    // Streak: days in a row that met the goal (or had any time without one), counted
    // back from the window's last day; today not met yet doesn't break it.
    const met = (k) => (goalS ? secs(k) >= goalS : secs(k) > 0);
    let d = keyToDate(keys[6]);
    if (keys[6] === today && !met(today)) d = addDays(d, -1);
    let streak = 0;
    while (met(hist.dayKey(d.getTime())) && streak < 400) {
      streak++;
      d = addDays(d, -1);
    }
    tStreak.set(`${streak} ${streak === 1 ? 'day' : 'days'}`, streak >= 3 ? 'On fire' : streak ? 'Keep going' : week === 0 ? 'Start today' : '—');

    const hits = goalS ? vals.filter((v) => v >= goalS).length : 0;
    tRate.set(goalS ? `${Math.round((hits / 7) * 100)}%` : '—', goalS ? `${hits} of 7 days` : 'Set a daily goal');

    // intentions (Focus only)
    const intents = {};
    if (filter === 'all' || filter === 'focus') {
      for (const k of keys) for (const [name, s] of Object.entries(hist.intentsOn(k))) intents[name] = (intents[name] || 0) + s;
    }
    const top = Object.entries(intents)
      .filter(([, s]) => s >= 30)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
    intentCard.hidden = !top.length;
    const topMax = top[0]?.[1] || 1;
    intentList.replaceChildren(
      ...top.map(([name, s]) =>
        h(
          'div',
          { class: 'ins-intent' },
          h('span', { class: 'ins-intent__name' }, name),
          h('span', { class: 'ins-intent__track' }, h('span', { class: 'ins-intent__bar', style: `width:${Math.max(4, (s / topMax) * 100)}%` })),
          h('span', { class: 'ins-intent__value' }, dur(s)),
        ),
      ),
    );

    renderLog(keys);

    // lifetime
    let life = 0;
    let sessions = 0;
    for (const k of Object.keys(hist.allDays())) {
      life += secs(k);
      sessions += hist.sessionsOn(k);
    }
    if (!hist.allDays()[today]) life += secs(today);
    const since = firstKey ? ` since ${yearFmt.format(keyToDate(firstKey))}` : '';
    const sess = filter === 'all' || filter === 'focus' ? ` · ${sessions} Focus ${sessions === 1 ? 'session' : 'sessions'}` : '';
    lifetime.textContent = life ? `Lifetime ${KIND_NAME[filter] === 'All' ? '' : `${KIND_NAME[filter]} `}${dur(life)}${since}${sess}` : '';
  }

  function renderLog(keys = windowKeys()) {
    const from = keyToDate(keys[0]).getTime();
    const to = addDays(keyToDate(keys[6]), 1).getTime();
    const entries = hist
      .log()
      .filter((e) => e.end > from && e.start < to && (filter === 'all' || e.kind === filter) && e.secs >= 1)
      .reverse();
    const shown = logOpen ? entries : entries.slice(0, LOG_SHOWN);
    logList.replaceChildren(
      ...shown.map((e) => {
        const title = titleOf(e);
        const s = new Date(e.start);
        const when = `${wdFmt.format(s)} ${dayFmt.format(s)} · ${timeFmt.format(s)} – ${timeFmt.format(new Date(e.end))}`;
        // The row renames (a button over all of it, M3's list item as one target); with
        // a mouse, rename and delete buttons take the duration's place on hover or focus.
        const hit = h('button', { type: 'button', class: 'ins-log__hit', 'aria-label': `Rename ${title}, ${when}` });
        const edit = iconButton('edit', `Rename ${title}`, { size: 'small', class: 'ins-log__edit' });
        const del = iconButton('delete', `Delete ${title}, ${dur(e.secs)}`, { size: 'small', class: 'ins-log__del' });
        const row = h(
          'div',
          { class: 'ins-log__row' },
          hit,
          h('span', { class: `ins-log__icon ins-log__icon--${e.kind}` }, iconEl(KIND_ICON[e.kind])),
          h('span', { class: 'ins-log__text' }, h('span', { class: 'ins-log__title' }, title), h('span', { class: 'ins-log__when' }, when)),
          h('span', { class: 'ins-log__dur' }, dur(e.secs)),
          h('span', { class: 'ins-log__acts' }, edit, del),
        );
        const li = h('li', { class: 'ins-log__item' }, h('span', { class: 'ins-log__bin', 'aria-hidden': 'true' }, iconEl('delete'), iconEl('delete')), row);
        const open = () => !li.classList.contains('swiped') && openRename(e);
        hit.addEventListener('click', open);
        edit.addEventListener('click', open);
        del.addEventListener('click', () => deleteRow(li, e.id));
        swipeToDelete(li, row, e.id);
        return li;
      }),
    );
    logEmpty.hidden = entries.length > 0;
    logMore.hidden = entries.length <= LOG_SHOWN;
    logMore.textContent = logOpen ? 'Show fewer' : `Show all ${entries.length}`;
  }

  // ---- deleting entries
  // With a mouse, a delete button shows on the row's hover or focus; on touch, a row
  // swipes sideways off the list (M3 list swipe-to-dismiss) over an error-container
  // underlay with a bin. The time comes off its days at once; Undo puts it back.
  function deleteRow(li, id) {
    haptic('confirm');
    const done = () => {
      const gone = hist.remove([id]);
      if (gone.length) snack('Entry deleted', { action: 'Undo', onAction: () => (haptic('tap'), hist.restore(gone)) });
    };
    if (reducedMotion()) return done();
    const hgt = li.offsetHeight;
    li.style.overflow = 'hidden';
    li.animate([{ height: `${hgt}px`, opacity: 1 }, { height: '0px', opacity: 0, marginTop: '-2px' }], { ...SPRING.fastEffects, fill: 'forwards' }).finished.then(done, done); // a height: effects, no overshoot (as reveal())
  }

  function swipeToDelete(li, row, id) {
    row.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || e.button) return;
      li.classList.remove('swiped');
      dragDismiss(e, row, {
        // `swiped`: the click a swipe ends with doesn't open the rename dialog.
        onStart: () => li.classList.add('swiping', 'swiped'),
        onMove: (d, armed) => li.classList.toggle('armed', armed),
        onCancel: () => li.classList.remove('swiping', 'armed'),
        onDismiss: () => deleteRow(li, id),
      });
    });
  }

  // ---- renaming entries
  // A Focus entry's name is its intention: its time moves to the new one. An empty
  // name goes back to the kind's own (Focus, Timer, Stopwatch). Undo in the snackbar.
  const nameField = textField('Name', 40, 'Leave it empty for no name');
  let renaming = null;
  const renameDialog = makeDialog({
    title: 'Rename session',
    content: [nameField.field],
    cls: 'field-dialog',
    actions: [{ text: 'Cancel' }, { text: 'Save', confirm: true, onClick: () => saveRename() }],
  });
  nameField.input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    haptic('confirm');
    saveRename();
    renameDialog.hide();
  });

  function openRename(e) {
    haptic('tap');
    renaming = e.id;
    nameField.input.value = e.label || '';
    // m3e's native <dialog> opens a frame after show() resolves: focus then.
    renameDialog.show().then(() => requestAnimationFrame(() => (nameField.input.focus(), nameField.input.select())));
  }

  function saveRename() {
    const id = renaming;
    renaming = null;
    const before = id && hist.rename(id, nameField.input.value);
    if (before) snack('Session renamed', { action: 'Undo', onAction: () => (haptic('tap'), hist.rename(id, before.label, before.intent)) });
  }

  // Live while shown: new history, and the open run, every 20 s.
  let timer = null;
  let queued = false;
  hist.onChange(() => {
    if (element.hidden || queued) return;
    queued = true;
    requestAnimationFrame(() => ((queued = false), render()));
  });

  return {
    element,
    isOpen: () => !element.hidden,
    /** Shows it (the caller handles the face and the nav). */
    show() {
      week = 0;
      logOpen = false;
      element.hidden = false;
      element.scrollTop = 0;
      render(true);
      clearInterval(timer);
      timer = setInterval(() => render(), 20000);
    },
    hide() {
      element.hidden = true;
      clearInterval(timer);
      if (goalDialog.isOpen()) goalDialog.hide();
    },
    refresh: () => !element.hidden && render(),
  };
}

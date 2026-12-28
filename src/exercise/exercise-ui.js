// Interfejs zakładki „Ćwiczenia”: pasek odtwarzania z fazami, kąty, „Teraz pracują”, karta mięśnia.
import { UI } from '../config.js';
import { displayName } from '../structures.js';
import { activationAt, shownAngles, CATEGORIES } from './exercise-data.js';
import { ROLE_COLORS, heatColor } from './heat.js';

const ICON_PLAY = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15L19 12z" fill="currentColor" stroke="none"/></svg>';
const ICON_PAUSE = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>';

const $ = (id) => document.getElementById(id);
const PHASE_COLORS = { none: '#4d4d4f', eccentric: '#e8742a', isometric: '#5aa9ff', concentric: '#ff4a2e' };
const round = (x) => Math.round(x);

const fold = (x) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');

/**
 * handlers: onToggle(), onSeek(t01), onSpeed(s), onColorMode(mode), onPickMuscle(id|null, side), onPickExercise(id)
 * Returns { render(frame), showCard(id, side, fallbackEn), hideCard(), setLang(lang), setReady(ok),
 *           setExercise(ex), setIndex(list) }.
 */
export function createExerciseUI({ exercise: firstExercise, structures, handlers }) {
  let exercise = firstExercise;
  let index = []; // [{id, name:{pl,en}, category}]
  let lang = 'pl';
  let last = null; // ostatnia klatka z widoku
  let card = null; // {id, side, fallbackEn}
  let lastListAt = 0;
  const t = () => UI[lang === 'en' ? 'en' : 'pl'];
  const nameLang = () => (lang === 'en' ? 'en' : lang === 'la' ? 'la' : 'pl');


  const seek = $('ex-seek');
  seek.addEventListener('input', () => handlers.onSeek(seek.value / 1000));
  $('ex-play').addEventListener('click', () => handlers.onToggle());
  $('ex-speed').addEventListener('click', () => {
    const next = $('ex-speed').textContent.startsWith('1') ? 0.5 : 1;
    $('ex-speed').textContent = next === 1 ? '1x' : '0,5x';
    handlers.onSpeed(next);
  });
  for (const b of document.querySelectorAll('[data-testid="ex-colormode"] button')) {
    b.addEventListener('click', () => {
      for (const o of document.querySelectorAll('[data-testid="ex-colormode"] button')) o.setAttribute('aria-pressed', String(o === b));
      handlers.onColorMode(b.dataset.color);
    });
  }
  $('ex-card-close').addEventListener('click', () => { hideCard(); handlers.onPickMuscle(null); });
  $('ex-panel-toggle').addEventListener('click', () => {
    const collapsed = $('ex-panel').classList.toggle('collapsed');
    $('ex-panel-toggle').setAttribute('aria-expanded', String(!collapsed));
  });

  const labelOf = (m) => {
    const side = m.side ? ` (${t().sideShort[m.side]})` : '';
    if (m.label) return m.label[lang === 'en' ? 'en' : 'pl'] + side;
    return displayName(structures.get(m.ids[0]), null, nameLang(), m.ids[0]) + side;
  };

  // Jeden wiersz na wpis mięśnia, tworzony raz: przy odtwarzaniu zmieniamy tylko tekst, pasek i kolejność,
  // żeby stuknięcie w wiersz (albo link) nie trafiało w element, który właśnie zniknął.
  const rows = new Map();
  function buildRows() {
    rows.clear();
    $('ex-now').textContent = '';
    for (const entry of exercise.muscles) {
      const li = document.createElement('li');
      li.setAttribute('data-testid', 'ex-now-item');
      const btn = document.createElement('button');
      btn.type = 'button';
      const name = document.createElement('span'); name.className = 'n';
      const role = document.createElement('span'); role.className = 'r';
      const bar = document.createElement('span'); bar.className = 'bar';
      const fill = document.createElement('i');
      bar.append(fill);
      const val = document.createElement('span'); val.className = 'v';
      btn.append(name, role, bar, val);
      btn.addEventListener('click', () => {
        handlers.onPickMuscle(entry.ids[0], entry.side || null);
        showCard(entry.ids[0], entry.side || null, entry.ids[0]);
      });
      li.append(btn);
      rows.set(entry.ids, { li, name, role, bar, fill, val });
    }
  }
  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

  function renderList(muscles) {
    const list = $('ex-now');
    const strings = t();
    muscles.forEach((m, i) => {
      const r = rows.get(m.ids);
      if (!r) return;
      r.li.hidden = i >= 10;
      setText(r.name, labelOf(m));
      r.role.style.setProperty('--role', ROLE_COLORS[m.role]);
      setText(r.role, strings.roles[m.role]);
      r.bar.classList.toggle('estimate', m.mvic === null);
      if (m.mvic === null) {
        setText(r.val, strings.estimate);
        r.fill.style.width = '0';
      } else {
        setText(r.val, `${round(m.mvic)}%`);
        r.fill.style.width = `${Math.min(m.mvic, 70) / 0.7}%`;
        r.fill.style.background = heatColor(m.mvic);
      }
      if (list.children[i] !== r.li) list.insertBefore(r.li, list.children[i] || null);
    });
  }

  function renderCardSources(a) {
    const src = $('ex-card-source');
    src.textContent = '';
    if (!a) return;
    const h = document.createElement('h4');
    h.textContent = t().sources;
    const ul = document.createElement('ul');
    for (const id of a.sources) {
      const source = exercise.sources.find((x) => x.id === id);
      if (!source) continue;
      const li = document.createElement('li');
      const link = document.createElement('a');
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = source.cite;
      li.append(link);
      ul.append(li);
    }
    src.append(h, ul);
  }

  function renderCard() {
    if (!card || !last) return;
    const s = structures.get(card.id) || null;
    const strings = t();
    $('ex-card-main').textContent = displayName(s, card.side, lang, card.fallbackEn);
    const line = (f) => (s && s[f] ? displayName(s, card.side, f) : f === 'en' ? card.fallbackEn : strings.missing);
    $('ex-card-pl').textContent = line('pl');
    $('ex-card-en').textContent = line('en');
    $('ex-card-la').textContent = line('la');
    const a = activationAt(exercise, card.id, last.t, card.side);
    if (!a) {
      setText($('ex-card-role'), '');
      setText($('ex-card-mvic'), strings.notInvolved);
      setText($('ex-card-note'), '');
      return a;
    }
    setText($('ex-card-role'), `${strings.roles[a.role]} · ${strings.contractionShort[a.contraction]}`);
    setText($('ex-card-mvic'), a.mvic === null
      ? strings.estimateLong
      : `${round(a.mvic)}% MVIC ${strings.now}.${a.range ? ` ${strings.range}: ${a.range}` : ''}`);
    setText($('ex-card-note'), a.note ? a.note[lang === 'en' ? 'en' : 'pl'] : '');
    return a;
  }

  function render(frame) {
    last = frame;
    const strings = t();
    const phaseName = frame.phase.name[lang === 'en' ? 'en' : 'pl'];
    const kind = strings.contraction[frame.phase.contraction];
    $('ex-phase').textContent = kind ? `${phaseName}: ${kind}` : phaseName;
    $('ex-phase').style.setProperty('--phase', PHASE_COLORS[frame.phase.contraction]);
    $('ex-angles').innerHTML = shownAngles(exercise, frame.angles)
      .map((a) => `<span>${strings.angles[a.base]}${a.side ? ` ${strings.sideShort[a.side]}` : ''} ${a.base === 'rootLift' ? `${round(a.value * 100)} cm` : `${round(a.value)}°`}</span>`).join('');
    if (document.activeElement !== seek) seek.value = String(round(frame.t * 1000));
    const playBtn = $('ex-play');
    playBtn.setAttribute('aria-pressed', String(frame.playing));
    if (playBtn.dataset.state !== String(frame.playing)) { // ikony Fitowa: siatka 24, kreska 2,25, kąty proste
      playBtn.dataset.state = String(frame.playing);
      playBtn.innerHTML = frame.playing ? ICON_PAUSE : ICON_PLAY;
    }
    playBtn.setAttribute('aria-label', frame.playing ? strings.pause : strings.play);
    const now = performance.now();
    if (!frame.playing || now - lastListAt > 120) { // lista co ~8 Hz, żeby nie przeciążać DOM
      lastListAt = now;
      renderList(frame.muscles);
      renderCard();
    }
  }

  function showCard(id, side, fallbackEn) {
    card = { id, side, fallbackEn };
    $('ex-card').hidden = false;
    renderCardSources(renderCard());
  }
  function hideCard() {
    card = null;
    $('ex-card').hidden = true;
  }

  const L = () => (lang === 'en' ? 'en' : 'pl');
  const statusText = () => (exercise.muscles.some((m) => m.curve) ? t().exStatus : t().exStatusEstimate);

  // ---- lista ćwiczeń ----
  const browser = $('ex-browser'), search = $('ex-search');
  function renderBrowser() {
    const q = fold(search.value.trim());
    const hits = index.filter((e) => !q || fold(e.name.pl).includes(q) || fold(e.name.en).includes(q));
    $('ex-browser-count').textContent = hits.length ? t().exCount(hits.length) : t().noExercises;
    const list = $('ex-browser-list');
    list.textContent = '';
    for (const cat of CATEGORIES) {
      const items = hits.filter((e) => e.category === cat).sort((a, b) => a.name[L()].localeCompare(b.name[L()], L()));
      if (!items.length) continue;
      const h = document.createElement('h4');
      h.textContent = t().categories[cat];
      list.append(h);
      for (const e of items) {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.id = e.id;
        b.setAttribute('data-testid', 'ex-browser-item');
        if (e.id === exercise.id) b.setAttribute('aria-current', 'true');
        b.textContent = e.name[L()];
        b.addEventListener('click', () => { closeBrowser(); if (e.id !== exercise.id) handlers.onPickExercise(e.id); });
        list.append(b);
      }
    }
  }
  function openBrowser() {
    browser.hidden = false;
    $('ex-pick').setAttribute('aria-expanded', 'true');
    search.value = '';
    renderBrowser();
    if (!matchMedia('(pointer: coarse)').matches) search.focus();
  }
  function closeBrowser() {
    browser.hidden = true;
    $('ex-pick').setAttribute('aria-expanded', 'false');
  }
  $('ex-pick').addEventListener('click', () => (browser.hidden ? openBrowser() : closeBrowser()));
  $('ex-browser-close').addEventListener('click', closeBrowser);
  search.addEventListener('input', renderBrowser);
  browser.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeBrowser(); $('ex-pick').focus(); } });

  function setExercise(next) {
    exercise = next;
    last = null;
    hideCard();
    // pasek faz pod suwakiem
    $('ex-phases').innerHTML = exercise.phases
      .map((p) => `<span style="left:${Number(p.from) * 100}%;width:${(Number(p.to) - Number(p.from)) * 100}%;background:${PHASE_COLORS[p.contraction] || PHASE_COLORS.none}"></span>`)
      .join('');
    buildRows();
    setLang(lang);
  }

  function setLang(next) {
    lang = next;
    $('ex-title').textContent = exercise.name[L()];
    $('ex-summary').textContent = exercise.summary ? exercise.summary[L()] : '';
    $('ex-pick').setAttribute('aria-label', `${t().pickExercise}: ${exercise.name[L()]}`);
    $('ex-pick-label').textContent = index.length ? `${t().pickExercise} · ${index.length}` : t().pickExercise;
    search.placeholder = t().searchExercise;
    search.setAttribute('aria-label', t().searchExercise);
    $('ex-browser-close').setAttribute('aria-label', t().close);
    if (!browser.hidden) renderBrowser();
    $('ex-status').textContent = $('ex-status').dataset.ready === 'true' ? statusText() : t().exLoading;
    seek.setAttribute('aria-label', t().seek);
    $('ex-card-close').setAttribute('aria-label', t().close);
    if (last) { lastListAt = 0; render(last); }
    if (card) renderCardSources(renderCard());
  }

  function setReady(ok) {
    $('ex-status').dataset.ready = String(ok);
    $('ex-status').textContent = ok ? statusText() : t().exError;
  }

  setExercise(exercise);
  return { render, showCard, hideCard, setLang, setReady, setExercise, setIndex(list) { index = list; setLang(lang); } };
}

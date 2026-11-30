// Kuukausikalenteri päivävälin valintaan (esim. poissaolo).
// Klikkaa ensimmäistä ja viimeistä päivää. Yksi klikkaus = yhden päivän väli.

import { addDays, parseDate, startOfWeek, toDateString } from './schedule.js';
import { el, WEEKDAY_LONG, WEEKDAY_SHORT } from './dom.js';

const MONTHS = ['tammikuu', 'helmikuu', 'maaliskuu', 'huhtikuu', 'toukokuu', 'kesäkuu',
  'heinäkuu', 'elokuu', 'syyskuu', 'lokakuu', 'marraskuu', 'joulukuu'];

// Valinnan logiikka ilman selainta (testattava):
//  - ensimmäinen klikkaus valitsee yhden päivän
//  - toinen klikkaus myöhempään päivään laajentaa välin
//  - klikkaus aiempaan päivään tai valmiin välin jälkeen aloittaa uuden valinnan
// isBlocked(date) kertoo päivät, joita väli ei saa sisältää (esim. jo ilmoitettu poissaolo).

export function nextRange(range, date, isBlocked = () => false) {
  if (isBlocked(date)) return range;
  if (!range || range.start !== range.end || date <= range.start) {
    return { start: date, end: date };
  }

  // Väli ei saa hypätä estetyn päivän yli.

  for (let d = parseDate(range.start); toDateString(d) <= date; d = addDays(d, 1)) {
    if (isBlocked(toDateString(d))) return { start: date, end: date };
  }
  return { start: range.start, end: date };
}

export function rangeLength(range) {
  if (!range) return 0;
  return Math.round((parseDate(range.end) - parseDate(range.start)) / 86400000) + 1;
}

// Näkymä alkaa aina kuluvasta viikosta ja näyttää WEEKS viikkoa eteenpäin. Kuukausinäkymä olisi
// kuun lopussa täynnä menneitä päiviä, joten liukuva näkymä on poissaoloille käytännöllisempi.

const WEEKS = 5;

// minDate: aikaisin valittava päivä ('VVVV-KK-PP').
// dayInfo(date) → { shift: boolean, blocked: boolean, blockedLabel?: string }
// onChange(range) kutsutaan, kun valinta muuttuu.

export function createRangePicker(container, { minDate, dayInfo, onChange }) {
  let range = null;
  const firstView = startOfWeek(parseDate(minDate));
  let viewStart = firstView;

  const isBlocked = (date) => date < minDate || dayInfo(date).blocked;

  // Otsikko näkyvien päivien kuukausista, esim. "Marras–tammikuu 2026–27".

  function heading(from, to) {
    const a = MONTHS[from.getMonth()];
    const b = MONTHS[to.getMonth()];
    const years = from.getFullYear() === to.getFullYear()
      ? `${to.getFullYear()}`
      : `${from.getFullYear()}–${String(to.getFullYear()).slice(2)}`;
    return a === b ? `${a} ${years}` : `${a.replace(/kuu$/, '')}–${b} ${years}`;
  }

  function render() {
    const days = WEEKS * 7;
    const lastDay = addDays(viewStart, days - 1);
    const today = toDateString(new Date());
    const canGoBack = viewStart > firstView;

    const cells = [];
    for (let i = 0; i < days; i++) {
      const day = addDays(viewStart, i);
      const date = toDateString(day);
      const info = dayInfo(date);
      const blocked = isBlocked(date);
      const selected = range && date >= range.start && date <= range.end;
      const edge = range && (date === range.start || date === range.end);

      // Kuukauden ensimmäinen päivä näytetään muodossa "1.12.", jotta kuukauden vaihde erottuu.

      const isFirstOfMonth = day.getDate() === 1;

      const classes = ['picker-day'];
      if (date === today) classes.push('picker-day--today');
      if (selected) classes.push('picker-day--selected');
      if (edge) classes.push('picker-day--edge');
      if (info.blocked) classes.push('picker-day--blocked');
      if (isFirstOfMonth) classes.push('picker-day--month-start');

      const label = `${WEEKDAY_LONG[i % 7]} ${day.getDate()}.${day.getMonth() + 1}.` +
        (info.shift && date >= minDate ? ', sinulla on vuoro' : '') +
        (info.blocked ? `, ${info.blockedLabel ?? 'ei valittavissa'}` : '');

      cells.push(el('button', {
        type: 'button',
        class: classes.join(' '),
        disabled: blocked,
        'aria-pressed': selected ? 'true' : 'false',
        'aria-label': label,
        onclick: () => {
          range = nextRange(range, date, isBlocked);
          render();
          onChange(range);
        },
      },
      el('span', {}, isFirstOfMonth ? `${day.getDate()}.${day.getMonth() + 1}.` : day.getDate()),

      // Vuoropiste vain valittavissa oleville päiville: menneet vuorot eivät ole olennaisia.

      info.shift && date >= minDate ? el('span', { class: 'picker-dot', 'aria-hidden': 'true' }) : null,
      ));
    }

    container.replaceChildren(
      el('div', { class: 'picker-head' },
        el('button', {
          type: 'button', class: 'picker-nav', 'aria-label': 'Aiemmat viikot', disabled: !canGoBack,
          onclick: () => { viewStart = addDays(viewStart, -7 * (WEEKS - 1)); if (viewStart < firstView) viewStart = firstView; render(); },
        }, '‹'),
        el('span', { class: 'picker-month', 'aria-live': 'polite' }, heading(viewStart, lastDay)),
        el('button', {
          type: 'button', class: 'picker-nav', 'aria-label': 'Myöhemmät viikot',
          onclick: () => { viewStart = addDays(viewStart, 7 * (WEEKS - 1)); render(); },
        }, '›'),
      ),
      el('div', { class: 'picker-grid', role: 'group', 'aria-label': 'Valitse päivät' },
        WEEKDAY_SHORT.map((d) => el('span', { class: 'picker-weekday', 'aria-hidden': 'true' }, d)),
        cells,
      ),
    );
  }

  render();

  return {
    get range() { return range; },
    reset() {
      range = null;
      viewStart = firstView;
      render();
      onChange(range);
    },
    render,
  };
}

// Viikkokalenteri, jota sekä esihenkilö että siivooja käyttävät.
// Sivu kertoo, mitkä vuorot näytetään (getShifts), miltä kortti näyttää (card)
// ja mitä yhteenvetoriville kirjoitetaan (summary). Kalenteri hoitaa loput.
// onRender (valinnainen) kutsutaan aina, kun näkyvä viikko piirretään, esim. sivupaneelin päivitystä varten.
//
// Sivulla pitää olla elementit: week-number, week-range, week-stats, week-grid,
// prev-week, this-week ja next-week.

import { addDays, isoWeekNumber, startOfWeek, toDateString } from './schedule.js';
import { el, formatDayMonth, WEEKDAY_LONG, WEEKDAY_SHORT } from './dom.js';

export function createWeekView({ getShifts, card, summary, onRender }) {
  let weekStart = startOfWeek(new Date());

  function render() {
    const shifts = getShifts(weekStart);
    const sunday = addDays(weekStart, 6);
    const today = toDateString(new Date());

    document.getElementById('week-number').textContent = isoWeekNumber(weekStart);
    document.getElementById('week-range').textContent =
      `${formatDayMonth(weekStart)}–${formatDayMonth(sunday)}${sunday.getFullYear()}`;
    document.getElementById('week-stats').textContent = summary(shifts);

    const grid = document.getElementById('week-grid');
    grid.replaceChildren();

    for (let i = 0; i < 7; i++) {
      const day = addDays(weekStart, i);
      const date = toDateString(day);
      const dayShifts = shifts.filter((s) => s.date === date);
      const isToday = date === today;

      grid.append(
        el('section', { class: `day${isToday ? ' day--today' : ''}`, 'aria-label': `${WEEKDAY_LONG[i]} ${formatDayMonth(day)}` },
          el('h2', { class: 'day-title' },
            el('span', { class: 'day-name' }, WEEKDAY_SHORT[i]),
            ` ${formatDayMonth(day)}`,
            isToday ? el('span', { class: 'today-badge' }, 'tänään') : null,
          ),
          dayShifts.length === 0
            ? el('p', { class: 'day-empty' }, 'Ei vuoroja')
            : el('ul', { class: 'shift-list' }, dayShifts.map(card)),
        ),
      );
    }

    onRender?.(weekStart, shifts);
  }

  function goTo(newStart) {
    weekStart = newStart;
    render();
  }

  document.getElementById('prev-week').addEventListener('click', () => goTo(addDays(weekStart, -7)));
  document.getElementById('next-week').addEventListener('click', () => goTo(addDays(weekStart, 7)));
  document.getElementById('this-week').addEventListener('click', () => goTo(startOfWeek(new Date())));

  return { render };
}

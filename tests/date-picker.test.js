// Päivävälin valinnan testit. Aja projektin juuresta komennolla npm test.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { nextRange, rangeLength } from '../js/date-picker.js';

test('ensimmäinen klikkaus valitsee yhden päivän', () => {
  assert.deepEqual(nextRange(null, '2026-12-01'), { start: '2026-12-01', end: '2026-12-01' });
});

test('toinen klikkaus myöhempään päivään laajentaa välin', () => {
  const r = nextRange({ start: '2026-12-01', end: '2026-12-01' }, '2026-12-03');
  assert.deepEqual(r, { start: '2026-12-01', end: '2026-12-03' });
  assert.equal(rangeLength(r), 3);
});

test('klikkaus aiempaan päivään aloittaa uuden valinnan', () => {
  assert.deepEqual(
    nextRange({ start: '2026-12-03', end: '2026-12-03' }, '2026-12-01'),
    { start: '2026-12-01', end: '2026-12-01' },
  );
});

test('valmiin välin jälkeen klikkaus aloittaa uuden valinnan', () => {
  assert.deepEqual(
    nextRange({ start: '2026-12-01', end: '2026-12-03' }, '2026-12-05'),
    { start: '2026-12-05', end: '2026-12-05' },
  );
});

test('estettyä päivää ei voi valita, eikä väli hyppää sen yli', () => {
  const blocked = (d) => d === '2026-12-02';
  assert.equal(nextRange(null, '2026-12-02', blocked), null);
  assert.deepEqual(
    nextRange({ start: '2026-12-01', end: '2026-12-01' }, '2026-12-04', blocked),
    { start: '2026-12-04', end: '2026-12-04' },
  );
});

test('väli voi jatkua kuukauden vaihteen yli', () => {
  const r = nextRange({ start: '2026-11-29', end: '2026-11-29' }, '2026-12-02');
  assert.equal(rangeLength(r), 4);
});

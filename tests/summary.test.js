// Siivoojan viikkokoonnin testit. Aja projektin juuresta komennolla npm test.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { keysHeldBy, nextShift, weekSummary } from '../js/summary.js';
import { parseDate } from '../js/schedule.js';
import { sampleData } from '../js/data.js';

const MONDAY = parseDate('2026-11-30');
const fresh = () => structuredClone(sampleData);

test('tunnit ja vuorot lasketaan omista vuoroista', () => {

  // Heta: Kahvila Kaneli ma–pe 20–21 = 5 vuoroa, 5 h. Sopimus 10 h/vko.

  const s = weekSummary(fresh(), 'u4', MONDAY);
  assert.equal(s.shiftCount, 5);
  assert.equal(s.minutes, 300);
  assert.equal(s.targetMinutes, 600);
  assert.equal(s.workDays, 5);
  assert.deepEqual(s.sites, [{ siteId: 's4', visits: 5, minutes: 300 }]);
});

test('hyväksytty sijaisuus lisää tunteja, odottava pyyntö ei', () => {
  const data = fresh();
  data.absences.push({ id: 'a1', employeeId: 'u3', startDate: '2026-12-01', endDate: '2026-12-04', reason: 'sairas' });
  data.shiftOverrides['c1@2026-12-01'] = { type: 'substitute', employeeId: 'u4', accepted: false, declines: [] };

  let s = weekSummary(data, 'u4', MONDAY);
  assert.equal(s.minutes, 300);
  assert.equal(s.pendingCount, 1);

  data.shiftOverrides['c1@2026-12-01'].accepted = true;
  s = weekSummary(data, 'u4', MONDAY);
  assert.equal(s.minutes, 420);
  assert.equal(s.substitutionCount, 1);
  assert.equal(s.pendingCount, 0);
  assert.equal(s.sites[0].siteId, 's4', 'eniten käydyt kohteet ensin');
});

test('poissaolo vähentää tunteja ja näkyy menetettyinä vuoroina', () => {
  const data = fresh();
  data.absences.push({ id: 'a1', employeeId: 'u3', startDate: '2026-12-01', endDate: '2026-12-04', reason: 'sairas' });
  const s = weekSummary(data, 'u3', MONDAY);
  assert.equal(s.shiftCount, 0);
  assert.equal(s.missedShifts, 2);
  assert.equal(s.absentDays, 4);
});

test('seuraava vuoro: käynnissä oleva lasketaan, päättynyt ei', () => {
  const data = fresh();

  // Heta siivoaa Kanelin ma 20–21.

  assert.equal(nextShift(data, 'u4', new Date(2026, 10, 30, 12, 0)).date, '2026-11-30');
  assert.equal(nextShift(data, 'u4', new Date(2026, 10, 30, 20, 30)).date, '2026-11-30', 'käynnissä');
  assert.equal(nextShift(data, 'u4', new Date(2026, 10, 30, 21, 5)).date, '2026-12-01', 'päättynyt');
});

test('seuraava vuoro ohittaa poissaolon', () => {
  const data = fresh();
  data.absences.push({ id: 'a1', employeeId: 'u3', startDate: '2026-12-01', endDate: '2026-12-01', reason: 'sairas' });

  // Raimo: ti 1.12. sairas, seuraava on pe 4.12.

  assert.equal(nextShift(data, 'u3', new Date(2026, 10, 30, 12, 0)).date, '2026-12-04');
});

test('avaimet hallussa', () => {
  assert.deepEqual(keysHeldBy(fresh(), 'u3').map((k) => k.code), ['A-17']);
  assert.deepEqual(keysHeldBy(fresh(), 'u4'), []);
});

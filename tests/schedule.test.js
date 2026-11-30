// Vuorojen luonnin testit. Aja projektin juuresta komennolla npm test.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  isoWeekday,
  toDateString,
  parseDate,
  startOfWeek,
  addMinutes,
  generateWeekShifts,
  isoWeekNumber,
  findConflicts,
} from '../js/schedule.js';
import { sampleData } from '../js/data.js';

// 30.11.2026 on maanantai.

const MONDAY = parseDate('2026-11-30');

test('viikonpäivät numeroidaan maanantaista (1) sunnuntaihin (7)', () => {
  assert.equal(isoWeekday(parseDate('2026-11-30')), 1);
  assert.equal(isoWeekday(parseDate('2026-12-06')), 7);
});

test('viikko alkaa maanantaista, myös kun lähtöpäivä on sunnuntai', () => {
  assert.equal(toDateString(startOfWeek(parseDate('2026-12-03'))), '2026-11-30');
  assert.equal(toDateString(startOfWeek(parseDate('2026-12-06'))), '2026-11-30');
});

test('viikko voi vaihtua kuukauden ja vuoden yli', () => {

  // 1.1.2027 on perjantai, viikon maanantai on vielä joulukuussa.

  assert.equal(toDateString(startOfWeek(parseDate('2027-01-01'))), '2026-12-28');
});

test('lopetusaika lasketaan kestosta, myös keskiyön yli', () => {
  assert.equal(addMinutes('17:00', 120), '19:00');
  assert.equal(addMinutes('18:00', 90), '19:30');
  assert.equal(addMinutes('23:30', 60), '00:30');
});

test('sopimus tuottaa vuoron vain oikeille viikonpäiville', () => {
  const contracts = [{ id: 'c1', siteId: 's1', weekdays: [2, 5], start: '17:00', durationMin: 120, employeeId: 'u3' }];
  const shifts = generateWeekShifts(contracts, MONDAY);

  // Tiistai ja perjantai.

  assert.deepEqual(shifts.map((s) => s.date), ['2026-12-01', '2026-12-04']);
  assert.deepEqual(shifts[0], {
    id: 'c1@2026-12-01',
    contractId: 'c1',
    siteId: 's1',
    employeeId: 'u3',
    date: '2026-12-01',
    start: '17:00',
    end: '19:00',
    durationMin: 120,
  });
});

test('vuorot ovat aikajärjestyksessä päivän ja kellonajan mukaan', () => {
  const shifts = generateWeekShifts(sampleData.contracts, MONDAY);
  const keys = shifts.map((s) => s.date + s.start);
  assert.deepEqual(keys, [...keys].sort());
});

test('esimerkkidatasta syntyy oikea määrä vuoroja viikossa', () => {
  const shifts = generateWeekShifts(sampleData.contracts, MONDAY);
  const expected = sampleData.contracts.reduce((sum, c) => sum + c.weekdays.length, 0);
  assert.equal(shifts.length, expected);
});

test('vuoron tunniste on sama joka kerta, jotta poikkeukset voi liittää siihen', () => {
  const first = generateWeekShifts(sampleData.contracts, MONDAY).map((s) => s.id);
  const second = generateWeekShifts(sampleData.contracts, parseDate('2026-12-03')).map((s) => s.id);
  assert.deepEqual(first, second);
  assert.equal(new Set(first).size, first.length, 'tunnisteet ovat yksilöllisiä');
});

test('tyhjä sopimuslista ei tuota vuoroja', () => {
  assert.deepEqual(generateWeekShifts([], MONDAY), []);
});

test('ISO-viikkonumero, myös vuodenvaihteessa', () => {
  assert.equal(isoWeekNumber(parseDate('2026-11-30')), 49);

  // Vuonna 2026 on 53 viikkoa, ja sunnuntai 3.1.2027 kuuluu vielä sen viimeiseen viikkoon.

  assert.equal(isoWeekNumber(parseDate('2026-12-31')), 53);
  assert.equal(isoWeekNumber(parseDate('2027-01-03')), 53);
  assert.equal(isoWeekNumber(parseDate('2027-01-04')), 1);
});

test('sopimus ei tuota vuoroja ennen alkupäiväänsä', () => {
  const contracts = [{ id: 'c9', siteId: 's1', weekdays: [1, 3, 5], start: '08:00', durationMin: 60, employeeId: 'u2', startDate: '2026-12-02' }];
  const shifts = generateWeekShifts(contracts, MONDAY);

  // Maanantai 30.11. jää pois, koska sopimus alkaa vasta 2.12.

  assert.deepEqual(shifts.map((s) => s.date), ['2026-12-02', '2026-12-04']);
});

// Raimolla (u3) on sopimus ti ja pe klo 17-19.

const RAIMO = { id: 'c1', siteId: 's1', weekdays: [2, 5], start: '17:00', durationMin: 120, employeeId: 'u3' };

test('päällekkäinen vuoro samalle työntekijälle havaitaan', () => {
  const candidate = { siteId: 's2', weekdays: [5], start: '18:00', durationMin: 60, employeeId: 'u3' };
  const conflicts = findConflicts([RAIMO], candidate);
  assert.equal(conflicts.length, 1);
  assert.deepEqual(conflicts[0].weekdays, [5]);
});

test('peräkkäiset vuorot eivät ole päällekkäisiä', () => {
  const candidate = { siteId: 's2', weekdays: [2], start: '19:00', durationMin: 60, employeeId: 'u3' };
  assert.deepEqual(findConflicts([RAIMO], candidate), []);
});

test('eri viikonpäivä, eri työntekijä tai nimeämätön tekijä ei ole päällekkäisyys', () => {
  const base = { siteId: 's2', start: '17:30', durationMin: 60 };
  assert.deepEqual(findConflicts([RAIMO], { ...base, weekdays: [3], employeeId: 'u3' }), []);
  assert.deepEqual(findConflicts([RAIMO], { ...base, weekdays: [2], employeeId: 'u4' }), []);
  assert.deepEqual(findConflicts([RAIMO], { ...base, weekdays: [2], employeeId: null }), []);
});

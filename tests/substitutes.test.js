// Poissaolojen ja sijaisehdotusten testit. Aja projektin juuresta komennolla npm test.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { answerRequest, findAbsence, resolveShift, suggestSubstitutes, keyStatus } from '../js/substitutes.js';
import { generateShifts, parseDate } from '../js/schedule.js';
import { sampleData } from '../js/data.js';

// Raimo (u3) siivoaa Toimisto Kuusen (s1) tiistaisin ja perjantaisin 17–19. Avain A-17 on hänellä.

const TUESDAY = '2026-12-01';
const FRIDAY = '2026-12-04';

function freshData(changes = {}) {
  return { ...structuredClone(sampleData), ...changes };
}

const raimoSick = (from = TUESDAY, to = FRIDAY) => ({
  id: 'a1', employeeId: 'u3', startDate: from, endDate: to, reason: 'sairas',
});

// Toimisto Kuusen vuoro annettuna päivänä, poikkeukset huomioiden.

function officeShift(data, date) {
  const shift = generateShifts(data.contracts, parseDate(date), 1).find((s) => s.contractId === 'c1');
  return resolveShift(shift, data);
}

const names = (list) => list.map((c) => c.employee.username);

test('poissaolo koskee alku- ja loppupäivää sekä niiden välisiä päiviä', () => {
  const absences = [raimoSick('2026-12-01', '2026-12-03')];
  assert.ok(findAbsence(absences, 'u3', '2026-12-01'));
  assert.ok(findAbsence(absences, 'u3', '2026-12-03'));
  assert.equal(findAbsence(absences, 'u3', '2026-12-04'), null);
  assert.equal(findAbsence(absences, 'u4', '2026-12-02'), null);
});

test('ilman poissaoloja vuoro on kunnossa', () => {
  assert.equal(officeShift(freshData(), TUESDAY).status, 'ok');
});

test('sairastuneen vuoro jää ilman tekijää', () => {
  const shift = officeShift(freshData({ absences: [raimoSick()] }), TUESDAY);
  assert.equal(shift.status, 'uncovered');
  assert.equal(shift.employeeId, null);
  assert.equal(shift.absentEmployeeId, 'u3');
  assert.equal(shift.originalEmployeeId, 'u3');
});

test('sijaisuuspyyntö odottaa työntekijän vahvistusta', () => {
  const data = freshData({ absences: [raimoSick()], shiftOverrides: { [`c1@${TUESDAY}`]: { type: 'substitute', employeeId: 'u4', accepted: false } } });
  const shift = officeShift(data, TUESDAY);
  assert.equal(shift.status, 'pending');
  assert.equal(shift.pendingEmployeeId, 'u4');
  assert.equal(shift.employeeId, null, 'vuoro ei ole vielä katettu');
});

test('hyväksytty sijaisuus kattaa vuoron', () => {
  const data = freshData({ absences: [raimoSick()], shiftOverrides: { [`c1@${TUESDAY}`]: { type: 'substitute', employeeId: 'u4', accepted: true } } });
  const shift = officeShift(data, TUESDAY);
  assert.equal(shift.status, 'substituted');
  assert.equal(shift.employeeId, 'u4');
});

test('jos sijainenkin sairastuu, vuoro on taas auki', () => {
  const data = freshData({
    absences: [raimoSick(), { id: 'a2', employeeId: 'u4', startDate: TUESDAY, endDate: TUESDAY, reason: 'sairas' }],
    shiftOverrides: { [`c1@${TUESDAY}`]: { type: 'substitute', employeeId: 'u4', accepted: true } },
  });
  assert.equal(officeShift(data, TUESDAY).status, 'uncovered');
});

test('siirrettäväksi merkitty käynti ei ole auki eikä katettu', () => {
  const data = freshData({ absences: [raimoSick()], shiftOverrides: { [`c1@${TUESDAY}`]: { type: 'postponed' } } });
  assert.equal(officeShift(data, TUESDAY).status, 'postponed');
});

test('avain jää sairastuneelle: järjestelmä huomaa sen', () => {
  const data = freshData({ absences: [raimoSick()] });
  const info = keyStatus(officeShift(data, TUESDAY), data);
  assert.equal(info.key.code, 'A-17');
  assert.equal(info.holderAbsent, true);
});

test('sairastunut ei ole oman vuoronsa sijaisehdokas', () => {
  const data = freshData({ absences: [raimoSick()] });
  const { available, unavailable } = suggestSubstitutes(officeShift(data, TUESDAY), data);
  assert.ok(!names(available).includes('raimo'));
  assert.ok(!names(unavailable).includes('raimo'));
});

test('kohteen tunteva sijainen on listan kärjessä perusteluineen', () => {
  const data = freshData({ absences: [raimoSick()] });
  const { available } = suggestSubstitutes(officeShift(data, TUESDAY), data);

  // Heta on käynyt kohteessa 6 kertaa, Aamos kerran, Soili ei koskaan.

  assert.deepEqual(names(available), ['heta', 'aamos', 'soili']);
  assert.ok(available[0].reasons.some((r) => r.text === 'Käynyt kohteessa 6 kertaa' && r.tone === 'plus'));
  assert.ok(available[2].reasons.some((r) => r.tone === 'minus' && r.text.startsWith('Ei ole käynyt')));
});

test('avaimen haltija nousee kärkeen', () => {
  const data = freshData({ absences: [raimoSick()] });

  // Avain A-17 on Aamoksella.

  data.keys.find((k) => k.code === 'A-17').holder = 'u5';
  const { available } = suggestSubstitutes(officeShift(data, TUESDAY), data);
  assert.equal(available[0].employee.username, 'aamos');
  assert.ok(available[0].reasons.some((r) => r.text === 'Avain A-17 hallussa'));
});

test('päällekkäinen vuoro estää sijaisuuden ja syy kerrotaan', () => {

  // Perjantaina Soili siivoaa Hymyn 18.00–19.30, joka menee päällekkäin 17–19 vuoron kanssa.

  const data = freshData({ absences: [raimoSick()] });
  const { available, unavailable } = suggestSubstitutes(officeShift(data, FRIDAY), data);
  assert.ok(!names(available).includes('soili'));
  const soili = unavailable.find((u) => u.employee.username === 'soili');
  assert.match(soili.reason, /päällekkäinen vuoro: Hammaslääkäriasema Hymy 18\.00–19\.30/);
});

test('poissaoleva työntekijä ei ole käytettävissä', () => {
  const data = freshData({
    absences: [raimoSick(), { id: 'a2', employeeId: 'u4', startDate: TUESDAY, endDate: TUESDAY, reason: 'loma' }],
  });
  const { unavailable } = suggestSubstitutes(officeShift(data, TUESDAY), data);
  assert.equal(unavailable.find((u) => u.employee.username === 'heta').reason, 'lomalla tänä päivänä');
});

test('liian lyhyt siirtymäaika ja liian pitkä työpäivä huomioidaan', () => {
  const data = freshData({ absences: [raimoSick()] });

  // Aamoksella on tiistaina vuoro 10.00–16.50: 10 min siirtymä ja päivä venyisi yli 8 tunnin.

  data.contracts.push({ id: 'cx', siteId: 's3', weekdays: [2], start: '10:00', durationMin: 410, employeeId: 'u5' });
  const { available } = suggestSubstitutes(officeShift(data, TUESDAY), data);
  const aamos = available.find((c) => c.employee.username === 'aamos');
  assert.ok(aamos.reasons.some((r) => r.text === 'Vain 10 min siirtymäaikaa toiseen kohteeseen'));
  assert.ok(aamos.reasons.some((r) => r.text.startsWith('Työpäivä venyisi')));
  assert.equal(available.at(-1).employee.username, 'aamos', 'putoaa listan viimeiseksi');
});

test('työntekijä hyväksyy pyynnön: vuoro katettu', () => {
  const request = { type: 'substitute', employeeId: 'u4', accepted: false };
  const answered = answerRequest(request, 'u4', true);
  assert.equal(answered.accepted, true);
  const data = freshData({ absences: [raimoSick()], shiftOverrides: { [`c1@${TUESDAY}`]: answered } });
  assert.equal(officeShift(data, TUESDAY).status, 'substituted');
});

test('työntekijä kieltäytyy: vuoro aukeaa, eikä häntä ehdoteta uudelleen', () => {
  const request = { type: 'substitute', employeeId: 'u4', accepted: false };
  assert.throws(() => answerRequest(request, 'u4', false), 'syy on pakollinen');
  const answered = answerRequest(request, 'u4', false, { reason: 'tunnit', note: 'Pääsisin klo 18 jälkeen.' });
  const data = freshData({ absences: [raimoSick()], shiftOverrides: { [`c1@${TUESDAY}`]: answered } });
  const shift = officeShift(data, TUESDAY);
  assert.equal(shift.status, 'uncovered');
  assert.deepEqual(shift.declinedBy, ['u4']);

  const { available, unavailable } = suggestSubstitutes(shift, data);
  assert.ok(!names(available).includes('heta'));
  assert.equal(unavailable.find((u) => u.employee.username === 'heta').reason, 'kieltäytyi: tunnit täynnä – "Pääsisin klo 18 jälkeen."');
});

test('vain pyynnön saanut voi vastata siihen', () => {
  const request = { type: 'substitute', employeeId: 'u4', accepted: false };
  assert.throws(() => answerRequest(request, 'u5', true));
  assert.throws(() => answerRequest({ ...request, accepted: true }, 'u4', true), 'jo hyväksyttyyn ei voi vastata');
});

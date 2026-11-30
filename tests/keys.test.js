// Kulkutietojen ja avainten luovutuksen testit. Aja projektin juuresta komennolla npm test.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  accessWindow,
  canSeeAccess,
  confirmHandover,
  keyHandovers,
  moveKey,
  openThreadsFor,
  replyTo,
  threadOf,
} from '../js/keys.js';
import { generateShifts, parseDate } from '../js/schedule.js';
import { resolveShift } from '../js/substitutes.js';
import { sampleData } from '../js/data.js';

const fresh = () => ({ ...structuredClone(sampleData), messages: [] });

// Apufunktio ajanhetkelle joulukuussa 2026: at(1, 17) on 1.12. klo 17.00.

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m);

// Raimon (u3) vuoro Toimisto Kuusessa ti 1.12. klo 17–19. Avain A-17 on Raimolla.

function officeShift(data) {
  const shift = generateShifts(data.contracts, parseDate('2026-12-01'), 1).find((s) => s.contractId === 'c1');
  return resolveShift(shift, data);
}

test('kulkutiedot avautuvat tuntia ennen vuoroa ja sulkeutuvat vuoron päättyessä', () => {
  const shift = officeShift(fresh());
  assert.equal(accessWindow(shift, at(1, 15, 59)).open, false);
  assert.equal(accessWindow(shift, at(1, 16, 0)).open, true);
  assert.equal(accessWindow(shift, at(1, 19, 0)).open, true);
  assert.equal(accessWindow(shift, at(1, 19, 1)).open, false);
});

test('vain vuoron tekijä näkee kulkutiedot', () => {
  const data = fresh();
  const shift = officeShift(data);
  assert.equal(canSeeAccess(shift, 'u3', at(1, 17)), true);
  assert.equal(canSeeAccess(shift, 'u4', at(1, 17)), false);
});

test('sairastunut menettää kulkuoikeuden, hyväksynyt sijainen saa sen', () => {
  const data = fresh();
  data.absences.push({ id: 'a1', employeeId: 'u3', startDate: '2026-12-01', endDate: '2026-12-01', reason: 'sairas' });
  data.shiftOverrides['c1@2026-12-01'] = { type: 'substitute', employeeId: 'u4', accepted: false, declines: [] };
  assert.equal(canSeeAccess(officeShift(data), 'u3', at(1, 17)), false);
  assert.equal(canSeeAccess(officeShift(data), 'u4', at(1, 17)), false, 'ei vielä ennen hyväksyntää');

  data.shiftOverrides['c1@2026-12-01'].accepted = true;
  assert.equal(canSeeAccess(officeShift(data), 'u4', at(1, 17)), true);
});

test('ei luovutustarvetta, kun avaimen haltija tekee seuraavan vuoron itse', () => {
  assert.deepEqual(keyHandovers(fresh(), 'u3', new Date(2026, 10, 30, 12)), []);
});

test('sairastuneen avain pitää luovuttaa esihenkilölle, jos sijaista ei ole vielä', () => {
  const data = fresh();
  data.absences.push({ id: 'a1', employeeId: 'u3', startDate: '2026-12-01', endDate: '2026-12-04', reason: 'sairas' });
  const [need] = keyHandovers(data, 'u3', new Date(2026, 10, 30, 12));
  assert.equal(need.key.code, 'A-17');
  assert.equal(need.shift.date, '2026-12-01');
  assert.equal(need.toId, 'u1');
  assert.equal(need.toSupervisor, true);
});

test('hyväksytty sijainen on avaimen vastaanottaja', () => {
  const data = fresh();
  data.absences.push({ id: 'a1', employeeId: 'u3', startDate: '2026-12-01', endDate: '2026-12-04', reason: 'sairas' });
  data.shiftOverrides['c1@2026-12-01'] = { type: 'substitute', employeeId: 'u4', accepted: true, declines: [] };
  const [need] = keyHandovers(data, 'u3', new Date(2026, 10, 30, 12));
  assert.equal(need.toId, 'u4');
  assert.equal(need.toSupervisor, false);
});

test('vastaanottaja kuittaa avaimen: haltija vaihtuu ja historia kirjataan', () => {
  const data = fresh();
  data.messages.push({ id: 'm1', keyId: 'k1', fromId: 'u3', toId: 'u4', text: 'Tuon avaimen klo 16.' });
  const result = confirmHandover(data, 'm1', 'u4', at(1, 15));
  const key = result.keys.find((k) => k.id === 'k1');
  assert.equal(key.holder, 'u4');
  assert.equal(key.history.at(-1).from, 'u3');
  assert.ok(result.messages[0].confirmedAt);
  assert.equal(data.keys.find((k) => k.id === 'k1').holder, 'u3', 'alkuperäinen data ei muutu');
});

test('esihenkilön kuittaama avain menee toimistolle', () => {
  const data = fresh();
  data.messages.push({ id: 'm1', keyId: 'k1', fromId: 'u3', toId: 'u1', text: 'Tuon avaimen toimistolle.' });
  assert.equal(confirmHandover(data, 'm1', 'u1').keys.find((k) => k.id === 'k1').holder, 'toimisto');
});

test('vain viestin vastaanottaja voi kuitata, eikä kahdesti', () => {
  const data = fresh();
  data.messages.push({ id: 'm1', keyId: 'k1', fromId: 'u3', toId: 'u4', text: '...' });
  assert.throws(() => confirmHandover(data, 'm1', 'u5'));
  const once = { ...data, ...confirmHandover(data, 'm1', 'u4') };
  assert.throws(() => confirmHandover(once, 'm1', 'u4'));
});

test('esihenkilö siirtää avaimen: historiaan kirjataan kuka, mistä, mihin ja milloin', () => {
  const data = fresh();
  const keys = moveKey(data.keys, 'k1', 'toimisto', 'u1', at(1, 9));
  const key = keys.find((k) => k.id === 'k1');
  assert.equal(key.holder, 'toimisto');
  assert.deepEqual(key.history.at(-1), { from: 'u3', to: 'toimisto', by: 'u1', at: at(1, 9).toISOString() });
});

test('kadonneeksi merkitty avain näkyy sijaisikkunan varoituksena', () => {
  const data = fresh();
  data.keys = moveKey(data.keys, 'k1', 'kadonnut', 'u1');
  assert.equal(data.keys.find((k) => k.id === 'k1').holder, 'kadonnut');

  // Kadonnutta avainta ei tarvitse luovuttaa kenellekään.

  assert.deepEqual(keyHandovers(data, 'u3', new Date(2026, 10, 30, 12)), []);
});

test('siirto samalle haltijalle ei kirjaa turhaa historiaa', () => {
  const data = fresh();
  assert.equal(moveKey(data.keys, 'k1', 'u3', 'u1'), data.keys);
});

// Raimo kysyy Hetalta, miten avain luovutetaan.

const question = { id: 'm1', keyId: 'k1', shiftId: 'c1@2026-12-01', fromId: 'u3', toId: 'u4', text: 'Miten sovitaan?', sentAt: '2026-11-30T10:00:00Z' };

test('vastaanottaja voi vastata, ja vastaus menee lähettäjälle samaan keskusteluun', () => {
  const reply = replyTo([question], 'm1', 'u4', 'Haen sen huomenna klo 16.', at(1, 9));
  assert.equal(reply.threadId, 'm1');
  assert.equal(reply.toId, 'u3');
  assert.equal(reply.keyId, 'k1');
  assert.deepEqual(threadOf([reply, question], 'm1').map((m) => m.id), ['m1', reply.id]);
});

test('keskustelu näkyy molemmille, kun heille on kirjoitettu', () => {
  const messages = [question];
  assert.deepEqual(openThreadsFor(messages, 'u4').map((m) => m.id), ['m1']);
  assert.deepEqual(openThreadsFor(messages, 'u3'), [], 'Raimolle ei ole vielä vastattu');

  messages.push(replyTo(messages, 'm1', 'u4', 'Haen sen huomenna.', at(1, 9)));
  assert.deepEqual(openThreadsFor(messages, 'u3').map((m) => m.id), ['m1']);
});

test('ulkopuolinen ei voi vastata, eikä kuitattuun keskusteluun voi vastata', () => {
  assert.throws(() => replyTo([question], 'm1', 'u5', 'Hei'));
  assert.throws(() => replyTo([{ ...question, confirmedAt: '2026-12-01T08:00:00Z' }], 'm1', 'u4', 'Hei'));
});

test('kuitattu keskustelu ei ole enää avoin', () => {
  const data = fresh();
  data.messages.push(question, replyTo([question], 'm1', 'u4', 'Haen sen.', at(1, 9)));
  const done = { ...data, ...confirmHandover(data, 'm1', 'u4') };
  assert.deepEqual(openThreadsFor(done.messages, 'u4'), []);
  assert.deepEqual(openThreadsFor(done.messages, 'u3'), []);
});

// Uuden sopimuksen tekijäehdotuksen testit. Aja projektin juuresta komennolla npm test.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { suggestForContract } from '../js/substitutes.js';
import { sampleData } from '../js/data.js';

const fresh = () => structuredClone(sampleData);
const names = (list) => list.map((c) => c.employee.username);

// Uusi kohde, jolle tarvitaan siivooja keskiviikkoisin klo 8–10.

const newContract = { id: 'cnew', siteId: 'sx', weekdays: [3], start: '08:00', durationMin: 120 };

test('päällekkäinen sopimus estää ehdotuksen ja syy kerrotaan', () => {

  // Soili siivoaa Hymyn ma, ke ja pe klo 18–19.30.

  const evening = { ...newContract, start: '18:30', durationMin: 60 };
  const { available, unavailable } = suggestForContract(fresh(), evening);
  assert.ok(!names(available).includes('soili'));
  assert.match(unavailable.find((u) => u.employee.username === 'soili').reason, /päällekkäinen sopimus: Hammaslääkäriasema Hymy ke klo 18\.00–19\.30/);
});

test('vapaat sopimustunnit nostavat ehdotusta, ylitys laskee', () => {

  // Aamoksella ei ole sopimuksia, ja hänen viikkotuntinsa ovat suurimmat. Raimon tunnit ovat pienimmät.

  const { available } = suggestForContract(fresh(), newContract);
  assert.equal(available[0].employee.username, 'aamos');
  assert.ok(available[0].reasons.some((r) => r.tone === 'plus' && r.text.startsWith('Sopimustunneista vapaana')));

  const big = { ...newContract, weekdays: [1, 2, 3, 4, 5], durationMin: 180 };
  const raimo = suggestForContract(fresh(), big).available.find((c) => c.employee.username === 'raimo');
  assert.ok(raimo.reasons.some((r) => r.tone === 'minus' && r.text.startsWith('Ylittäisi sopimustunnit')));
});

test('kohteen tuntija ja avaimen haltija nousevat, kun kohde on tuttu', () => {

  // Toimisto Kuusi: Raimo on käynyt siellä usein ja avain on hänellä.

  const office = { ...newContract, siteId: 's1' };
  const raimo = suggestForContract(fresh(), office).available.find((c) => c.employee.username === 'raimo');
  assert.ok(raimo.reasons.some((r) => r.text === 'Avain A-17 hallussa'));
  assert.ok(raimo.reasons.some((r) => r.text.startsWith('Käynyt kohteessa')));
});

test('tiukka siirtymä samana päivänä huomioidaan', () => {

  // Heta siivoaa Kanelin arkisin klo 20–21. Uusi vuoro päättyy klo 19.45.

  const late = { ...newContract, start: '18:45', durationMin: 60 };
  const heta = suggestForContract(fresh(), late).available.find((c) => c.employee.username === 'heta');
  assert.ok(heta.reasons.some((r) => r.text.startsWith('Tiukka siirtymä') && r.text.includes('ke')));
});

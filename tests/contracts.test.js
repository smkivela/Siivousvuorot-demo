// Sopimuksen ja kohteen muokkauksen testit. Aja projektin juuresta komennolla npm test.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { applyEdit, parseTasks } from '../js/contracts.js';
import { sampleData } from '../js/data.js';

const fresh = () => structuredClone(sampleData);

// Toimisto Kuusen sopimus (c1) sellaisenaan muokkausikkunan muodossa.

function officeEdit(changes = {}) {
  const site = sampleData.sites.find((s) => s.id === 's1');
  return {
    contractId: 'c1',
    contract: { weekdays: [2, 5], start: '17:00', durationMin: 120, employeeId: 'u3' },
    site: {
      name: site.name,
      address: site.address,
      instructions: site.instructions,
      contactName: site.contact.name,
      contactRole: site.contact.role,
      tasksText: site.tasks.join('\n'),
      doorCode: site.accessInfo.doorCode,
      alarmCode: site.accessInfo.alarmCode,
    },
    removeComments: [],
    newComment: null,
    ...changes,
  };
}

test('tehtävät luetaan riveittäin ja tyhjät rivit ohitetaan', () => {
  assert.deepEqual(parseTasks('Lattiat\n\n  WC-tilat  \n'), ['Lattiat', 'WC-tilat']);
});

test('tilaajan uusi merkintä lisätään ensimmäiseksi päivämäärän kanssa', () => {
  const edit = officeEdit({ newComment: { from: 'tilaaja', author: 'Minna Koski, toimistopäällikkö', text: 'Keittiön lattia vahataan perjantaina.' } });
  const { data } = applyEdit(fresh(), edit, new Date(2026, 11, 1));
  const comments = data.sites.find((s) => s.id === 's1').comments;
  assert.equal(comments[0].text, 'Keittiön lattia vahataan perjantaina.');
  assert.equal(comments[0].from, 'tilaaja');
  assert.equal(comments[0].date, new Date(2026, 11, 1).toISOString().slice(0, 10));
  assert.equal(comments.length, 3);
});

test('merkinnän voi poistaa', () => {
  const { data } = applyEdit(fresh(), officeEdit({ removeComments: [0] }));
  assert.equal(data.sites.find((s) => s.id === 's1').comments.length, 1);
});

test('aikaa voi muuttaa, mutta päällekkäinen vuoro samalle siivoojalle estetään', () => {

  // Raimolla ei ole muita sopimuksia, joten aikamuutos onnistuu.

  const moved = applyEdit(fresh(), officeEdit({ contract: { weekdays: [2, 5], start: '15:00', durationMin: 120, employeeId: 'u3' } }));
  assert.equal(moved.data.contracts.find((c) => c.id === 'c1').start, '15:00');

  // Heta siivoaa Kanelin arkisin klo 20–21, joten hänelle ei voi antaa vuoroa klo 19.30–21.30.

  const clash = applyEdit(fresh(), officeEdit({ contract: { weekdays: [2, 5], start: '19:30', durationMin: 120, employeeId: 'u4' } }));
  assert.equal(clash.error, 'conflict');
  assert.equal(clash.conflicts[0].contract.id, 'c4');
});

test('tyhjä ovikoodi poistaa kulkutiedot, ja nimi on pakollinen', () => {
  const edit = officeEdit();
  edit.site.doorCode = '';
  assert.equal(applyEdit(fresh(), edit).data.sites.find((s) => s.id === 's1').accessInfo, null);

  edit.site.name = '  ';
  assert.equal(applyEdit(fresh(), edit).error, 'Kohteella pitää olla nimi.');
});

test('alkuperäinen data ei muutu', () => {
  const data = fresh();
  applyEdit(data, officeEdit({ removeComments: [0, 1] }));
  assert.equal(data.sites.find((s) => s.id === 's1').comments.length, 2);
});

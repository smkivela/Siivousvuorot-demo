// Avaimet ja kulkutiedot.
//
// 1. accessWindow: kulkutiedot (ovikoodi, hälytyskoodi) näytetään vain vuoron tekijälle
//    ja vain vuoron aikana: tunti ennen alkua → vuoron loppu. "Vähimmät oikeudet" -periaate.
// 2. keyHandovers: löytää avaimet, jotka ovat työntekijällä, vaikka kohteen seuraavan vuoron
//    tekee joku muu. Silloin avain pitää luovuttaa.
// 3. confirmHandover: avaimen vastaanottaja kuittaa avaimen, ja haltija vaihtuu.
//
// Ei käytä selainta, joten sitä voi testata suoraan Nodella.

import { parseDate, toDateString, toMinutes } from './schedule.js';
import { resolvedShifts } from './substitutes.js';

// Kuinka monta minuuttia ennen vuoroa kulkutiedot avautuvat.

const ACCESS_LEAD_MIN = 60;

// Kuinka pitkältä ajalta eteenpäin luovutustarpeita etsitään.

const HANDOVER_LOOKAHEAD_DAYS = 14;

// Vuoron alku ja loppu Date-olioina.

function shiftTimes(shift) {
  const day = parseDate(shift.date);
  const start = new Date(day.getTime());
  start.setMinutes(toMinutes(shift.start));
  const end = new Date(start.getTime() + shift.durationMin * 60000);
  return { start, end };
}

// Kulkutietojen voimassaolo: { open, opensAt, closesAt }.

export function accessWindow(shift, now = new Date()) {
  const { start, end } = shiftTimes(shift);
  const opensAt = new Date(start.getTime() - ACCESS_LEAD_MIN * 60000);
  return { open: now >= opensAt && now <= end, opensAt, closesAt: end };
}

// Kuka vuoron oikeasti tekee: nimetty ja vahvistettu tekijä, muuten null.

export function shiftDoer(shift) {
  return shift.status === 'ok' || shift.status === 'substituted' ? shift.employeeId : null;
}

// Saako käyttäjä nähdä vuoron kulkutiedot juuri nyt?

export function canSeeAccess(shift, userId, now = new Date()) {
  return shiftDoer(shift) === userId && accessWindow(shift, now).open;
}

function supervisorOf(data) {
  return data.users.find((u) => u.role === 'esihenkilo' && u.active) ?? null;
}

// Luovutustarve yhdelle vuorolle: avain on käyttäjällä, mutta vuoron tekee joku muu.
// Palauttaa { key, shift, toId, toSupervisor } tai null.

export function handoverForShift(data, userId, shift) {
  const key = data.keys.find((k) => k.siteId === shift.siteId && k.holder === userId);
  if (!key || shift.status === 'postponed') return null;

  const doer = shiftDoer(shift);
  if (doer === userId) return null;

  // Jos tekijää ei ole vielä vahvistettu, avaimesta sovitaan esihenkilön kanssa.

  const toId = doer ?? supervisorOf(data)?.id ?? null;
  return { key, shift, toId, toSupervisor: !doer };
}

// Kaikki käyttäjän avaimet, jotka pitää luovuttaa ennen kohteen seuraavaa vuoroa.

export function keyHandovers(data, userId, now = new Date()) {
  const today = toDateString(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const upcoming = resolvedShifts(data, now, HANDOVER_LOOKAHEAD_DAYS)
    .filter((s) => s.date > today || toMinutes(s.start) + s.durationMin > nowMin);

  const result = [];
  for (const key of data.keys.filter((k) => k.holder === userId)) {
    const next = upcoming.find((s) => s.siteId === key.siteId && s.status !== 'postponed');
    if (!next) continue;
    const need = handoverForShift(data, userId, next);
    if (need) result.push(need);
  }
  return result;
}

// Vastaanottaja kuittaa avaimen. Palauttaa uudet avaimet ja viestit (alkuperäinen data ei muutu).
// Esihenkilön kuittaama avain menee toimistolle.

export function confirmHandover(data, messageId, receiverId, now = new Date()) {
  const message = data.messages.find((m) => m.id === messageId);
  if (!message || message.threadId || message.toId !== receiverId || message.confirmedAt) {
    throw new Error('Viestiä ei löydy tai se on jo kuitattu.');
  }
  const key = data.keys.find((k) => k.id === message.keyId);
  if (!key || key.holder !== message.fromId) {
    throw new Error('Avain ei ole enää lähettäjällä.');
  }

  const receiver = data.users.find((u) => u.id === receiverId);
  const newHolder = receiver?.role === 'esihenkilo' ? 'toimisto' : receiverId;
  const at = now.toISOString();

  return {
    keys: data.keys.map((k) => (k.id === key.id
      ? { ...k, holder: newHolder, history: [...(k.history ?? []), { from: key.holder, to: newHolder, at }] }
      : k)),
    messages: data.messages.map((m) => (m.id === messageId ? { ...m, confirmedAt: at } : m)),
  };
}

// Esihenkilö siirtää avaimen (toimistolle, työntekijälle) tai merkitsee sen kadonneeksi.
// Palauttaa uudet avaimet; siirto kirjataan historiaan tekijöineen.

export function moveKey(keys, keyId, newHolder, byUserId, now = new Date()) {
  const key = keys.find((k) => k.id === keyId);
  if (!key) throw new Error('Avainta ei löydy.');
  if (key.holder === newHolder) return keys;
  const entry = { from: key.holder, to: newHolder, by: byUserId, at: now.toISOString() };
  return keys.map((k) => (k.id === keyId ? { ...k, holder: newHolder, history: [...(k.history ?? []), entry] } : k));
}

// ---------- VIESTIKESKUSTELUT ----------

// Avaimen luovutuksesta sovitaan keskusteluna. Ensimmäinen viesti aloittaa keskustelun,
// ja vastauksissa on threadId = aloitusviestin tunniste. Kuittaus tehdään aloitusviestiin.

// Keskustelun viestit aikajärjestyksessä, aloitusviesti ensin.

export function threadOf(messages, rootId) {
  return messages
    .filter((m) => m.id === rootId || m.threadId === rootId)
    .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
}

// Avoimet keskustelut, joissa käyttäjä on osapuolena ja joissa hänelle on kirjoitettu.
// Uusin ensin. Kuitattu keskustelu on päättynyt.

export function openThreadsFor(messages, userId) {
  return messages
    .filter((m) => !m.threadId && !m.confirmedAt && (m.fromId === userId || m.toId === userId))
    .filter((root) => threadOf(messages, root.id).some((m) => m.toId === userId))
    .sort((a, b) => {
      const last = (root) => threadOf(messages, root.id).at(-1).sentAt;
      return last(b).localeCompare(last(a));
    });
}

// Uusi vastaus keskusteluun. Vastaanottaja on keskustelun toinen osapuoli.

export function replyTo(messages, rootId, fromId, text, now = new Date()) {
  const root = messages.find((m) => m.id === rootId && !m.threadId);
  if (!root || (root.fromId !== fromId && root.toId !== fromId)) {
    throw new Error('Keskustelua ei löydy.');
  }
  if (root.confirmedAt) throw new Error('Keskustelu on päättynyt, avain on jo kuitattu.');
  return {
    id: `m${now.getTime()}`,
    type: 'key-handover',
    threadId: root.id,
    keyId: root.keyId,
    shiftId: root.shiftId,
    fromId,
    toId: root.fromId === fromId ? root.toId : root.fromId,
    text,
    sentAt: now.toISOString(),
  };
}

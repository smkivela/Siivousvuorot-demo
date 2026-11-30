// Poissaolot ja sijaisehdotukset.
//
// Kaksi päätehtävää:
// 1. resolveShift: selvittää vuoron todellisen tilan poissaolojen ja poikkeusten jälkeen.
// 2. suggestSubstitutes: järjestää sijaisehdokkaat ja perustelee järjestyksen,
//    kuten kokenut esihenkilö sen tekisi: avain, kohteen tuntemus, päivän kuormitus ja siirtymät.
//
// Tiedosto ei käytä selainta, joten sitä voi testata suoraan Nodella.

import { addMinutes, findConflicts, generateShifts, parseDate, toMinutes } from './schedule.js';

// Siirtymä kohteesta toiseen vie aikaa. Tätä lyhyempi väli on "tiukka".

const MIN_TRANSFER_MIN = 30;

// Tätä pidempi työpäivä ei ole enää kohtuullinen.

const MAX_DAY_MIN = 8 * 60;

// Kieltäytymisen syyt. Valinta on pakollinen, lisätieto vapaaehtoinen.

export const DECLINE_REASONS = {
  muu_tyo: 'muu työ samaan aikaan',
  tunnit: 'tunnit täynnä',
  henkilokohtainen: 'henkilökohtainen syy',
  muu: 'muu syy',
};

export const ABSENCE_REASONS = {
  sairas: 'sairas',
  loma: 'lomalla',
  muu: 'poissa',
};

// Palauttaa työntekijän poissaolon annettuna päivänä tai null.

export function findAbsence(absences, employeeId, date) {
  return absences.find((a) => a.employeeId === employeeId && a.startDate <= date && date <= a.endDate) ?? null;
}

// Vuoron tila poissaolojen ja poikkeusten jälkeen:
//   ok          – tekijä on paikalla
//   pending     – sijaisuuspyyntö lähetetty, odottaa työntekijän vahvistusta
//   substituted – sijainen on hyväksynyt ja hoitaa vuoron
//   uncovered   – ei tekijää (vakiosiivooja puuttuu tai on poissa, tai sijainen kieltäytyi)
//   postponed   – käynti siirretään, asiakkaalle ilmoitetaan
//
// Poikkeus (data.shiftOverrides[vuoron tunniste]):
//   { type: 'substitute', employeeId, accepted, declines } – sijaisuuspyyntö tai hyväksytty sijaisuus
//   { type: 'open', declines }                             – pyyntö hylätty tai peruttu, vuoro auki
//   { type: 'postponed', declines }                        – käynti siirretään
// declines = kieltäytymiset tästä vuorosta: [{ employeeId, reason, note, at }].
// Ratkaistussa vuorossa declinedBy on lista kieltäytyneiden tunnisteista.

export function resolveShift(shift, data) {
  const override = data.shiftOverrides?.[shift.id];
  const declines = override?.declines ?? [];
  const base = { ...shift, originalEmployeeId: shift.employeeId, declines, declinedBy: declines.map((d) => d.employeeId) };

  if (override?.type === 'postponed') {
    return { ...base, employeeId: null, status: 'postponed' };
  }

  if (override?.type === 'substitute') {
    const absence = findAbsence(data.absences, override.employeeId, shift.date);
    if (absence) {

      // Sijainenkin on poissa: vuoro on taas auki.

      return { ...base, employeeId: null, status: 'uncovered', absentEmployeeId: override.employeeId, absence };
    }
    if (!override.accepted) {
      return { ...base, employeeId: null, status: 'pending', pendingEmployeeId: override.employeeId };
    }
    return { ...base, employeeId: override.employeeId, status: 'substituted' };
  }

  if (!shift.employeeId) {
    return { ...base, status: 'uncovered' };
  }

  const absence = findAbsence(data.absences, shift.employeeId, shift.date);
  if (absence) {
    return { ...base, employeeId: null, status: 'uncovered', absentEmployeeId: shift.employeeId, absence };
  }

  return { ...base, status: 'ok' };
}

// Työntekijä vastaa sijaisuuspyyntöön. Kieltäytyessä syy on pakollinen.
// Palauttaa uuden poikkeuksen (ei muuta alkuperäistä dataa).

export function answerRequest(override, employeeId, accept, { reason, note = '' } = {}, now = new Date()) {
  if (override?.type !== 'substitute' || override.employeeId !== employeeId || override.accepted) {
    throw new Error('Pyyntöä ei ole tai se on jo käsitelty.');
  }
  if (accept) {
    return { ...override, accepted: true, answeredAt: now.toISOString() };
  }
  if (!DECLINE_REASONS[reason]) {
    throw new Error('Valitse syy.');
  }
  const decline = { employeeId, reason, note: note.trim(), at: now.toISOString() };
  return { type: 'open', declines: [...(override.declines ?? []), decline] };
}

// Kieltäytymisen syy tekstinä, esim. 'tunnit täynnä – "Pääsisin klo 18 jälkeen."'.

export function describeDecline(decline) {
  const reason = DECLINE_REASONS[decline.reason] ?? 'ei syytä';
  return decline.note ? `${reason} – "${decline.note}"` : reason;
}

// Kaikki vuorot aikaväliltä tiloineen.

export function resolvedShifts(data, from, days) {
  return generateShifts(data.contracts, from, days).map((s) => resolveShift(s, data));
}

// Vuorot, jotka varaavat työntekijän ajan annettuna päivänä:
// omat vuorot, hyväksytyt sijaisuudet ja vastausta odottavat sijaisuuspyynnöt.

function workingShiftsOn(data, employeeId, date) {
  return resolvedShifts(data, parseDate(date), 1).filter(
    (s) => (s.employeeId === employeeId && (s.status === 'ok' || s.status === 'substituted')) ||
      (s.status === 'pending' && s.pendingEmployeeId === employeeId),
  );
}

// Kohteen avain ja sen sijainti suhteessa vuoroon.

export function keyStatus(shift, data) {
  const key = data.keys.find((k) => k.siteId === shift.siteId);
  if (!key) return null;
  if (key.holder === 'toimisto' || key.holder === 'kadonnut') return { key, holder: key.holder };

  const holderAbsence = findAbsence(data.absences, key.holder, shift.date);
  return { key, holder: key.holder, holderAbsent: Boolean(holderAbsence) };
}

const formatHours = (min) => `${String(Math.round((min / 60) * 10) / 10).replace('.', ',')} h`;

// Järjestää sijaisehdokkaat ja perustelee järjestyksen.
// Palauttaa { available: [...], unavailable: [...] }.
// available-ehdokkaalla on score ja reasons: [{ text, tone: 'plus' | 'minus' | 'info' }].

export function suggestSubstitutes(shift, data) {
  const cleaners = data.users.filter((u) => u.role === 'siivooja' && u.active);
  const keyInfo = keyStatus(shift, data);
  const shiftStart = toMinutes(shift.start);
  const shiftEnd = shiftStart + shift.durationMin;

  const available = [];
  const unavailable = [];

  for (const person of cleaners) {

    // Alkuperäinen tekijä ei voi olla oman vuoronsa sijainen.

    if (person.id === shift.originalEmployeeId) continue;

    const decline = shift.declines?.find((d) => d.employeeId === person.id);
    if (decline) {
      unavailable.push({ employee: person, reason: `kieltäytyi: ${describeDecline(decline)}` });
      continue;
    }

    const absence = findAbsence(data.absences, person.id, shift.date);
    if (absence) {
      unavailable.push({ employee: person, reason: `${ABSENCE_REASONS[absence.reason] ?? 'poissa'} tänä päivänä` });
      continue;
    }

    const dayShifts = workingShiftsOn(data, person.id, shift.date).filter((s) => s.id !== shift.id);

    // Päällekkäinen vuoro estää kokonaan.

    const overlap = dayShifts.find((s) => {
      const start = toMinutes(s.start);
      return start < shiftEnd && shiftStart < start + s.durationMin;
    });
    if (overlap) {
      const site = data.sites.find((x) => x.id === overlap.siteId)?.name ?? 'toinen kohde';
      unavailable.push({ employee: person, reason: `päällekkäinen vuoro: ${site} ${overlap.start.replace(':', '.')}–${overlap.end.replace(':', '.')}` });
      continue;
    }

    let score = 0;
    const reasons = [];

    // 1. Avain: suurin käytännön ero.

    if (keyInfo) {
      if (keyInfo.holder === person.id) {
        score += 40;
        reasons.push({ text: `Avain ${keyInfo.key.code} hallussa`, tone: 'plus' });
      } else if (keyInfo.holder === 'toimisto') {
        score += 10;
        reasons.push({ text: `Avain ${keyInfo.key.code} noudettava toimistolta`, tone: 'info' });
      }
    }

    // 2. Kohteen tuntemus.

    const visits = data.siteExperience?.find((e) => e.employeeId === person.id && e.siteId === shift.siteId)?.visits ?? 0;
    if (visits > 0) {
      score += Math.min(visits, 10) * 3;
      reasons.push({ text: `Käynyt kohteessa ${visits} ${visits === 1 ? 'kerran' : 'kertaa'}`, tone: 'plus' });
    } else {
      score -= 5;
      reasons.push({ text: 'Ei ole käynyt kohteessa – ohjeet mukaan', tone: 'minus' });
    }

    // 3. Päivän kuormitus.

    const dayMinutes = dayShifts.reduce((sum, s) => sum + s.durationMin, 0);
    if (dayShifts.length === 0) {
      score += 15;
      reasons.push({ text: 'Ei muita vuoroja tänä päivänä', tone: 'plus' });
    } else if (dayMinutes + shift.durationMin > MAX_DAY_MIN) {
      score -= 30;
      reasons.push({ text: `Työpäivä venyisi ${formatHours(dayMinutes + shift.durationMin)}`, tone: 'minus' });
    } else {
      reasons.push({ text: `Päivässä jo ${formatHours(dayMinutes)} töitä`, tone: 'info' });
    }

    // 4. Siirtymäaika edellisestä ja seuraavaan kohteeseen.

    const gaps = dayShifts.map((s) => {
      const start = toMinutes(s.start);
      const end = start + s.durationMin;
      return end <= shiftStart ? shiftStart - end : start - shiftEnd;
    });
    const tightest = gaps.length ? Math.min(...gaps) : Infinity;
    if (tightest < MIN_TRANSFER_MIN) {
      score -= 15;
      reasons.push({ text: `Vain ${tightest} min siirtymäaikaa toiseen kohteeseen`, tone: 'minus' });
    }

    available.push({ employee: person, score, reasons, visits });
  }

  // Paras ensin; tasapelissä tutumpi tekijä.

  available.sort((a, b) => b.score - a.score || b.visits - a.visits);
  return { available, unavailable };
}

// ---------- UUDEN SOPIMUKSEN TEKIJÄ ----------

const WEEKDAY_NAMES = ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su'];

// Työntekijän sopimusten viikkotunnit minuutteina (ilman käsiteltävää sopimusta).

function contractedMinutes(contracts, employeeId, excludeId) {
  return contracts
    .filter((c) => c.employeeId === employeeId && c.id !== excludeId)
    .reduce((sum, c) => sum + c.durationMin * c.weekdays.length, 0);
}

// Ehdottaa tekijää uudelle toistuvalle sopimukselle ja perustelee järjestyksen.
// Toisin kuin sijaisuudessa, ratkaisevaa on, riittävätkö työntekijän sopimustunnit joka viikko.
// Palauttaa { available, unavailable } samassa muodossa kuin suggestSubstitutes.

export function suggestForContract(data, contract) {
  const cleaners = data.users.filter((u) => u.role === 'siivooja' && u.active);
  const key = data.keys.find((k) => k.siteId === contract.siteId);
  const start = toMinutes(contract.start);
  const end = start + contract.durationMin;
  const weeklyNew = contract.durationMin * contract.weekdays.length;

  const available = [];
  const unavailable = [];

  for (const person of cleaners) {
    const conflicts = findConflicts(data.contracts, { ...contract, employeeId: person.id });
    if (conflicts.length) {
      const { contract: c, weekdays } = conflicts[0];
      const site = data.sites.find((x) => x.id === c.siteId)?.name ?? 'toinen kohde';
      const days = weekdays.map((d) => WEEKDAY_NAMES[d - 1]).join(', ');
      unavailable.push({
        employee: person,
        reason: `päällekkäinen sopimus: ${site} ${days} klo ${c.start.replace(':', '.')}–${addMinutes(c.start, c.durationMin).replace(':', '.')}`,
      });
      continue;
    }

    let score = 0;
    const reasons = [];

    // 1. Sopimustunnit: mahtuuko uusi työ viikkoon?

    const target = (person.weeklyHours ?? 0) * 60;
    const current = contractedMinutes(data.contracts, person.id, contract.id);
    const free = target - current;
    if (free >= weeklyNew) {
      score += 20 + Math.min(free - weeklyNew, 600) / 30;
      reasons.push({ text: `Sopimustunneista vapaana ${formatHours(free)}`, tone: 'plus' });
    } else {
      score -= 25;
      reasons.push({ text: `Ylittäisi sopimustunnit (${formatHours(current + weeklyNew)} / ${formatHours(target)})`, tone: 'minus' });
    }

    // 2. Kohteen tuntemus ja avain.

    if (key?.holder === person.id) {
      score += 15;
      reasons.push({ text: `Avain ${key.code} hallussa`, tone: 'plus' });
    }
    const visits = data.siteExperience?.find((e) => e.employeeId === person.id && e.siteId === contract.siteId)?.visits ?? 0;
    if (visits > 0) {
      score += Math.min(visits, 10) * 3;
      reasons.push({ text: `Käynyt kohteessa ${visits} ${visits === 1 ? 'kerran' : 'kertaa'}`, tone: 'plus' });
    }

    // 3. Päivän pituus ja siirtymät niinä viikonpäivinä, joille sopimus osuu.

    const sameDays = data.contracts.filter((c) =>
      c.employeeId === person.id && c.id !== contract.id && c.weekdays.some((d) => contract.weekdays.includes(d)));
    const longDays = [];
    const tightDays = [];
    for (const day of contract.weekdays) {
      const dayContracts = sameDays.filter((c) => c.weekdays.includes(day));
      const minutes = dayContracts.reduce((sum, c) => sum + c.durationMin, contract.durationMin);
      if (minutes > MAX_DAY_MIN) longDays.push(WEEKDAY_NAMES[day - 1]);
      const tight = dayContracts.some((c) => {
        const cStart = toMinutes(c.start);
        const cEnd = cStart + c.durationMin;
        const gap = cEnd <= start ? start - cEnd : cStart - end;
        return gap < MIN_TRANSFER_MIN;
      });
      if (tight) tightDays.push(WEEKDAY_NAMES[day - 1]);
    }
    if (longDays.length) {
      score -= 30;
      reasons.push({ text: `Työpäivä venyisi yli ${formatHours(MAX_DAY_MIN)} (${longDays.join(', ')})`, tone: 'minus' });
    }
    if (tightDays.length) {
      score -= 15;
      reasons.push({ text: `Tiukka siirtymä toisesta kohteesta (${tightDays.join(', ')})`, tone: 'minus' });
    }
    if (sameDays.length === 0) {
      score += 5;
      reasons.push({ text: 'Ei muita vuoroja näinä päivinä', tone: 'info' });
    }

    available.push({ employee: person, score, reasons, visits });
  }

  available.sort((a, b) => b.score - a.score || b.visits - a.visits);
  return { available, unavailable };
}

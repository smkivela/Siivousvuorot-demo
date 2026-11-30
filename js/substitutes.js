// Poissaolot ja sijaisehdotukset.
//
// Kaksi päätehtävää:
// 1. resolveShift: selvittää vuoron todellisen tilan poissaolojen ja poikkeusten jälkeen.
// 2. suggestSubstitutes: järjestää sijaisehdokkaat ja perustelee järjestyksen,
//    kuten kokenut esihenkilö sen tekisi: avain, kohteen tuntemus, päivän kuormitus ja siirtymät.
//
// Tiedosto ei käytä selainta, joten sitä voi testata suoraan Nodella.

import { generateShifts, parseDate, toMinutes } from './schedule.js';

// Siirtymä kohteesta toiseen vie aikaa. Tätä lyhyempi väli on "tiukka".
export const MIN_TRANSFER_MIN = 30;
// Tätä pidempi työpäivä ei ole enää kohtuullinen.
export const MAX_DAY_MIN = 8 * 60;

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
//   { type: 'substitute', employeeId, accepted, declinedBy } – sijaisuuspyyntö tai hyväksytty sijaisuus
//   { type: 'open', declinedBy }                             – pyyntö hylätty tai peruttu, vuoro auki
//   { type: 'postponed', declinedBy }                        – käynti siirretään
// declinedBy = työntekijät, jotka ovat kieltäytyneet tästä vuorosta.
export function resolveShift(shift, data) {
  const override = data.shiftOverrides?.[shift.id];
  const base = { ...shift, originalEmployeeId: shift.employeeId, declinedBy: override?.declinedBy ?? [] };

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

// Työntekijä vastaa sijaisuuspyyntöön. Palauttaa uuden poikkeuksen (ei muuta alkuperäistä dataa).
export function answerRequest(override, employeeId, accept) {
  if (override?.type !== 'substitute' || override.employeeId !== employeeId || override.accepted) {
    throw new Error('Pyyntöä ei ole tai se on jo käsitelty.');
  }
  if (accept) {
    return { ...override, accepted: true, answeredAt: new Date().toISOString() };
  }
  return { type: 'open', declinedBy: [...(override.declinedBy ?? []), employeeId] };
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

    if (shift.declinedBy?.includes(person.id)) {
      unavailable.push({ employee: person, reason: 'kieltäytyi tästä vuorosta' });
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

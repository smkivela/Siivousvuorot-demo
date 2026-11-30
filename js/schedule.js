// Vuorojen luonti toistuvista sopimuksista.
//
// Vuoroja ei tallenneta erikseen, vaan ne lasketaan aina sopimuksista. Näin sopimuksen muutos
// päivittyy kaikkiin tuleviin vuoroihin, eikä vanhoja kopioita jää lojumaan.
// Jokaisella vuorolla on pysyvä tunniste (sopimus + päivä), johon myöhemmät poikkeukset,
// kuten sijaisen nimeäminen, voidaan liittää.
//
// Tämä tiedosto ei käytä selainta eikä tallennusta, joten sitä voi testata suoraan Nodella.

const MINUTES_PER_DAY = 24 * 60;

// Viikonpäivä numerona: 1 = maanantai ... 7 = sunnuntai (JavaScriptissä sunnuntai on 0).

export function isoWeekday(date) {
  return date.getDay() === 0 ? 7 : date.getDay();
}

// Päivämäärä muotoon VVVV-KK-PP paikallisen ajan mukaan.
// (toISOString muuntaisi UTC-aikaan, jolloin päivä voisi vaihtua yöllä väärin.)

export function toDateString(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Merkkijonosta 'VVVV-KK-PP' paikallinen päivämäärä keskiyöltä.

export function parseDate(text) {
  const [y, m, d] = text.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(date, days) {

  // Uusi Date-olio, jotta alkuperäinen ei muutu.

  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

// Annetun päivän viikon maanantai.

export function startOfWeek(date) {
  return addDays(date, 1 - isoWeekday(date));
}

// '17:00' + 120 min → '19:00'. Keskiyön yli menevä aika kiertää ympäri ('23:30' + 60 → '00:30').

export function addMinutes(time, minutes) {
  const [h, m] = time.split(':').map(Number);
  const total = (((h * 60 + m + minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

// ISO-viikkonumero (Suomessa käytetty): viikko 1 on se, jolla on vuoden ensimmäinen torstai.

export function isoWeekNumber(date) {
  const thursday = addDays(date, 4 - isoWeekday(date));
  const firstJan = new Date(thursday.getFullYear(), 0, 1);
  return Math.floor((thursday - firstJan) / 86400000 / 7) + 1;
}

// '17:00' → 1020 (minuuttia keskiyöstä)

export function toMinutes(time) {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

// Etsii saman työntekijän sopimukset, jotka menevät päällekkäin uuden sopimuksen kanssa
// samana viikonpäivänä. Palauttaa listan { contract, weekdays }.
// Rajoitus: keskiyön yli jatkuvia vuoroja ei tarkisteta seuraavan päivän osalta.

export function findConflicts(contracts, candidate) {
  if (!candidate.employeeId) return [];

  const start = toMinutes(candidate.start);
  const end = start + candidate.durationMin;
  const conflicts = [];

  for (const other of contracts) {
    if (other.id === candidate.id || other.employeeId !== candidate.employeeId) continue;

    const sharedDays = other.weekdays.filter((d) => candidate.weekdays.includes(d));
    if (sharedDays.length === 0) continue;

    const otherStart = toMinutes(other.start);
    const otherEnd = otherStart + other.durationMin;

    // Kaksi aikaväliä menevät päällekkäin, jos kumpikin alkaa ennen kuin toinen loppuu.

    if (start < otherEnd && otherStart < end) {
      conflicts.push({ contract: other, weekdays: sharedDays });
    }
  }

  return conflicts;
}

// Luo vuorot sopimuksista annetulle aikavälille (from + days päivää).
// Sopimuksen startDate (valinnainen) estää vuorot ennen sopimuksen alkua.
// Palauttaa vuorot aikajärjestyksessä.

export function generateShifts(contracts, from, days) {
  const shifts = [];

  for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    const weekday = isoWeekday(day);
    const date = toDateString(day);

    for (const contract of contracts) {
      if (!contract.weekdays.includes(weekday)) continue;
      if (contract.startDate && date < contract.startDate) continue;

      shifts.push({
        id: `${contract.id}@${date}`,
        contractId: contract.id,
        siteId: contract.siteId,
        employeeId: contract.employeeId,
        date,
        start: contract.start,
        end: addMinutes(contract.start, contract.durationMin),
        durationMin: contract.durationMin,
      });
    }
  }

  return shifts.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

// Yhden viikon vuorot. weekStart: mikä tahansa viikon päivä; viikko alkaa aina maanantaista.

export function generateWeekShifts(contracts, weekStart) {
  return generateShifts(contracts, startOfWeek(weekStart), 7);
}

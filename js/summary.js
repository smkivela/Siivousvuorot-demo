// Siivoojan viikkokoonti: tunnit, vuorot, kohteet ja seuraava vuoro.
// Ei käytä selainta, joten sitä voi testata suoraan Nodella.

import { addDays, generateWeekShifts, startOfWeek, toDateString, toMinutes } from './schedule.js';
import { findAbsence, resolveShift, resolvedShifts } from './substitutes.js';

// Vuorot, jotka työntekijä oikeasti tekee: omat ja hyväksytyt sijaisuudet.

const isWorking = (shift, userId) =>
  shift.employeeId === userId && (shift.status === 'ok' || shift.status === 'substituted');

// Koonti yhdeltä viikolta (weekStart = mikä tahansa viikon päivä).

export function weekSummary(data, userId, weekStart) {
  const shifts = generateWeekShifts(data.contracts, weekStart).map((s) => resolveShift(s, data));
  const working = shifts.filter((s) => isWorking(s, userId));
  const user = data.users.find((u) => u.id === userId);

  // Kohteet käyntikertoineen, eniten käydyt ensin.

  const bySite = new Map();
  for (const s of working) {
    const entry = bySite.get(s.siteId) ?? { siteId: s.siteId, visits: 0, minutes: 0 };
    entry.visits += 1;
    entry.minutes += s.durationMin;
    bySite.set(s.siteId, entry);
  }

  // Omat vuorot, joita ei tehdä poissaolon tai siirron takia.

  const missedShifts = shifts.filter((s) => s.originalEmployeeId === userId && !isWorking(s, userId)).length;

  // Poissaolopäivät tällä viikolla.

  const monday = startOfWeek(weekStart);
  const absentDays = Array.from({ length: 7 }, (_, i) => toDateString(addDays(monday, i)))
    .filter((date) => findAbsence(data.absences, userId, date)).length;

  return {
    minutes: working.reduce((sum, s) => sum + s.durationMin, 0),
    targetMinutes: (user?.weeklyHours ?? 0) * 60,
    shiftCount: working.length,
    substitutionCount: working.filter((s) => s.status === 'substituted').length,
    workDays: new Set(working.map((s) => s.date)).size,
    sites: [...bySite.values()].sort((a, b) => b.visits - a.visits || b.minutes - a.minutes),
    pendingCount: shifts.filter((s) => s.status === 'pending' && s.pendingEmployeeId === userId).length,
    missedShifts,
    absentDays,
  };
}

// Seuraava vuoro nyt-hetkestä eteenpäin (enintään kaksi viikkoa). Käynnissä oleva vuoro lasketaan mukaan.

export function nextShift(data, userId, now = new Date()) {
  const today = toDateString(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  return resolvedShifts(data, now, 14).find((s) =>
    isWorking(s, userId) &&
    (s.date > today || toMinutes(s.start) + s.durationMin > nowMinutes),
  ) ?? null;
}

// Avaimet, jotka ovat työntekijän hallussa.

export function keysHeldBy(data, userId) {
  return data.keys.filter((k) => k.holder === userId);
}

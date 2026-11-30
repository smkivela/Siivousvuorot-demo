// Tietojen tallennus selaimen muistiin (localStorage).
// Ensimmäisellä kerralla ladataan esimerkkidata.

import { sampleData, DATA_VERSION } from './data.js';

const STORAGE_KEY = 'siivousdemo-data';

export function loadData() {
  const saved = localStorage.getItem(STORAGE_KEY);

  // Rikkinäinen tai vanhentunut (eri versio) data korvataan esimerkkidatalla.

  if (saved) {
    try {
      const data = JSON.parse(saved);
      if (data.version === DATA_VERSION) return data;
    } catch {
      return resetData();
    }
  }
  return resetData();
}

export function saveData(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

// Palauttaa demon alkutilaan. structuredClone tekee kopion, jotta alkuperäinen data ei muutu.

export function resetData() {
  const fresh = { version: DATA_VERSION, ...structuredClone(sampleData) };
  saveData(fresh);
  return fresh;
}

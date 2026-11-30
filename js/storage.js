// Tietojen tallennus selaimen muistiin (localStorage).
// Ensimmäisellä kerralla ladataan esimerkkidata.

import { sampleData, DATA_VERSION } from './data.js';

const STORAGE_KEY = 'siivousdemo-data';

export function loadData() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const data = JSON.parse(saved);

      // Vanhentunut esimerkkidata korvataan uudella.

      if (data.version === DATA_VERSION) return data;
    } catch {

      // Jos tallennettu data on rikki, aloitetaan alusta.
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

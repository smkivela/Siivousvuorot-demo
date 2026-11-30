// Demotasoinen kirjautuminen.
// HUOM: Oikeassa järjestelmässä tunnistus tehtäisiin palvelimella.
// Tässä demossa kaikki toimii selaimessa, joten tämä havainnollistaa vain logiikkaa.

import { loadData } from './storage.js';

const SESSION_KEY = 'siivousdemo-session';

// Muodostaa osoitteen projektin juuresta lähtien tämän tiedoston sijainnin perusteella,
// jotta ohjaukset toimivat sekä juuren sivuilta että pages/-kansiosta (myös GitHub Pagesissa).

function pageUrl(path) {
  return new URL(`../${path}`, import.meta.url).href;
}

// Laskee merkkijonosta SHA-256-tiivisteen selaimen omalla salausrajapinnalla.

async function sha256(text) {
  const bytes = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Palauttaa kirjautuneen käyttäjän tai null, jos tunnus tai salasana on väärä.

export async function login(username, password) {
  const data = loadData();
  const user = data.users.find((u) => u.username === username.trim().toLowerCase());
  const hash = await sha256(password);

  // Sama virheilmoitus molemmissa tapauksissa, ettei paljasteta, mitkä tunnukset ovat olemassa.

  if (!user || !user.active || user.passwordHash !== hash) {
    return null;
  }

  sessionStorage.setItem(SESSION_KEY, user.id);
  return user;
}

export function logout() {
  sessionStorage.removeItem(SESSION_KEY);
  window.location.href = pageUrl('index.html');
}

export function currentUser() {
  const id = sessionStorage.getItem(SESSION_KEY);
  if (!id) return null;
  const user = loadData().users.find((u) => u.id === id);
  return user && user.active ? user : null;
}

// Sivun alussa kutsuttava tarkistus: ohjaa kirjautumissivulle, jos rooli ei täsmää.

export function requireRole(role) {
  const user = currentUser();
  if (!user || user.role !== role) {
    window.location.href = pageUrl('index.html');
    return null;
  }
  return user;
}

export function homePageFor(user) {
  return pageUrl(user.role === 'esihenkilo' ? 'pages/esihenkilo.html' : 'pages/siivooja.html');
}

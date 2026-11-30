import { login, currentUser, homePageFor } from './auth.js';
import { resetData } from './storage.js';

// Jos käyttäjä on jo kirjautunut, siirrytään suoraan omaan näkymään.

const existing = currentUser();
if (existing) {
  window.location.href = homePageFor(existing);
}

const form = document.getElementById('login-form');
const errorEl = document.getElementById('login-error');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorEl.hidden = true;

  const user = await login(form.username.value, form.password.value);
  if (user) {
    window.location.href = homePageFor(user);
  } else {
    errorEl.textContent = 'Väärä käyttäjätunnus tai salasana.';
    errorEl.hidden = false;
    form.password.value = '';
    form.password.focus();
  }
});

// Demotunnuksen klikkaus täyttää tunnuksen ja salasanan, jotta kokeilu on helppoa.

for (const button of document.querySelectorAll('.demo-account')) {
  button.addEventListener('click', () => {
    form.username.value = button.dataset.username;
    form.password.value = 'demo123';
    errorEl.hidden = true;
    form.querySelector('button[type="submit"]').focus();
  });
}

document.getElementById('reset-data').addEventListener('click', () => {
  resetData();
  alert('Esimerkkidata palautettu alkutilaan.');
});

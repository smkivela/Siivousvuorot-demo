// Pienet apufunktiot sivun rakentamiseen.
// Elementit luodaan DOM-funktioilla eikä innerHTML:llä: käyttäjän syöttämä teksti
// päätyy aina tekstiksi, joten siihen kirjoitettu HTML tai skripti ei voi suorittua.

// el('p', { class: 'muted' }, 'teksti', toinenElementti)

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : String(child));
  }
  return node;
}

export const WEEKDAY_SHORT = ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su'];
export const WEEKDAY_LONG = ['maanantai', 'tiistai', 'keskiviikko', 'torstai', 'perjantai', 'lauantai', 'sunnuntai'];

// '17:00' → '17.00' (suomalainen kirjoitustapa)

export function formatTime(time) {
  return time.replace(':', '.');
}

// Date → '30.11.'

export function formatDayMonth(date) {
  return `${date.getDate()}.${date.getMonth() + 1}.`;
}

// [1, 3, 5] → 'ma, ke, pe'; arkipäivät → 'ma–pe'

export function formatWeekdays(weekdays) {
  const sorted = [...weekdays].sort((a, b) => a - b);
  if (sorted.join() === '1,2,3,4,5') return 'ma–pe';
  if (sorted.length === 7) return 'joka päivä';
  return sorted.map((d) => WEEKDAY_SHORT[d - 1]).join(', ');
}

// Täyttää yläpalkin käyttäjätiedot: nimi ja nimikirjaimet (Raimo Kettunen → RK).

export function fillTopbar(user, onLogout) {
  const initials = user.name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase();
  document.getElementById('user-name').textContent = user.name;
  document.getElementById('user-avatar').textContent = initials;
  document.getElementById('logout').addEventListener('click', onLogout);
}

// '2026-12-01' → 'ti 1.12.'

export function formatDateShort(dateString) {
  const [y, m, d] = dateString.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const weekday = date.getDay() === 0 ? 6 : date.getDay() - 1;
  return `${WEEKDAY_SHORT[weekday]} ${d}.${m}.`;
}

// Lyhyt vahvistusviesti näytön alareunaan.

let toastTimer;
export function showToast(text) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4000);
}

// Siivoojan näkymä: valitun vuoron tiedot kalenterin alla.
// Näyttää kommentit, tehtävät, kulkuohjeen, aikarajatut kulkutiedot ja avaimen luovutuksen.

import { generateShifts, parseDate } from './schedule.js';
import { el, formatDateShort, formatTime, showToast } from './dom.js';
import { findAbsence, resolveShift } from './substitutes.js';
import { accessWindow, canSeeAccess, handoverForShift, shiftDoer } from './keys.js';

// Merkinnät tekee joko siivouksen tilannut taho tai siivoojan esihenkilö.
const COMMENT_FROM = { tilaaja: 'Tilaaja', esihenkilo: 'Esihenkilö' };

// '2026-11-30T10:05:00Z' → '30.11. klo 12.05'
function formatSent(iso) {
  const d = new Date(iso);
  return `${d.getDate()}.${d.getMonth() + 1}. klo ${d.getHours()}.${String(d.getMinutes()).padStart(2, '0')}`;
}

const formatClock = (date) => `${date.getHours()}.${String(date.getMinutes()).padStart(2, '0')}`;

// getData() palauttaa ajantasaisen datan, save(data) tallentaa ja päivittää sivun.
export function createShiftDetails({ container, user, getData, save, onClose }) {
  let selectedId = null;
  let composing = false;
  // Kulkutietojen katselu kirjataan lokiin kerran per vuoro ja sivulataus.
  const logged = new Set();

  // Vuoron tunniste on muotoa 'c1@2026-12-01', joten vuoro voidaan luoda uudelleen sen perusteella.
  function findShift(data, id) {
    const date = id.split('@')[1];
    const shift = generateShifts(data.contracts, parseDate(date), 1).find((s) => s.id === id);
    return shift ? resolveShift(shift, data) : null;
  }

  function show(id) {
    selectedId = id;
    composing = false;
    render();
    container.scrollIntoView({ behavior: 'smooth', block: 'start' });
    container.focus({ preventScroll: true });
  }

  function close() {
    selectedId = null;
    container.hidden = true;
    onClose?.();
  }

  function render() {
    if (!selectedId) {
      container.hidden = true;
      return;
    }
    const data = getData();
    const shift = findShift(data, selectedId);
    if (!shift) return close();

    const site = data.sites.find((s) => s.id === shift.siteId) ?? {};
    const nameOf = (id) => data.users.find((u) => u.id === id)?.name ?? '';
    const iDoIt = shiftDoer(shift) === user.id;
    const away = findAbsence(data.absences, user.id, shift.date);

    // ---------- TILA ----------
    let pill;
    if (iDoIt) pill = shift.status === 'substituted' ? ['sub', 'Sijaisuus'] : ['ok', 'Oma vuoro'];
    else if (shift.status === 'pending' && shift.pendingEmployeeId === user.id) pill = ['pending', 'Sijaisuuspyyntö'];
    else if (away) pill = ['muted', 'Olet poissa'];
    else pill = ['muted', 'Ei sinun vuorosi'];

    // ---------- AVAIN ----------
    const key = data.keys.find((k) => k.siteId === shift.siteId);
    const handover = handoverForShift(data, user.id, shift);
    let keyBlock = null;

    if (handover) {
      const to = handover.toId;
      const sent = data.messages
        .filter((m) => m.keyId === handover.key.id && m.fromId === user.id && m.shiftId === shift.id)
        .sort((a, b) => b.sentAt.localeCompare(a.sentAt));
      const deadline = `${formatDateShort(shift.date)} klo ${formatTime(shift.start)}`;

      keyBlock = el('div', { class: 'handover' },
        el('div', { class: 'handover-head' },
          el('span', { class: 'handover-icon', 'aria-hidden': 'true' }, '🔑'),
          el('div', {},
            el('p', { class: 'handover-title' }, `Luovuta avain ${handover.key.code} ennen ${deadline}`),
            el('p', { class: 'handover-text' },
              handover.toSupervisor
                ? `Avain on sinulla, mutta vuorolle ei ole vielä vahvistettua tekijää. Sovi avaimen palautuksesta esihenkilön (${nameOf(to)}) kanssa.`
                : `Avain on sinulla, mutta tämän vuoron tekee ${nameOf(to)}. Sovi, miten avain siirtyy hänelle.`),
          ),
        ),
        sent.length
          ? el('ul', { class: 'message-list' }, sent.map((m) =>
            el('li', { class: 'message' },
              el('p', { class: 'message-meta' },
                `Sinä → ${nameOf(m.toId)} · ${formatSent(m.sentAt)}`,
                el('span', { class: `pill ${m.confirmedAt ? 'pill--sub' : 'pill--muted'}` },
                  m.confirmedAt ? 'Avain kuitattu vastaanotetuksi' : 'Odottaa kuittausta'),
              ),
              el('p', { class: 'message-text' }, m.text),
            )))
          : null,
        composing
          ? messageForm(handover, nameOf(to))
          : el('button', {
            type: 'button',
            class: 'btn btn-primary btn-small',
            onclick: () => { composing = true; render(); container.querySelector('textarea')?.focus(); },
          }, sent.length ? 'Lähetä uusi viesti' : 'Sovi luovutuksesta'),
      );
    } else if (key && iDoIt) {
      // Vuoron tekijä: mistä avain löytyy?
      let text;
      if (key.holder === user.id) text = `Avain ${key.code} on sinulla.`;
      else if (key.holder === 'toimisto') text = `Avain ${key.code} noudetaan toimistolta ennen vuoroa.`;
      else if (key.holder === 'kadonnut') text = `Avain ${key.code} on merkitty kadonneeksi. Ota yhteys esihenkilöön.`;
      else text = `Avaimen ${key.code} haltija on ${nameOf(key.holder)}. Hän sopii luovutuksesta kanssasi.`;

      const incoming = data.messages.filter((m) => m.keyId === key.id && m.toId === user.id && !m.confirmedAt);
      keyBlock = el('div', { class: 'key-info' },
        el('p', {}, el('span', { 'aria-hidden': 'true' }, '🔑 '), text),
        incoming.map((m) => el('p', { class: 'muted small' }, `Viesti (${nameOf(m.fromId)}): "${m.text}" – kuittaa avain ylhäältä Viestit-kohdasta, kun saat sen.`)),
      );
    }

    // ---------- KULKUTIEDOT (aikarajattu) ----------
    const win = accessWindow(shift);
    let access;
    if (canSeeAccess(shift, user.id)) {
      if (!logged.has(shift.id)) {
        logged.add(shift.id);
        const fresh = getData();
        fresh.accessLog.push({ userId: user.id, siteId: shift.siteId, shiftId: shift.id, at: new Date().toISOString() });
        save(fresh, { silent: true });
      }
      access = [
        el('dl', { class: 'codes' },
          el('div', {}, el('dt', {}, 'Ovikoodi'), el('dd', {}, site.accessInfo?.doorCode ?? '–')),
          site.accessInfo?.alarmCode
            ? el('div', {}, el('dt', {}, 'Hälytyskoodi'), el('dd', {}, site.accessInfo.alarmCode))
            : null,
        ),
        el('p', { class: 'muted small' }, `Näkyvissä vuoron loppuun klo ${formatClock(win.closesAt)}. Katselu kirjataan lokiin.`),
      ];
    } else if (!iDoIt) {
      access = [el('p', { class: 'muted' }, 'Ei kulkuoikeutta: et tee tätä vuoroa.')];
    } else if (new Date() > win.closesAt) {
      access = [el('p', { class: 'muted' }, 'Vuoro on päättynyt, kulkutiedot eivät ole enää näkyvissä.')];
    } else {
      access = [
        el('p', { class: 'locked' }, el('span', { 'aria-hidden': 'true' }, '🔒 '),
          `Ovikoodi ja hälytyskoodi avautuvat ${formatDateShort(shift.date)} klo ${formatClock(win.opensAt)}.`),
        el('p', { class: 'muted small' }, 'Kulkutiedot näkyvät tietoturvasyistä vain tunnin ennen vuoroa ja vuoron ajan.'),
      ];
    }

    // ---------- KOKOAMINEN ----------
    const comments = site.comments ?? [];
    container.replaceChildren(
      el('header', { class: 'details-header' },
        el('div', {},
          el('h2', { id: 'details-title' }, site.name ?? 'Tuntematon kohde',
            el('span', { class: `pill pill--${pill[0]}` }, pill[1])),
          el('p', { class: 'muted' }, `${formatDateShort(shift.date)} klo ${formatTime(shift.start)}–${formatTime(shift.end)} · ${site.address ?? ''}`),
        ),
        el('button', { type: 'button', class: 'dialog-close', 'aria-label': 'Sulje vuoron tiedot', onclick: close }, '×'),
      ),
      keyBlock,
      el('div', { class: 'details-grid' },
        el('section', { class: 'details-block details-block--wide' },
          el('h3', {}, 'Kommentit'),
          comments.length
            ? el('ul', { class: 'comment-list' }, comments.map((c) =>
              el('li', { class: `comment comment--${c.from}` },
                el('p', { class: 'comment-meta' },
                  el('span', { class: 'comment-from' }, COMMENT_FROM[c.from] ?? 'Kommentti'),
                  ` ${c.author} · ${formatDateShort(c.date)}`),
                el('p', { class: 'comment-text' }, c.text),
              )))
            : el('p', { class: 'muted' }, 'Ei kommentteja.'),
        ),
        el('section', { class: 'details-block' },
          el('h3', {}, 'Kulkutiedot'),
          access,
        ),
        el('section', { class: 'details-block' },
          el('h3', {}, 'Kulkuohje'),
          el('p', {}, site.instructions ?? ''),
          site.contact ? el('p', { class: 'muted small' }, `Yhteyshenkilö: ${site.contact.name}, ${site.contact.role}`) : null,
        ),
        el('section', { class: 'details-block details-block--wide' },
          el('h3', {}, 'Tehtävät'),
          el('ul', { class: 'task-list' }, (site.tasks ?? []).map((t) => el('li', {}, t))),
        ),
      ),
    );
    container.hidden = false;
  }

  // Viestikenttä avaimen luovutuksesta. Viestin kirjoittaa työntekijä itse.
  function messageForm(handover, toName) {
    const textarea = el('textarea', {
      id: 'handover-text',
      rows: 3,
      maxlength: 500,
      required: true,
      placeholder: 'Esim. Voin tuoda avaimen toimistolle huomenna klo 9 mennessä, tai jätän sen sovittuun paikkaan.',
    });
    const error = el('p', { class: 'form-message form-message--error', role: 'alert', hidden: true });

    return el('form', {
      class: 'form handover-form',
      onsubmit: (event) => {
        event.preventDefault();
        const text = textarea.value.trim();
        if (!text) {
          error.textContent = 'Kirjoita viesti ennen lähettämistä.';
          error.hidden = false;
          return;
        }
        const data = getData();
        data.messages.push({
          id: `m${Date.now()}`,
          type: 'key-handover',
          keyId: handover.key.id,
          shiftId: handover.shift.id,
          fromId: user.id,
          toId: handover.toId,
          text,
          sentAt: new Date().toISOString(),
        });
        composing = false;
        save(data);
        showToast(`Viesti lähetetty: ${toName}`);
      },
    },
    el('label', { for: 'handover-text' }, `Viesti vastaanottajalle: ${toName}`),
    textarea,
    error,
    el('div', { class: 'absence-actions' },
      el('button', { type: 'submit', class: 'btn btn-primary btn-small' }, 'Lähetä viesti'),
      el('button', { type: 'button', class: 'btn btn-link', onclick: () => { composing = false; render(); } }, 'Peruuta'),
    ));
  }

  return {
    show,
    render,
    get selectedId() { return selectedId; },
  };
}

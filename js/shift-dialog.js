// Vuoron tiedot ja sijaisehdotukset ikkunassa (<dialog>).
// Selaimen oma dialog hoitaa saavutettavuuden: Esc sulkee, ja kohdistus pysyy ikkunan sisällä.

import { el, formatDateShort, formatTime, showToast } from './dom.js';
import { ABSENCE_REASONS, keyStatus, suggestSubstitutes } from './substitutes.js';

// getData: palauttaa ajantasaisen datan. save: tallentaa ja päivittää näkymät.
export function createShiftDialog({ getData, save }) {
  const dialog = document.getElementById('shift-dialog');
  const content = document.getElementById('sd-content');

  // Klikkaus ikkunan ulkopuolelle (taustalle) sulkee sen.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  function open(shift) {
    const data = getData();
    const siteName = data.sites.find((s) => s.id === shift.siteId)?.name ?? 'Tuntematon kohde';
    const nameOf = (id) => data.users.find((u) => u.id === id)?.name ?? '';
    const when = `${formatDateShort(shift.date)} klo ${formatTime(shift.start)}–${formatTime(shift.end)}`;

    // Muutos tallennetaan, ikkuna suljetaan ja käyttäjä saa vahvistuksen.
    function apply(change, message) {
      const fresh = getData();
      fresh.shiftOverrides ??= {};
      if (change === null) delete fresh.shiftOverrides[shift.id];
      else fresh.shiftOverrides[shift.id] = change;
      save(fresh);
      dialog.close();
      showToast(message);
    }

    // Kieltäytyneet säilyvät muistissa, vaikka vuoron tila muuttuu.
    const declinedBy = shift.declinedBy ?? [];
    const declinedText = declinedBy.length
      ? ` ${declinedBy.map(nameOf).join(', ')} ${declinedBy.length === 1 ? 'kieltäytyi' : 'kieltäytyivät'} sijaisuudesta.`
      : '';

    // Vuoron vapauttaminen: kieltäytyneiden lista säilyy, muuten poikkeus poistetaan.
    const reopen = () => (declinedBy.length ? { type: 'open', declinedBy } : null);

    // ---------- TILA ----------
    let statusText;
    let statusClass = 'status-box';
    if (shift.status === 'uncovered' && shift.absentEmployeeId) {
      const reason = ABSENCE_REASONS[shift.absence?.reason] ?? 'poissa';
      statusText = `${nameOf(shift.absentEmployeeId)} on ${reason}. Vuoro on ilman tekijää.${declinedText}`;
      statusClass += ' status-box--danger';
    } else if (shift.status === 'uncovered') {
      statusText = `Kohteelle ei ole nimetty vakiosiivoojaa. Valitse tekijä tälle käynnille.${declinedText}`;
      statusClass += ' status-box--danger';
    } else if (shift.status === 'pending') {
      statusText = `Sijaisuuspyyntö lähetetty: ${nameOf(shift.pendingEmployeeId)}. Odottaa vahvistusta. ` +
        'Voit perua pyynnön tai lähettää sen jollekulle toiselle.';
      statusClass += ' status-box--pending';
    } else if (shift.status === 'substituted') {
      statusText = shift.originalEmployeeId
        ? `${nameOf(shift.employeeId)} hyväksyi sijaisuuden. Vakiosiivooja ${nameOf(shift.originalEmployeeId)} on poissa.`
        : `${nameOf(shift.employeeId)} hyväksyi käynnin.`;
      statusClass += ' status-box--sub';
    } else if (shift.status === 'postponed') {
      statusText = 'Käynti on merkitty siirrettäväksi. Sovi asiakkaan kanssa uusi aika.';
      statusClass += ' status-box--postponed';
    } else {
      statusText = `Tekijänä ${nameOf(shift.employeeId)}.`;
      statusClass += ' status-box--ok';
    }

    // ---------- AVAINVAROITUS ----------
    const key = keyStatus(shift, data);
    let keyWarning = null;
    if (key?.holder === 'kadonnut') {
      keyWarning = `Kohteen avain ${key.key.code} on merkitty kadonneeksi. Sovi asiakkaan kanssa, miten sijainen pääsee sisään.`;
    } else if (key?.holderAbsent) {
      // Nimeä ei taivuteta (Kettunen → Kettusella), joten lause on muotoiltu perusmuodolle.
      keyWarning = `Avaimen ${key.key.code} haltija ${nameOf(key.holder)} on poissa. Sovi avaimen luovutus ennen vuoroa.`;
    }

    // Onko avaimen haltija jo lähettänyt viestin luovutuksesta?
    const handoverMsg = key && (data.messages ?? [])
      .filter((m) => m.keyId === key.key.id && m.fromId === key.holder)
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0];
    if (keyWarning && handoverMsg) {
      keyWarning += ` Viesti (${nameOf(handoverMsg.fromId)}): "${handoverMsg.text}"`;
    }

    // ---------- EHDOKKAAT ----------
    const { available, unavailable } = suggestSubstitutes(shift, data);

    const candidateItems = available.map((c, index) => {
      const isCurrent = (shift.status === 'substituted' && c.employee.id === shift.employeeId) ||
        (shift.status === 'pending' && c.employee.id === shift.pendingEmployeeId);
      return el('li', { class: `candidate${index === 0 ? ' candidate--best' : ''}` },
        el('div', { class: 'candidate-head' },
          el('span', { class: 'candidate-name' }, c.employee.name),
          index === 0 ? el('span', { class: 'pill pill--best' }, 'Paras ehdotus') : null,
        ),
        el('ul', { class: 'reason-list', 'aria-label': 'Perustelut' },
          c.reasons.map((r) => el('li', { class: `reason reason--${r.tone}` }, r.text)),
        ),
        isCurrent
          ? el('span', { class: 'pill pill--sub' }, shift.status === 'pending' ? 'Pyyntö lähetetty' : 'Nykyinen sijainen')
          : el('button', {
            type: 'button',
            class: `btn ${index === 0 ? 'btn-primary' : 'btn-ghost'} btn-small`,
            // Ikkunan auetessa kohdistus menee suoraan parhaaseen ehdotukseen.
            autofocus: index === 0,
            // Valinta ei vielä nimeä sijaista: työntekijän pitää hyväksyä pyyntö.
            onclick: () => apply(
              { type: 'substitute', employeeId: c.employee.id, accepted: false, declinedBy, requestedAt: new Date().toISOString() },
              `Sijaisuuspyyntö lähetetty: ${c.employee.name}`,
            ),
          }, 'Lähetä pyyntö'),
      );
    });

    const showCandidates = shift.status !== 'ok';

    // ---------- TOIMINNOT ----------
    const actions = [];
    if (shift.status === 'uncovered') {
      actions.push(el('button', {
        type: 'button',
        class: 'btn btn-link',
        onclick: () => apply({ type: 'postponed', declinedBy }, `${siteName} ${formatDateShort(shift.date)} merkitty siirrettäväksi`),
      }, 'Ei sopivaa tekijää: merkitse käynti siirrettäväksi'));
    }
    if (shift.status === 'substituted') {
      actions.push(el('button', {
        type: 'button',
        class: 'btn btn-link btn-danger',
        onclick: () => apply(reopen(), 'Sijaisuus peruttu'),
      }, 'Peru sijaisuus'));
    }
    if (shift.status === 'pending') {
      actions.push(el('button', {
        type: 'button',
        class: 'btn btn-link btn-danger',
        onclick: () => apply(reopen(), 'Sijaisuuspyyntö peruttu'),
      }, 'Peru pyyntö'));
    }
    if (shift.status === 'postponed') {
      actions.push(el('button', {
        type: 'button',
        class: 'btn btn-link',
        onclick: () => apply(reopen(), 'Siirto peruttu'),
      }, 'Peru siirto'));
    }

    content.replaceChildren(
      el('header', { class: 'dialog-header' },
        el('div', {},
          el('h2', { id: 'sd-title' }, siteName),
          el('p', { class: 'muted' }, when),
        ),
        el('button', { type: 'button', class: 'dialog-close', 'aria-label': 'Sulje', onclick: () => dialog.close() }, '×'),
      ),
      el('p', { class: statusClass }, statusText),
      keyWarning ? el('p', { class: 'status-box status-box--warning' }, keyWarning) : null,
      showCandidates
        ? el('section', { 'aria-labelledby': 'sd-candidates' },
          el('h3', { id: 'sd-candidates' }, 'Sijaisehdotukset'),
          available.length
            ? el('ol', { class: 'candidate-list' }, candidateItems)
            : el('p', { class: 'muted' }, 'Kukaan ei ole vapaana tähän aikaan.'),
          unavailable.length
            ? el('details', { class: 'unavailable' },
              el('summary', {}, `Ei käytettävissä (${unavailable.length})`),
              el('ul', {}, unavailable.map((u) => el('li', {}, el('strong', {}, u.employee.name), ` – ${u.reason}`))),
            )
            : null,
        )
        : null,
      actions.length ? el('footer', { class: 'dialog-footer' }, actions) : null,
    );

    dialog.showModal();
  }

  return { open };
}

// Avaimen luovutuksen keskustelu: viestit, vastauskenttä ja avaimen kuittaus.
// Käytetään siivoojan ja esihenkilön viesteissä sekä siivoojan vuoron tiedoissa.

import { el, showToast } from './dom.js';
import { confirmHandover, replyTo, threadOf } from './keys.js';

// '2026-11-30T10:05:00Z' → '30.11. klo 12.05'

export function formatSent(iso) {
  const d = new Date(iso);
  return `${d.getDate()}.${d.getMonth() + 1}. klo ${d.getHours()}.${String(d.getMinutes()).padStart(2, '0')}`;
}

// data: ajantasainen data, root: keskustelun aloitusviesti, user: kirjautunut käyttäjä.
// save(newData) tallentaa ja päivittää sivun. showSubject: näytetäänkö avain ja kohde otsikkona.

export function messageThread({ data, root, user, save, showSubject = true }) {
  const nameOf = (id) => data.users.find((u) => u.id === id)?.name ?? '';
  const key = data.keys.find((k) => k.id === root.keyId);
  const messages = threadOf(data.messages, root.id);
  const other = root.fromId === user.id ? root.toId : root.fromId;

  // Avaimen kuittaa vastaanottaja, kun avain on vielä lähettäjällä.

  const canConfirm = root.toId === user.id && !root.confirmedAt && key?.holder === root.fromId;

  const textarea = el('textarea', {
    rows: 2,
    maxlength: 500,
    'aria-label': `Vastaa: ${nameOf(other)}`,
    placeholder: 'Kirjoita vastaus…',
  });

  const form = el('form', {
    class: 'form thread-reply',
    onsubmit: (event) => {
      event.preventDefault();
      const text = textarea.value.trim();
      if (!text) return textarea.focus();
      const fresh = structuredClone(data);
      try {
        fresh.messages.push(replyTo(fresh.messages, root.id, user.id, text));
      } catch (error) {
        showToast(error.message);
        return;
      }
      save(fresh);
      showToast(`Vastaus lähetetty: ${nameOf(other)}`);
    },
  },
  textarea,
  el('button', { type: 'submit', class: 'btn btn-primary btn-small' }, 'Lähetä'),
  );

  return el('div', { class: 'thread' },
    showSubject
      ? el('p', { class: 'message-subject' },
        `Avaimen ${key?.code ?? ''} luovutus – ${data.sites.find((s) => s.id === key?.siteId)?.name ?? ''}`)
      : null,
    el('ul', { class: 'thread-messages' }, messages.map((m) =>
      el('li', { class: `bubble${m.fromId === user.id ? ' bubble--mine' : ''}` },
        el('p', { class: 'bubble-meta' }, `${m.fromId === user.id ? 'Sinä' : nameOf(m.fromId)} · ${formatSent(m.sentAt)}`),
        el('p', { class: 'bubble-text' }, m.text),
      ))),
    root.confirmedAt
      ? el('p', { class: 'muted small' }, `Avain kuitattu vastaanotetuksi ${formatSent(root.confirmedAt)}.`)
      : form,
    canConfirm
      ? el('button', {
        type: 'button',
        class: 'btn btn-ghost btn-small',
        onclick: () => {
          const fresh = structuredClone(data);
          try {
            Object.assign(fresh, confirmHandover(fresh, root.id, user.id));
          } catch (error) {
            showToast(error.message);
            return;
          }
          save(fresh);
          showToast(`Avain ${key.code} kuitattu vastaanotetuksi.`);
        },
      }, user.role === 'esihenkilo' ? 'Kuittaa avain toimistolle' : 'Kuittaa avain vastaanotetuksi')
      : null,
  );
}

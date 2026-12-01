// Sopimuksen ja kohteen muokkausikkuna (kynäikoni sopimustaulukossa).
// Kaikki muutokset tallennetaan kerralla Tallenna-napista.

import { addMinutes } from './schedule.js';
import { el, formatDateShort, formatTime, formatWeekdays, showToast, WEEKDAY_SHORT } from './dom.js';
import { applyEdit } from './contracts.js';

const DURATIONS = [30, 60, 90, 120, 180, 240, 360, 480];
const COMMENT_FROM = { tilaaja: 'Tilaaja', esihenkilo: 'Esihenkilö' };

const formatDuration = (min) => (min < 60 ? `${min} min` : `${String(min / 60).replace('.', ',')} h`);

// getData: palauttaa ajantasaisen datan. save: tallentaa ja päivittää näkymät. user: esihenkilö.

export function createContractEditor({ getData, save, user }) {
  const dialog = document.getElementById('edit-dialog');
  const content = document.getElementById('ed-content');

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  function open(contractId) {
    const data = getData();
    const contract = data.contracts.find((c) => c.id === contractId);
    const site = data.sites.find((s) => s.id === contract.siteId);
    const cleaners = data.users.filter((u) => u.role === 'siivooja' && u.active);
    const nameOf = (id) => data.users.find((u) => u.id === id)?.name ?? '';
    const sharedWith = data.contracts.filter((c) => c.siteId === site.id && c.id !== contract.id).length;
    const removed = new Set();

    // Merkinnän kirjoittaja täytetään valmiiksi sen mukaan, kuka merkinnän tekee.

    const tilaajaAuthor = site.contact ? `${site.contact.name}, ${site.contact.role.toLowerCase()}` : '';
    const defaultAuthor = (from) => (from === 'tilaaja' ? tilaajaAuthor : user.name);

    const field = (label, input) => [el('label', { for: input.id }, label), input];
    const input = (id, value, attrs = {}) => el('input', { id, value: value ?? '', autocomplete: 'off', ...attrs });
    const textarea = (id, value, attrs = {}) => {
      const node = el('textarea', { id, ...attrs });
      node.value = value ?? '';
      return node;
    };

    // ---------- SOPIMUS ----------

    const weekdayPicker = el('div', { class: 'weekday-picker' },
      WEEKDAY_SHORT.map((label, i) =>
        el('label', { class: 'weekday-option' },
          el('input', { type: 'checkbox', name: 'ed-weekdays', value: i + 1, checked: contract.weekdays.includes(i + 1) }),
          el('span', {}, label),
        )));

    const startInput = input('ed-start', contract.start, { type: 'time', step: 900 });
    const durationSelect = el('select', { id: 'ed-duration' },
      [...new Set([...DURATIONS, contract.durationMin])].sort((a, b) => a - b).map((min) =>
        el('option', { value: min, selected: min === contract.durationMin }, formatDuration(min))));
    const employeeSelect = el('select', { id: 'ed-employee' },
      el('option', { value: '' }, 'Ei vielä nimetty'),
      cleaners.map((u) => el('option', { value: u.id, selected: u.id === contract.employeeId }, u.name)));

    // ---------- KOHDE ----------

    const nameInput = input('ed-name', site.name, { maxlength: 80 });
    const addressInput = input('ed-address', site.address, { maxlength: 120 });
    const instructionsInput = textarea('ed-instructions', site.instructions, { rows: 2, maxlength: 300 });
    const doorInput = input('ed-door', site.accessInfo?.doorCode, { maxlength: 12 });
    const alarmInput = input('ed-alarm', site.accessInfo?.alarmCode, { maxlength: 12 });
    const contactNameInput = input('ed-contact-name', site.contact?.name, { maxlength: 60 });
    const contactRoleInput = input('ed-contact-role', site.contact?.role, { maxlength: 60 });
    const contactPhoneInput = input('ed-contact-phone', site.contact?.phone, { type: 'tel', maxlength: 30 });
    const contactEmailInput = input('ed-contact-email', site.contact?.email, { type: 'email', maxlength: 80 });
    const tasksInput = textarea('ed-tasks', (site.tasks ?? []).join('\n'), { rows: 4 });

    // ---------- MERKINNÄT ----------

    const commentList = el('ul', { class: 'comment-list' });

    function renderComments() {
      const comments = site.comments ?? [];
      commentList.replaceChildren(...(comments.length
        ? comments.map((c, index) => {
          const isRemoved = removed.has(index);
          return el('li', { class: `comment comment--${c.from}${isRemoved ? ' comment--removed' : ''}` },
            el('p', { class: 'comment-meta' },
              el('span', { class: 'comment-from' }, COMMENT_FROM[c.from] ?? 'Merkintä'),
              ` ${c.author} · ${formatDateShort(c.date)}`),
            el('p', { class: 'comment-text' }, c.text),
            el('button', {
              type: 'button',
              class: 'btn btn-link btn-danger',
              onclick: () => {
                if (isRemoved) removed.delete(index);
                else removed.add(index);
                renderComments();
              },
            }, isRemoved ? 'Palauta' : 'Poista'),
          );
        })
        : [el('li', { class: 'empty-state' }, 'Ei merkintöjä.')]));
    }

    const authorInput = input('ed-author', defaultAuthor('tilaaja'), { maxlength: 80 });
    const commentInput = textarea('ed-comment', '', { rows: 2, maxlength: 400, placeholder: 'Esim. Keittiön lattia vahataan perjantaina, älä pese sitä märkänä.' });
    const fromChoice = el('div', { class: 'choice-group' },
      Object.entries(COMMENT_FROM).map(([value, label]) =>
        el('label', { class: 'choice' },
          el('input', {
            type: 'radio',
            name: 'ed-from',
            value,
            checked: value === 'tilaaja',
            onchange: () => {

              // Kirjoittaja vaihtuu vain, jos sitä ei ole muokattu käsin.

              const other = value === 'tilaaja' ? 'esihenkilo' : 'tilaaja';
              if (authorInput.value === defaultAuthor(other) || !authorInput.value) authorInput.value = defaultAuthor(value);
            },
          }),
          el('span', {}, label),
        )));

    // ---------- TALLENNUS ----------

    const message = el('p', { class: 'form-message form-message--error', role: 'alert', hidden: true });

    function onSave(event) {
      event.preventDefault();
      const edit = {
        contractId: contract.id,
        contract: {
          weekdays: [...form.querySelectorAll('input[name="ed-weekdays"]:checked')].map((cb) => Number(cb.value)),
          start: startInput.value,
          durationMin: Number(durationSelect.value),
          employeeId: employeeSelect.value || null,
        },
        site: {
          name: nameInput.value,
          address: addressInput.value,
          instructions: instructionsInput.value,
          contactName: contactNameInput.value,
          contactRole: contactRoleInput.value,
          contactPhone: contactPhoneInput.value,
          contactEmail: contactEmailInput.value,
          tasksText: tasksInput.value,
          doorCode: doorInput.value,
          alarmCode: alarmInput.value,
        },
        removeComments: [...removed],
        newComment: {
          from: form.querySelector('input[name="ed-from"]:checked').value,
          author: authorInput.value || defaultAuthor('tilaaja'),
          text: commentInput.value,
        },
      };

      const result = applyEdit(getData(), edit);
      if (result.error === 'conflict') {
        const details = result.conflicts
          .map(({ contract: c, weekdays }) =>
            `${data.sites.find((s) => s.id === c.siteId)?.name} ${formatWeekdays(weekdays)} klo ${formatTime(c.start)}–${formatTime(addMinutes(c.start, c.durationMin))}`)
          .join('; ');
        message.textContent = `${nameOf(edit.contract.employeeId)} on jo varattu samaan aikaan: ${details}.`;
        message.hidden = false;
        return;
      }
      if (result.error) {
        message.textContent = result.error;
        message.hidden = false;
        return;
      }

      save(result.data);
      dialog.close();
      showToast(`Muutokset tallennettu: ${edit.site.name.trim()}`);
    }

    const form = el('form', { class: 'form edit-form', onsubmit: onSave },
      el('header', { class: 'dialog-header' },
        el('div', {},
          el('h2', { id: 'ed-title' }, `Muokkaa: ${site.name}`),
          el('p', { class: 'muted' }, `${formatWeekdays(contract.weekdays)} klo ${formatTime(contract.start)}–${formatTime(addMinutes(contract.start, contract.durationMin))}`),
        ),
        el('button', { type: 'button', class: 'dialog-close', 'aria-label': 'Sulje', onclick: () => dialog.close() }, '×'),
      ),

      el('section', { class: 'edit-section', 'aria-labelledby': 'ed-contract-title' },
        el('h3', { id: 'ed-contract-title' }, 'Sopimus'),
        el('fieldset', {}, el('legend', {}, 'Viikonpäivät'), weekdayPicker),
        el('div', { class: 'form-row' },
          el('div', {}, field('Alkaa klo', startInput)),
          el('div', {}, field('Kesto', durationSelect)),
        ),
        field('Vakiosiivooja', employeeSelect),
      ),

      el('section', { class: 'edit-section', 'aria-labelledby': 'ed-site-title' },
        el('h3', { id: 'ed-site-title' }, 'Kohde'),
        sharedWith
          ? el('p', { class: 'muted small' }, `Kohteen tiedot ovat yhteiset kaikille sen sopimuksille (${sharedWith + 1} sopimusta).`)
          : null,
        field('Nimi', nameInput),
        field('Osoite', addressInput),
        field('Kulkuohje', instructionsInput),
        el('div', { class: 'form-row' },
          el('div', {}, field('Ovikoodi', doorInput)),
          el('div', {}, field('Hälytyskoodi', alarmInput)),
        ),
        el('div', { class: 'form-row' },
          el('div', {}, field('Yhteyshenkilö', contactNameInput)),
          el('div', {}, field('Rooli', contactRoleInput)),
        ),
        el('div', { class: 'form-row' },
          el('div', {}, field('Puhelin', contactPhoneInput)),
          el('div', {}, field('Sähköposti', contactEmailInput)),
        ),
        field('Tehtävät (yksi per rivi)', tasksInput),
      ),

      el('section', { class: 'edit-section', 'aria-labelledby': 'ed-comments-title' },
        el('h3', { id: 'ed-comments-title' }, 'Merkinnät'),
        el('p', { class: 'muted small' }, 'Merkinnät näkyvät siivoojalle vuoron tiedoissa.'),
        commentList,
        el('fieldset', {}, el('legend', {}, 'Uusi merkintä'), fromChoice),
        field('Kirjoittaja', authorInput),
        field('Merkintä', commentInput),
      ),

      message,
      el('footer', { class: 'edit-actions' },
        el('button', { type: 'submit', class: 'btn btn-primary' }, 'Tallenna'),
        el('button', { type: 'button', class: 'btn btn-link', onclick: () => dialog.close() }, 'Peruuta'),
      ),
    );

    renderComments();
    content.replaceChildren(form);
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  return { open };
}

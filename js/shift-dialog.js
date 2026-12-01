// Vuoron tiedot ja sijaisehdotukset ikkunassa (<dialog>).
// Selaimen oma dialog hoitaa saavutettavuuden: Esc sulkee, ja kohdistus pysyy ikkunan sisällä.

import { el, formatDateShort, formatTime, formatWeekdays, showToast } from './dom.js';
import {
  ABSENCE_REASONS, addRequests, describeDecline, removeRequest, findAbsence, keyStatus, resolveShift, suggestNewTimes, suggestSubstitutes,
} from './substitutes.js';
import { generateShifts, parseDate } from './schedule.js';
import { accessWindow, shiftDoer } from './keys.js';

// getData: palauttaa ajantasaisen datan. save: tallentaa ja päivittää näkymät.

export function createShiftDialog({ getData, save, user }) {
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
    // keepOpen: ikkuna piirretään uudelleen ja jää auki (esim. pyyntöjä lähetetään useammalle peräkkäin).

    function apply(change, message, { keepOpen = false, focus = null } = {}) {
      const fresh = getData();
      fresh.shiftOverrides ??= {};
      if (change === null) delete fresh.shiftOverrides[shift.id];
      else fresh.shiftOverrides[shift.id] = change;
      save(fresh);
      if (keepOpen) refresh(shift.id, shift.date, focus);
      else dialog.close();
      showToast(message);
    }

    // Kieltäytyneet säilyvät muistissa, vaikka vuoron tila muuttuu.
    // Tilassa näytetään vain kieltäytymiset, joihin työntekijä kirjoitti viestin.

    const declines = shift.declines ?? [];
    const declinedText = declines
      .filter((d) => describeDecline(d))
      .map((d) => ` ${nameOf(d.employeeId)} ei pääse: ${describeDecline(d)}`)
      .join('');

    // Vuoron vapauttaminen: kieltäytyneiden lista säilyy, muuten poikkeus poistetaan.

    const reopen = () => (declines.length ? { type: 'open', declines } : null);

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
      statusText = shift.pendingEmployeeIds.length === 1
        ? 'Odotetaan vastausta. Voit lähettää pyynnön samalla muillekin: nopein hyväksyjä saa vuoron.'
        : 'Odotetaan vastausta. Nopein hyväksyjä saa vuoron, ja muiden pyynnöt raukeavat.';
      statusText += declinedText;
      statusClass += ' status-box--pending';
    } else if (shift.status === 'substituted') {
      // Tekijä on voitu vaihtaa myös ilman poissaoloa (vuoro avattu kalenterista).

      const originalAway = shift.originalEmployeeId && findAbsence(data.absences, shift.originalEmployeeId, shift.date);
      statusText = !shift.originalEmployeeId
        ? `${nameOf(shift.employeeId)} hyväksyi käynnin.`
        : originalAway
          ? `${nameOf(shift.employeeId)} hyväksyi sijaisuuden. Vakiosiivooja ${nameOf(shift.originalEmployeeId)} on poissa.`
          : `${nameOf(shift.employeeId)} hyväksyi käynnin vakiosiivoojan (${nameOf(shift.originalEmployeeId)}) sijaan.`;
      statusClass += ' status-box--sub';
    } else if (shift.status === 'postponed') {
      statusText = 'Käynti on merkitty siirrettäväksi. Sovi asiakkaan kanssa uusi aika.';
      statusClass += ' status-box--postponed';
    } else {
      statusText = `Vuoro on kunnossa: ${nameOf(shift.employeeId)} hoitaa käynnin vakiosiivoojana.`;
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

    // ---------- VUORON TIEDOT ----------

    // Esihenkilö näkee kaikki vuoron tiedot paitsi ovi- ja hälytyskoodit:
    // ne näkyvät vain vuoron tekijälle ja vain vuoron aikana.

    const site = data.sites.find((s) => s.id === shift.siteId) ?? {};
    const contract = data.contracts.find((c) => c.id === shift.contractId);
    const holderText = !key ? 'Ei avainta'
      : key.holder === 'toimisto' ? `${key.key.code} · toimistolla`
        : key.holder === 'kadonnut' ? `${key.key.code} · kadonnut`
          : `${key.key.code} · ${nameOf(key.holder)}`;
    const win = accessWindow(shift);
    const clock = (d) => `${d.getHours()}.${String(d.getMinutes()).padStart(2, '0')}`;
    const fact = (label, value) => el('div', {}, el('dt', {}, label), el('dd', {}, value));
    const comments = site.comments ?? [];

    const details = el('section', { class: 'shift-facts', 'aria-labelledby': 'sd-details' },
      el('h3', { id: 'sd-details' }, 'Vuoron tiedot'),
      el('dl', { class: 'fact-list' },
        fact('Tekijä', shiftDoer(shift) ? nameOf(shiftDoer(shift)) : 'Ei vahvistettua tekijää'),
        fact('Vakiosiivooja', nameOf(shift.originalEmployeeId) || 'Ei nimetty'),
        fact('Toistuu', contract ? `${formatWeekdays(contract.weekdays)} klo ${formatTime(contract.start)}` : '–'),
        fact('Osoite', site.address || '–'),
        fact('Avain', holderText),
        fact('Kulkutiedot', site.accessInfo
          ? `Tekijä näkee koodit klo ${clock(win.opensAt)}–${clock(win.closesAt)}`
          : 'Ei kulkukoodeja'),
        site.contact ? fact('Yhteyshenkilö', `${site.contact.name}, ${site.contact.role}`) : null,
      ),
      site.instructions ? el('p', { class: 'fact-text' }, el('strong', {}, 'Kulkuohje: '), site.instructions) : null,
      site.tasks?.length
        ? el('details', { class: 'fact-more' },
          el('summary', {}, `Tehtävät (${site.tasks.length})`),
          el('ul', { class: 'task-list' }, site.tasks.map((t) => el('li', {}, t))))
        : null,
      comments.length
        ? el('details', { class: 'fact-more' },
          el('summary', {}, `Merkinnät (${comments.length})`),
          el('ul', { class: 'comment-list' }, comments.map((c) =>
            el('li', { class: `comment comment--${c.from}` },
              el('p', { class: 'comment-meta' }, `${c.author} · ${formatDateShort(c.date)}`),
              el('p', { class: 'comment-text' }, c.text)))))
        : null,
    );

    // ---------- ILMOITUS ASIAKKAALLE (siirretty käynti) ----------

    const contactSection = shift.status === 'postponed' ? customerNotice(shift, site, siteName, declines) : null;

    // ---------- EHDOKKAAT ----------

    // Kunnossa olevalla vuorolla ehdotukset ovat piilossa: tekijän voi vaihtaa, mutta se ei ole pääasia.

    const isOk = shift.status === 'ok';
    const { available, unavailable } = suggestSubstitutes(shift, data);

    // Pyyntö voi olla auki usealla yhtä aikaa. Uudet vastaanottajat lisätään odottavaan pyyntöön.

    const isRequested = (id) => shift.status === 'pending' && shift.pendingEmployeeIds.includes(id);
    const notYetAsked = available.filter((c) => !isRequested(c.employee.id) &&
      !(shift.status === 'substituted' && c.employee.id === shift.employeeId));
    const sendAll = notYetAsked.length >= 2;

    // Pyynnön jälkeen ikkuna jää auki, jotta saman tien voi pyytää muitakin.
    // Kohdistus palaa saman ehdokkaan kohdalle, ettei paikka hukkaannu.

    function request(people) {
      const names = people.map((p) => p.name);
      apply(
        addRequests(data.shiftOverrides?.[shift.id], people.map((p) => p.id), declines),
        names.length === 1 ? `Sijaisuuspyyntö lähetetty: ${names[0]}` : `Sijaisuuspyyntö lähetetty ${names.length} tekijälle`,
        { keepOpen: true, focus: people.length === 1 ? [`.candidate [data-cancel="${people[0].id}"]`] : ['#sd-requests'] },
      );
    }

    function cancelRequest(employeeId) {
      const change = removeRequest(data.shiftOverrides?.[shift.id], employeeId);
      apply(change, `Pyyntö peruttu: ${nameOf(employeeId)}`, {
        keepOpen: true,
        focus: ['#sd-requests', `[data-request="${employeeId}"]`],
      });
    }

    const cancelButton = (id, label = 'Peru') => el('button', {
      type: 'button',
      class: 'btn btn-link btn-danger btn-small',
      'data-cancel': id,
      'aria-label': `Peru pyyntö: ${nameOf(id)}`,
      onclick: () => cancelRequest(id),
    }, label);

    // Lähetetyt pyynnöt heti tilan alla: kenelle, milloin, ja peruminen.

    const sentAt = data.shiftOverrides?.[shift.id]?.sentAt ?? {};
    const requestList = shift.status === 'pending'
      ? el('section', { class: 'request-status', id: 'sd-requests', tabindex: '-1', 'aria-labelledby': 'sd-requests-title' },
        el('h3', { id: 'sd-requests-title' }, `Pyyntö lähetetty (${shift.pendingEmployeeIds.length})`),
        el('ul', {}, shift.pendingEmployeeIds.map((id) =>
          el('li', {},
            el('span', { class: 'request-dot', 'aria-hidden': 'true' }),
            el('strong', {}, nameOf(id)),
            el('span', { class: 'muted small' }, sentAt[id] ? `lähetetty ${clock(new Date(sentAt[id]))} · odottaa vastausta` : 'odottaa vastausta'),
            cancelButton(id),
          ))),
      )
      : null;

    const candidateItems = available.map((c, index) => {
      const isCurrent = (shift.status === 'substituted' && c.employee.id === shift.employeeId) ||
        isRequested(c.employee.id);
      return el('li', { class: `candidate${index === 0 ? ' candidate--best' : ''}` },
        el('div', { class: 'candidate-head' },
          el('span', { class: 'candidate-name' }, c.employee.name),
          index === 0 ? el('span', { class: 'pill pill--best' }, 'Paras ehdotus') : null,
        ),
        el('ul', { class: 'reason-list', 'aria-label': 'Perustelut' },
          c.reasons.map((r) => el('li', { class: `reason reason--${r.tone}` }, r.text)),
        ),
        isCurrent
          ? el('div', { class: 'candidate-sent' },
            el('span', { class: `pill ${shift.status === 'pending' ? 'pill--pending' : 'pill--sub'}` },
              shift.status === 'pending' ? 'Pyyntö lähetetty' : 'Nykyinen sijainen'),
            shift.status === 'pending' ? cancelButton(c.employee.id, 'Peru pyyntö') : null)
          : el('button', {
            'data-request': c.employee.id,
            type: 'button',
            class: `btn ${index === 0 && !sendAll ? 'btn-primary' : 'btn-ghost'} btn-small`,

            // Ikkunan auetessa kohdistus menee suoraan parhaaseen ehdotukseen.

            autofocus: index === 0 && !isOk && !contactSection && !sendAll,

            // Valinta ei vielä nimeä sijaista: työntekijän pitää hyväksyä pyyntö.

            onclick: () => request([c.employee]),
          }, 'Lähetä pyyntö'),
      );
    });

    const candidateSection = el('section', { 'aria-labelledby': 'sd-candidates' },
      el('h3', { id: 'sd-candidates' }, isOk ? 'Ehdotetut tekijät' : 'Sijaisehdotukset'),

      // Nopein tapa: pyyntö kaikille vapaille kerralla.

      sendAll
        ? el('div', { class: 'send-all' },
          el('button', {
            type: 'button',
            class: 'btn btn-primary',
            autofocus: !isOk && !contactSection,
            onclick: () => request(notYetAsked.map((c) => c.employee)),
          }, `Lähetä pyyntö kaikille vapaille (${notYetAsked.length})`),
          el('p', { class: 'muted small' }, 'Nopein hyväksyjä saa vuoron, ja muiden pyynnöt raukeavat. Voit myös valita tekijät yksitellen alta.'),
        )
        : null,
      available.length
        ? el('ol', { class: 'candidate-list' }, candidateItems)
        : el('p', { class: 'muted' }, 'Kukaan ei ole vapaana tähän aikaan.'),
      unavailable.length
        ? el('details', { class: 'unavailable' },
          el('summary', {}, `Ei käytettävissä (${unavailable.length})`),
          el('ul', {}, unavailable.map((u) => el('li', {}, el('strong', {}, u.employee.name), ` – ${u.reason}`))),
        )
        : null,
    );

    // ---------- TOIMINNOT ----------

    const actions = [];
    if (shift.status === 'uncovered') {
      actions.push(el('button', {
        type: 'button',
        class: 'btn btn-link',

        // Siirron jälkeen ikkuna avautuu heti uudelleen asiakkaan yhteystietoihin.

        onclick: () => {
          apply({ type: 'postponed', declines }, `${siteName} ${formatDateShort(shift.date)} merkitty siirrettäväksi`);
          openFresh(shift.id, shift.date);
        },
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
        onclick: () => apply(reopen(), shift.pendingEmployeeIds.length > 1 ? 'Sijaisuuspyynnöt peruttu' : 'Sijaisuuspyyntö peruttu'),
      }, shift.pendingEmployeeIds.length > 1 ? 'Peru kaikki pyynnöt' : 'Peru pyyntö'));
    }
    if (shift.status === 'postponed') {
      actions.push(el('button', {
        type: 'button',
        class: 'btn btn-link',
        onclick: () => apply(reopen(), 'Siirto peruttu'),
      }, 'Peru siirto'));
    }

    // replaceChildren ei suodata tyhjiä arvoja (null näkyisi tekstinä), joten ne poistetaan itse.

    content.replaceChildren(...[
      el('header', { class: 'dialog-header' },
        el('div', {},
          el('h2', { id: 'sd-title', tabindex: '-1' }, siteName),
          el('p', { class: 'muted' }, when),
        ),
        el('button', { type: 'button', class: 'dialog-close', 'aria-label': 'Sulje', onclick: () => dialog.close() }, '×'),
      ),
      el('p', { class: statusClass }, statusText),
      requestList,
      keyWarning ? el('p', { class: 'status-box status-box--warning' }, keyWarning) : null,

      // Ensin ratkaistava asia: kunnossa olevassa vuorossa tiedot, siirretyssä asiakkaan
      // tavoittaminen, muuten sijaiset. Sijaiset ovat aina saatavilla, tarvittaessa suljettuina.

      ...(isOk
        ? [details, el('details', { class: 'change-doer' }, el('summary', {}, 'Vaihda tekijä tälle käynnille'), candidateSection)]
        : contactSection
          ? [contactSection, el('details', { class: 'change-doer' }, el('summary', {}, 'Löytyikö tekijä sittenkin? Näytä sijaisehdotukset'), candidateSection), details]
          : [candidateSection, details]),
      actions.length ? el('footer', { class: 'dialog-footer' }, actions) : null,
    ].filter(Boolean));

    if (!dialog.open) dialog.showModal();
  }

  // Piirtää auki olevan ikkunan uudelleen tuoreesta datasta. Vierityskohta säilyy,
  // ja kohdistus siirtyy annettuun elementtiin (tai otsikkoon, jos sitä ei enää ole).

  function refresh(shiftId, date, focus) {
    const scroll = dialog.scrollTop;
    openFresh(shiftId, date);
    dialog.scrollTop = scroll;
    const target = [...(focus ?? []), '#sd-title'].map((selector) => content.querySelector(selector)).find(Boolean);
    target?.focus({ preventScroll: true });
  }

  // Avaa vuoron uudelleen tallennetun datan pohjalta (tila on voinut juuri muuttua).

  function openFresh(shiftId, date) {
    const data = getData();
    const raw = generateShifts(data.contracts, parseDate(date), 1).find((s) => s.id === shiftId);
    if (raw) open(resolveShift(raw, data));
  }

  // Siirretyn käynnin ilmoitus asiakkaalle: yhteystiedot, uudet aikaehdotukset ja valmis viesti.
  // Asiakas ei ole järjestelmän käyttäjä, joten viesti lähtee esihenkilön omasta sähköpostista
  // tai puhelimesta, ja järjestelmään kirjataan, että asiakkaalle on ilmoitettu.

  function customerNotice(shift, site, siteName, declines) {
    const data = getData();
    const contact = site.contact;
    const notice = shift.notice;
    const proposals = suggestNewTimes(shift, data);
    const when = `${formatDateShort(shift.date)} klo ${formatTime(shift.start)}–${formatTime(shift.end)}`;
    const proposalText = (p) => `${formatDateShort(p.date)} klo ${formatTime(p.start)}–${formatTime(p.end)}`;
    const subject = `Siivouskäynnin siirto: ${siteName} ${formatDateShort(shift.date)}`;

    function messageFor(chosen) {
      const greeting = contact ? `Hei ${contact.name.split(' ')[0]},` : 'Hei,';
      const times = chosen.length
        ? `Sopisiko jokin näistä ajoista:\n${chosen.map((p) => `– ${proposalText(p)}`).join('\n')}\n\nVastaa tähän viestiin tai soita, niin vahvistamme ajan.`
        : 'Kertoisitko, mikä aika sopisi teille? Vahvistamme uuden ajan mahdollisimman pian.';
      return `${greeting}\n\nValitettavasti emme pääse siivoamaan kohdetta ${siteName} ${when} sovitusti. ` +
        `Pahoittelemme muutosta.\n\n${times}\n\nYstävällisin terveisin\n${user?.name ?? ''}`;
    }

    const checkboxes = proposals.map((p, index) => el('input', { type: 'checkbox', value: index, checked: true }));
    const chosen = () => proposals.filter((_, index) => checkboxes[index].checked);

    const textarea = el('textarea', { id: 'cn-text', rows: 9, maxlength: 1500 });
    textarea.value = messageFor(chosen());

    // Sähköpostilinkki päivittyy viestin mukana, joten muokattu teksti siirtyy sähköpostiohjelmaan.

    const mailLink = contact?.email
      ? el('a', { class: 'btn btn-primary btn-small', href: '#' }, 'Avaa sähköpostissa')
      : null;
    const updateMail = () => {
      if (mailLink) mailLink.href = `mailto:${contact.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(textarea.value)}`;
    };
    updateMail();
    textarea.addEventListener('input', updateMail);
    checkboxes.forEach((cb) => cb.addEventListener('change', () => {
      textarea.value = messageFor(chosen());
      updateMail();
    }));

    const channel = el('select', { id: 'cn-channel', class: 'notice-channel' },
      ['Sähköposti', 'Puhelu', 'Tekstiviesti'].map((c) => el('option', { value: c }, c)));

    const record = () => {
      const fresh = getData();
      fresh.shiftOverrides ??= {};
      fresh.shiftOverrides[shift.id] = {
        type: 'postponed',
        declines,
        notice: {
          at: new Date().toISOString(),
          by: user?.id ?? null,
          channel: channel.value,
          text: textarea.value.trim(),
          proposals: chosen().map((p) => ({ date: p.date, start: p.start, end: p.end, employeeId: p.employee.id })),
        },
      };
      save(fresh);
      dialog.close();
      showToast(`Kirjattu: asiakkaalle ilmoitettu (${channel.value.toLowerCase()})`);
    };

    const stamp = (iso) => {
      const d = new Date(iso);
      return `${d.getDate()}.${d.getMonth() + 1}. klo ${d.getHours()}.${String(d.getMinutes()).padStart(2, '0')}`;
    };

    return el('section', { class: 'customer-notice form', 'aria-labelledby': 'cn-title' },
      notice
        ? el('p', { class: 'status-box status-box--ok' },
          `Asiakkaalle ilmoitettu ${stamp(notice.at)} (${notice.channel.toLowerCase()}).` +
            (notice.proposals.length ? ` Ehdotetut ajat: ${notice.proposals.map(proposalText).join(', ')}.` : '') +
            ' Odotetaan asiakkaan vastausta.')
        : null,
      el('h3', { id: 'cn-title' }, notice ? 'Ota uudelleen yhteyttä' : 'Ilmoita asiakkaalle'),

      contact
        ? el('div', { class: 'contact-card' },
          el('div', {},
            el('strong', {}, contact.name),
            el('span', { class: 'muted small' }, contact.role),
          ),
          el('div', { class: 'contact-actions' },
            contact.phone
              ? el('a', { class: 'btn btn-ghost btn-small', href: `tel:${contact.phone.replace(/\s/g, '')}` },
                el('span', { 'aria-hidden': 'true' }, '📞 '), contact.phone)
              : null,
            contact.email
              ? el('a', { class: 'btn btn-ghost btn-small', href: `mailto:${contact.email}` },
                el('span', { 'aria-hidden': 'true' }, '✉ '), contact.email)
              : null,
          ),
        )
        : el('p', { class: 'status-box status-box--warning' },
          'Kohteelle ei ole merkitty yhteyshenkilöä. Lisää se sopimuksen muokkauksessa (Sopimukset → kynäikoni).'),

      el('fieldset', { class: 'proposal-picker' },
        el('legend', {}, 'Ehdota uusia aikoja'),
        proposals.length
          ? el('ul', {}, proposals.map((p, index) =>
            el('li', {}, el('label', {},
              checkboxes[index],
              el('span', {}, el('strong', {}, proposalText(p)), el('span', { class: 'muted small' }, ` · tekijä: ${p.employee.name}`)),
            ))))
          : el('p', { class: 'muted small' }, 'Kahden viikon sisällä ei löytynyt aikaa, jolloin joku olisi vapaana. Kysy asiakkaalta sopivaa aikaa.'),
      ),

      el('label', { for: 'cn-text' }, 'Viesti asiakkaalle'),
      textarea,

      el('div', { class: 'notice-actions' },
        mailLink,
        el('label', { for: 'cn-channel', class: 'visually-hidden' }, 'Yhteydenottotapa'),
        channel,
        el('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: record }, 'Kirjaa ilmoitetuksi'),
      ),
    );
  }

  return { open };
}

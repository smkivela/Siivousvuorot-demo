import { requireRole, logout } from './auth.js';
import { loadData, saveData } from './storage.js';
import {
  addMinutes,
  findConflicts,
  generateWeekShifts,
  toDateString,
} from './schedule.js';
import {
  el,
  fillTopbar,
  formatDateShort,
  formatTime,
  formatWeekdays,
  showToast,
  WEEKDAY_SHORT,
} from './dom.js';
import { ABSENCE_REASONS, describeDecline, keyStatus, resolveShift, resolvedShifts, suggestForContract } from './substitutes.js';
import { createShiftDialog } from './shift-dialog.js';
import { createWeekView } from './week-view.js';
import { createContractEditor } from './contract-edit.js';
import { moveKey, shiftDoer, openThreadsFor } from './keys.js';
import { messageThread } from './message-thread.js';

// Kuinka pitkälle eteenpäin avoimia vuoroja seurataan.

const LOOKAHEAD_DAYS = 14;

const user = requireRole('esihenkilo');

if (user) {
  fillTopbar(user, logout);

  let data = loadData();

  // Haku tunnisteella: kohteet ja työntekijät nimiksi.

  const siteName = (id) => data.sites.find((s) => s.id === id)?.name ?? 'Tuntematon kohde';
  const employeeName = (id) => data.users.find((u) => u.id === id)?.name ?? null;
  const cleaners = () => data.users.filter((u) => u.role === 'siivooja' && u.active);

  // Tallentaa muutokset ja päivittää kaikki näkymät.

  function save(newData) {
    data = newData;
    saveData(data);
    renderAll();
  }

  const shiftDialog = createShiftDialog({ getData: () => structuredClone(data), save, user });
  const contractEditor = createContractEditor({ getData: () => structuredClone(data), save, user });

  // ---------- VÄLILEHDET ----------

  // Näkymä valitaan osoitteen #-osasta, jolloin selaimen takaisin-nappi ja kirjanmerkit toimivat.

  const views = [...document.querySelectorAll('.view')];
  const tabs = [...document.querySelectorAll('.tab')];

  function showView() {
    const id = location.hash.slice(1) || 'viikko';
    const target = views.some((v) => v.id === id) ? id : 'viikko';
    views.forEach((v) => { v.hidden = v.id !== target; });

    // Välilehti talletetaan sivulle, jotta CSS voi piilottaa ilmoituspalkin, jonka lista jo näkyy.

    document.body.dataset.view = target;
    tabs.forEach((t) => {
      if (t.getAttribute('href') === `#${target}`) t.setAttribute('aria-current', 'page');
      else t.removeAttribute('aria-current');
    });
  }

  window.addEventListener('hashchange', showView);
  showView();

  // ---------- VIIKKONÄKYMÄ ----------

  // Vuoron tila tekstinä kortin alariville.

  function shiftLabel(shift) {
    switch (shift.status) {
      case 'substituted': return `Sijainen: ${employeeName(shift.employeeId)}`;
      case 'pending': return `Odottaa vahvistusta: ${shift.pendingEmployeeIds.map(employeeName).join(', ')}`;
      case 'postponed': return shift.notice ? 'Siirretään – asiakkaalle ilmoitettu' : 'Siirretään – ilmoita asiakkaalle';
      case 'uncovered': {
        return shift.absentEmployeeId
          ? `Ei tekijää (${employeeName(shift.absentEmployeeId)} ${ABSENCE_REASONS[shift.absence?.reason] ?? 'poissa'})`
          : 'Ei tekijää';
      }
      default: return employeeName(shift.employeeId);
    }
  }

  const STATUS_CLASS = {
    ok: 'shift--ok',
    pending: 'shift--pending',
    substituted: 'shift--sub',
    uncovered: 'shift--danger',
    postponed: 'shift--postponed',
  };

  function shiftCard(shift) {
    const body = [
      el('span', { class: 'shift-time' }, `${formatTime(shift.start)}–${formatTime(shift.end)}`),
      el('span', { class: 'shift-site' }, siteName(shift.siteId)),
      el('span', { class: 'shift-employee' }, shiftLabel(shift)),
    ];

    // Jokainen vuoro avautuu: kunnossa olevasta näkee tiedot, muista myös sijaisehdotukset.

    return el('li', {},
      el('button', {
        type: 'button',
        class: `shift shift-button ${STATUS_CLASS[shift.status]}`,
        'aria-haspopup': 'dialog',
        onclick: () => shiftDialog.open(shift),
      }, body),
    );
  }

  // Viikkokalenteri: kaikkien vuorot tiloineen (poissaolot, sijaiset ja siirrot huomioitu).

  const weekView = createWeekView({
    getShifts: (weekStart) => generateWeekShifts(data.contracts, weekStart).map((s) => resolveShift(s, data)),
    card: shiftCard,
    summary: (shifts) => {
      const open = shifts.filter((s) => s.status === 'uncovered').length;
      const postponed = shifts.filter((s) => s.status === 'postponed').length;
      const pending = shifts.filter((s) => s.status === 'pending').length;
      const covered = shifts.length - open - postponed - pending;
      return `${shifts.length} vuoroa · ${covered} katettu · ${open} ilman tekijää` +
        (pending ? ` · ${pending} odottaa vahvistusta` : '') +
        (postponed ? ` · ${postponed} siirretään` : '');
    },
  });

  // ---------- SOPIMUKSET ----------

  function renderContracts() {
    const body = document.getElementById('contracts-body');
    body.replaceChildren();

    const sorted = [...data.contracts].sort((a, b) => siteName(a.siteId).localeCompare(siteName(b.siteId), 'fi'));

    for (const c of sorted) {
      const name = employeeName(c.employeeId);
      body.append(
        el('tr', {},
          el('td', {}, siteName(c.siteId)),
          el('td', {}, formatWeekdays(c.weekdays)),
          el('td', {}, `${formatTime(c.start)}–${formatTime(addMinutes(c.start, c.durationMin))}`),
          el('td', {}, name ?? el('span', { class: 'text-danger' }, 'Ei nimetty')),
          el('td', { class: 'cell-actions' },
            el('button', {
              type: 'button',
              class: 'icon-button',
              title: 'Muokkaa',
              'aria-label': `Muokkaa sopimusta: ${siteName(c.siteId)}, ${formatWeekdays(c.weekdays)}`,
              'aria-haspopup': 'dialog',
              onclick: () => contractEditor.open(c.id),
            }, el('span', { 'aria-hidden': 'true' }, '✎')),
            el('button', {
              type: 'button',
              class: 'btn btn-link btn-danger',
              'aria-label': `Poista sopimus: ${siteName(c.siteId)}, ${formatWeekdays(c.weekdays)}`,
              onclick: () => removeContract(c),
            }, 'Poista'),
          ),
        ),
      );
    }

    if (sorted.length === 0) {
      body.append(el('tr', {}, el('td', { colspan: 5, class: 'muted' }, 'Ei sopimuksia.')));
    }
  }

  function removeContract(contract) {
    const label = `${siteName(contract.siteId)} (${formatWeekdays(contract.weekdays)})`;
    if (!confirm(`Poistetaanko sopimus ${label}? Sen kaikki vuorot poistuvat viikkonäkymästä.`)) return;
    data.contracts = data.contracts.filter((c) => c.id !== contract.id);
    saveData(data);
    renderAll();
  }

  // Kohdevalikon arvo, joka avaa uuden kohteen kentät.

  const NEW_SITE = 'uusi';

  const contractForm = document.getElementById('contract-form');
  const employeeSelect = document.getElementById('cf-employee');

  // Lomakkeen valintalistat täytetään datasta.

  function fillForm() {
    const siteSelect = document.getElementById('cf-site');
    siteSelect.replaceChildren(
      el('option', { value: '' }, 'Valitse kohde'),
      ...data.sites.map((s) => el('option', { value: s.id }, s.name)),
      el('option', { value: NEW_SITE }, '+ Uusi kohde…'),
    );

    employeeSelect.replaceChildren(
      el('option', { value: '' }, 'Ei vielä nimetty'),
      ...cleaners().map((u) => el('option', { value: u.id }, u.name)),
    );

    document.getElementById('cf-weekdays').replaceChildren(
      ...WEEKDAY_SHORT.map((label, i) =>
        el('label', { class: 'weekday-option' },
          el('input', { type: 'checkbox', name: 'weekdays', value: i + 1 }),
          el('span', {}, label),
        ),
      ),
    );
  }

  function showMessage(text, type) {
    const msg = document.getElementById('cf-message');
    msg.textContent = text;
    msg.className = `form-message form-message--${type}`;
    msg.hidden = false;
  }

  // Lomakkeen tiedoista muodostettu sopimus. Uudelle kohteelle käytetään väliaikaista tunnistetta.

  function draftContract() {
    const fd = new FormData(contractForm);
    return {
      id: `c${Date.now()}`,
      siteId: fd.get('siteId'),
      weekdays: fd.getAll('weekdays').map(Number),
      start: fd.get('start'),
      durationMin: Number(fd.get('durationMin')),
      employeeId: fd.get('employeeId') || null,
    };
  }

  // Ehdotus parhaasta tekijästä. Päivittyy aina, kun kohde, päivät tai aika muuttuvat.

  function renderSuggestions() {
    const box = document.getElementById('cf-suggestions');
    const draft = draftContract();
    if (!draft.siteId || draft.weekdays.length === 0 || !draft.start) {
      box.replaceChildren(el('p', { class: 'muted small' }, 'Valitse kohde, päivät ja aika, niin saat ehdotuksen siivoojasta.'));
      return;
    }

    const { available, unavailable } = suggestForContract(data, draft);
    box.replaceChildren(
      el('p', { class: 'form-label' }, 'Ehdotetut siivoojat'),
      el('ol', { class: 'candidate-list' }, available.slice(0, 3).map((c, index) => {
        const chosen = draft.employeeId === c.employee.id;
        return el('li', { class: `candidate${index === 0 ? ' candidate--best' : ''}${chosen ? ' candidate--chosen' : ''}` },
          el('div', { class: 'candidate-head' },
            el('span', { class: 'candidate-name' }, c.employee.name),
            index === 0 ? el('span', { class: 'pill pill--best' }, 'Paras ehdotus') : null,
          ),
          el('ul', { class: 'reason-list', 'aria-label': 'Perustelut' },
            c.reasons.map((r) => el('li', { class: `reason reason--${r.tone}` }, r.text))),
          chosen
            ? el('span', { class: 'pill pill--sub' }, 'Valittu')
            : el('button', {
              type: 'button',
              class: 'btn btn-ghost btn-small',
              onclick: () => {
                employeeSelect.value = c.employee.id;
                renderSuggestions();
              },
            }, 'Valitse'),
        );
      })),
      unavailable.length
        ? el('details', { class: 'unavailable' },
          el('summary', {}, `Ei käytettävissä (${unavailable.length})`),
          el('ul', {}, unavailable.map((u) => el('li', {}, el('strong', {}, u.employee.name), ` – ${u.reason}`))))
        : null,
    );
  }

  contractForm.addEventListener('change', (event) => {
    if (event.target.id === 'cf-site') {
      const isNew = event.target.value === NEW_SITE;
      document.getElementById('cf-new-site').hidden = !isNew;
      if (isNew) document.getElementById('cf-site-name').focus();
    }
    renderSuggestions();
  });

  contractForm.addEventListener('input', renderSuggestions);

  contractForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.target;
    const fd = new FormData(form);

    const contract = {
      id: `c${Date.now()}`,
      siteId: fd.get('siteId'),
      weekdays: fd.getAll('weekdays').map(Number),
      start: fd.get('start'),
      durationMin: Number(fd.get('durationMin')),
      employeeId: fd.get('employeeId') || null,

      // Uusi sopimus alkaa tästä päivästä, eikä se ilmesty takautuvasti menneille viikoille.

      startDate: toDateString(new Date()),
    };

    if (!contract.siteId) return showMessage('Valitse kohde.', 'error');

    // Uusi kohde luodaan samalla, kun sopimus lisätään.

    let newSite = null;
    if (contract.siteId === NEW_SITE) {
      const name = fd.get('siteName').trim();
      if (!name) return showMessage('Anna uudelle kohteelle nimi.', 'error');
      newSite = {
        id: `s${Date.now()}`,
        name,
        address: fd.get('siteAddress').trim(),
        instructions: fd.get('siteInstructions').trim(),
        accessInfo: null,
        tasks: [],
        comments: [],
      };
      contract.siteId = newSite.id;
    }
    if (contract.weekdays.length === 0) return showMessage('Valitse vähintään yksi viikonpäivä.', 'error');
    if (!contract.start) return showMessage('Anna aloitusaika.', 'error');

    const conflicts = findConflicts(data.contracts, contract);
    if (conflicts.length > 0) {
      const who = employeeName(contract.employeeId);
      const details = conflicts
        .map(({ contract: c, weekdays }) =>
          `${siteName(c.siteId)} ${formatWeekdays(weekdays)} klo ${formatTime(c.start)}–${formatTime(addMinutes(c.start, c.durationMin))}`)
        .join('; ');
      return showMessage(`${who} on jo varattu samaan aikaan: ${details}. Valitse toinen aika tai siivooja.`, 'error');
    }

    if (newSite) data.sites.push(newSite);
    data.contracts.push(contract);
    saveData(data);
    fillForm();
    renderAll();

    const perWeek = contract.weekdays.length;
    showMessage(
      `Sopimus lisätty: ${siteName(contract.siteId)}, ${perWeek} ${perWeek === 1 ? 'vuoro' : 'vuoroa'} viikossa.` +
        (contract.employeeId ? '' : ' Vakiosiivooja puuttuu, joten vuorot näkyvät punaisina.'),
      'success',
    );
    form.reset();
    document.getElementById('cf-new-site').hidden = true;
    renderSuggestions();
  });

  // Jos tiedot muuttuvat toisessa välilehdessä (esim. siivooja ilmoittaa poissaolon), päivitetään näkymä.

  window.addEventListener('storage', () => {
    data = loadData();
    renderAll();
  });

  // ---------- POISSAOLOT JA AVOIMET VUOROT ----------

  function upcomingShifts() {
    return resolvedShifts(data, new Date(), LOOKAHEAD_DAYS);
  }

  // Välilehden laskuri: numero ja ruudunlukijalle selite, mitä numero tarkoittaa.

  function setCount(id, count, label) {
    const badge = document.getElementById(id);
    badge.hidden = count === 0;
    badge.replaceChildren(String(count), el('span', { class: 'visually-hidden' }, ` ${label}`));
    badge.title = `${count} ${label}`;
  }

  // Ilmoituspalkit ja välilehden laskurit. Ilman tekijää olevat (punainen, vaatii toimia)
  // ja vahvistusta odottavat (oranssi, odotetaan työntekijän vastausta) erotellaan.

  function renderOpenAlert() {
    const upcoming = upcomingShifts();
    const open = upcoming.filter((s) => s.status === 'uncovered');
    const pending = upcoming.filter((s) => s.status === 'pending');

    setCount('open-count', open.length, 'ilman tekijää');
    setCount('pending-count', pending.length, 'odottaa vahvistusta');

    document.getElementById('open-alert').hidden = open.length === 0;
    document.getElementById('open-alert-text').textContent =
      `${open.length} ${open.length === 1 ? 'vuoro' : 'vuoroa'} ilman tekijää seuraavan kahden viikon aikana.`;

    // Odottavat pyynnöt nimetään, jotta tilanteen näkee yhdellä vilkaisulla.

    const MAX_LISTED = 3;
    const listed = pending.slice(0, MAX_LISTED).map((s) =>
      `${siteName(s.siteId)} ${formatDateShort(s.date)} (${s.pendingEmployeeIds.length === 1 ? employeeName(s.pendingEmployeeIds[0]) : `${s.pendingEmployeeIds.length} pyydetty`})`);
    const more = pending.length > MAX_LISTED ? ` ja ${pending.length - MAX_LISTED} muuta` : '';
    document.getElementById('pending-alert').hidden = pending.length === 0;
    document.getElementById('pending-alert-text').textContent =
      `${pending.length} ${pending.length === 1 ? 'sijaisuuspyyntö odottaa' : 'sijaisuuspyyntöä odottaa'} vahvistusta: ${listed.join(', ')}${more}.`;
  }

  // Vaatiiko vuoro esihenkilöltä toimia nyt: sijaisen etsiminen tai asiakkaan tavoittaminen.

  const needsAction = (shift) => shift.status === 'uncovered' || (shift.status === 'postponed' && !shift.notice);

  // Milloin pyyntö lähti.

  function requestInfo(shift) {
    const sent = data.shiftOverrides?.[shift.id]?.requestedAt;
    return sent ? `Lähetetty ${formatStamp(sent)}` : '';
  }

  // Kieltäytymisten viestit. Ilman viestiä kieltäytyminen ei näy: syytä ei tarvitse kertoa.

  function declineNotes(shift) {
    const withNote = (shift.declines ?? []).filter((d) => describeDecline(d));
    if (!withNote.length) return null;
    return el('ul', { class: 'decline-notes', 'aria-label': 'Viestit pyynnön saaneilta' }, withNote.map((d) =>
      el('li', {}, el('strong', {}, `${employeeName(d.employeeId)} ei pääse: `), describeDecline(d))));
  }

  function actionLabel(shift) {
    if (shift.status === 'uncovered') return 'Etsi sijainen';
    if (shift.status === 'postponed' && !shift.notice) return 'Ilmoita asiakkaalle';
    return 'Avaa';
  }

  // Vuorolista: Poissaolot-välilehdellä hoidettavat (ilman tekijää, siirretyt),
  // Pyynnöt-välilehdellä vahvistusta odottavat.

  function renderOpenShifts() {
    renderShiftList('open-shifts', ['uncovered', 'postponed'], '✓ Kaikilla vuoroilla on tekijä tai pyyntö lähetetty.');
    renderShiftList('pending-shifts', ['pending'], 'Ei vastausta odottavia pyyntöjä.');
  }

  function renderShiftList(listId, statuses, emptyText) {
    const list = document.getElementById(listId);
    const shifts = upcomingShifts().filter((s) => statuses.includes(s.status));

    if (shifts.length === 0) {
      list.replaceChildren(el('li', { class: 'empty-state' }, emptyText));
      return;
    }

    list.replaceChildren(...shifts.map((shift) => {
      const key = keyStatus(shift, data);
      return el('li', { class: `open-item open-item--${shift.status}` },
        el('div', { class: 'open-when' },
          el('strong', {}, formatDateShort(shift.date)),
          el('span', {}, `${formatTime(shift.start)}–${formatTime(shift.end)}`),
        ),
        el('div', { class: 'open-what' },
          el('strong', {}, siteName(shift.siteId)),
          el('span', { class: 'muted small' }, shiftLabel(shift)),
          key?.holderAbsent ? el('span', { class: 'key-flag' }, `Avain ${key.key.code} poissaolevalla`) : null,
          shift.status === 'pending' ? el('span', { class: 'muted small' }, requestInfo(shift)) : null,
          declineNotes(shift),
        ),
        el('button', {
          type: 'button',
          class: `btn ${needsAction(shift) ? 'btn-primary' : 'btn-ghost'} btn-small`,
          'aria-haspopup': 'dialog',
          onclick: () => shiftDialog.open(shift),
        }, actionLabel(shift)),
      );
    }));
  }

  function renderAbsences() {
    const list = document.getElementById('absence-list');
    const today = toDateString(new Date());
    const current = data.absences
      .filter((a) => a.endDate >= today)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    if (current.length === 0) {
      list.replaceChildren(el('li', { class: 'empty-state' }, 'Ei poissaoloja.'));
      return;
    }

    list.replaceChildren(...current.map((a) => {
      const range = a.startDate === a.endDate
        ? formatDateShort(a.startDate)
        : `${formatDateShort(a.startDate)} – ${formatDateShort(a.endDate)}`;
      const reasonText = { sairas: 'Sairas', loma: 'Loma', muu: 'Muu syy' }[a.reason] ?? 'Poissa';
      return el('li', { class: 'absence-item' },
        el('div', {},
          el('strong', {}, employeeName(a.employeeId)),
          el('span', { class: `pill pill--${a.reason}` }, reasonText),
          el('div', { class: 'muted small' },
            range,
            a.reportedBy === a.employeeId ? ' · ilmoitti itse' : ''),
        ),
        el('button', {
          type: 'button',
          class: 'btn btn-link btn-danger',
          'aria-label': `Peru poissaolo: ${employeeName(a.employeeId)} ${range}`,
          onclick: () => {
            if (!confirm(`Perutaanko ${employeeName(a.employeeId)}: poissaolo ${range}?`)) return;
            save({ ...data, absences: data.absences.filter((x) => x.id !== a.id) });
            showToast('Poissaolo peruttu');
          },
        }, 'Peru'),
      );
    }));
  }

  function fillAbsenceForm() {
    document.getElementById('af-employee').replaceChildren(
      el('option', { value: '' }, 'Valitse työntekijä'),
      ...cleaners().map((u) => el('option', { value: u.id }, u.name)),
    );
    const today = toDateString(new Date());
    document.getElementById('af-start').value = today;
    document.getElementById('af-end').value = today;
  }

  function showAbsenceMessage(text, type) {
    const msg = document.getElementById('af-message');
    msg.textContent = text;
    msg.className = `form-message form-message--${type}`;
    msg.hidden = false;
  }

  document.getElementById('absence-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const fd = new FormData(event.target);
    const absence = {
      id: `a${Date.now()}`,
      employeeId: fd.get('employeeId'),
      reason: fd.get('reason'),
      startDate: fd.get('startDate'),
      endDate: fd.get('endDate'),
      reportedBy: user.id,
      reportedAt: new Date().toISOString(),
    };

    if (!absence.employeeId) return showAbsenceMessage('Valitse työntekijä.', 'error');
    if (!absence.startDate || !absence.endDate) return showAbsenceMessage('Anna alku- ja loppupäivä.', 'error');
    if (absence.endDate < absence.startDate) return showAbsenceMessage('Loppupäivä ei voi olla ennen alkupäivää.', 'error');

    const overlapping = data.absences.find((a) =>
      a.employeeId === absence.employeeId && a.startDate <= absence.endDate && absence.startDate <= a.endDate);
    if (overlapping) {
      return showAbsenceMessage(`${employeeName(absence.employeeId)} on jo merkitty poissaolevaksi osittain samalle ajalle.`, 'error');
    }

    save({ ...data, absences: [...data.absences, absence] });

    // Kerrotaan heti, mitä poissaolo tarkoittaa käytännössä.

    const days = Math.round((Date.parse(absence.endDate) - Date.parse(absence.startDate)) / 86400000) + 1;
    const affected = resolvedShifts(data, new Date(`${absence.startDate}T00:00`), days)
      .filter((s) => s.absentEmployeeId === absence.employeeId && s.status === 'uncovered').length;
    showAbsenceMessage(
      `${employeeName(absence.employeeId)} merkitty poissaolevaksi. ` +
        (affected ? `${affected} ${affected === 1 ? 'vuoro jäi' : 'vuoroa jäi'} ilman tekijää – ne näkyvät listassa.` : 'Hänellä ei ole vuoroja tällä välillä.'),
      'success',
    );
  });

  // Viestit esihenkilölle, esim. sairastunut palauttaa avaimen toimistolle.

  function renderInbox() {
    const threads = openThreadsFor(data.messages, user.id);
    document.getElementById('sup-inbox-card').hidden = threads.length === 0;
    document.getElementById('sup-inbox').replaceChildren(...threads.map((root) =>
      el('li', { class: 'message' }, messageThread({ data: structuredClone(data), root, user, save }))));
  }

  // ---------- AVAIMET ----------

  const holderName = (holder) =>
    holder === 'toimisto' ? 'Toimisto' : holder === 'kadonnut' ? 'Kadonnut' : employeeName(holder) ?? '–';

  function formatStamp(iso) {
    const d = new Date(iso);
    return `${d.getDate()}.${d.getMonth() + 1}. klo ${d.getHours()}.${String(d.getMinutes()).padStart(2, '0')}`;
  }

  // Avaimen tila suhteessa kohteen seuraavaan vuoroon.

  function keyState(key, next) {
    if (key.holder === 'kadonnut') return { tone: 'danger', text: 'Kadonnut – ilmoita tilaajalle' };
    if (!next) return { tone: 'muted', text: 'Ei vuoroja 2 viikkoon' };
    const doer = shiftDoer(next);
    if (key.holder === 'toimisto') return { tone: 'info', text: 'Noudetaan toimistolta' };
    if (doer === key.holder) return { tone: 'ok', text: 'Kunnossa' };
    const sent = data.messages.some((m) => m.keyId === key.id && m.fromId === key.holder && !m.confirmedAt);
    return {
      tone: 'warning',
      text: doer
        ? `Luovutus kesken → ${employeeName(doer)}${sent ? ' (viesti lähetetty)' : ''}`
        : `Haltija ei tee seuraavaa vuoroa${sent ? ' (viesti lähetetty)' : ''}`,
    };
  }

  function renderKeys() {
    const upcoming = upcomingShifts().filter((s) => s.status !== 'postponed');
    let problems = 0;

    document.getElementById('keys-body').replaceChildren(...data.keys.map((key) => {
      const next = upcoming.find((s) => s.siteId === key.siteId);
      const state = keyState(key, next);
      if (state.tone === 'warning' || state.tone === 'danger') problems += 1;

      const options = [
        ['toimisto', 'Toimisto'],
        ...cleaners().map((u) => [u.id, u.name]),
        ['kadonnut', 'Merkitse kadonneeksi'],
      ];
      const select = el('select', {
        'aria-label': `Siirrä avain ${key.code}`,
        class: 'key-select',
        onchange: (event) => {
          const target = event.target.value;
          if (target === key.holder) return;
          const question = target === 'kadonnut'
            ? `Merkitäänkö avain ${key.code} kadonneeksi? Muista ilmoittaa tilaajalle (${siteName(key.siteId)}).`
            : `Siirretäänkö avain ${key.code}: ${holderName(key.holder)} → ${holderName(target)}?`;
          if (!confirm(question)) {
            event.target.value = key.holder;
            return;
          }
          save({ ...data, keys: moveKey(data.keys, key.id, target, user.id) });
          showToast(`Avain ${key.code}: ${holderName(target)}`);
        },
      }, options.map(([value, label]) => el('option', { value, selected: value === key.holder }, label)));

      const history = [...(key.history ?? [])].reverse();
      return el('tr', {},
        el('td', { 'data-label': 'Koodi' }, el('code', {}, key.code)),
        el('td', { 'data-label': 'Kohde' }, siteName(key.siteId)),
        el('td', { 'data-label': 'Haltija' }, el('div', {},
          el('strong', {}, holderName(key.holder)),
          history.length
            ? el('details', { class: 'key-history' },
              el('summary', {}, `Historia (${history.length})`),
              el('ul', {}, history.map((h) =>
                el('li', {}, `${formatStamp(h.at)}: ${holderName(h.from)} → ${holderName(h.to)}${h.by ? ` (${employeeName(h.by)})` : ''}`))))
            : null,
        )),
        el('td', { 'data-label': 'Seuraava vuoro' }, next
          ? el('div', {}, formatDateShort(next.date), el('br', {}), el('span', { class: 'muted small' }, shiftDoer(next) ? employeeName(shiftDoer(next)) : 'ei tekijää'))
          : '–'),
        el('td', { 'data-label': 'Tila' }, el('span', { class: `pill pill--state-${state.tone}` }, state.text)),
        el('td', { 'data-label': 'Siirrä' }, select),
      );
    }));

    const count = document.getElementById('key-count');
    count.hidden = problems === 0;
    count.textContent = problems;

    const log = [...data.accessLog].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20);
    document.getElementById('access-log').replaceChildren(...(log.length
      ? log.map((entry) => el('li', {},
        el('span', { class: 'log-time' }, formatStamp(entry.at)),
        el('span', {}, el('strong', {}, employeeName(entry.userId)), ` katsoi kulkutiedot: ${siteName(entry.siteId)}`),
        entry.shiftId ? el('span', { class: 'muted small' }, `vuoro ${formatDateShort(entry.shiftId.split('@')[1])}`) : null,
      ))
      : [el('li', { class: 'muted' }, 'Ei katseluja vielä.')]));
  }

  function renderAll() {
    renderInbox();
    renderKeys();
    weekView.render();
    renderContracts();
    renderOpenAlert();
    renderOpenShifts();
    renderAbsences();
  }

  fillForm();
  renderSuggestions();
  fillAbsenceForm();
  renderAll();
}

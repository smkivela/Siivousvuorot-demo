import { requireRole, logout } from './auth.js';
import { loadData, saveData } from './storage.js';
import { addDays, generateWeekShifts, parseDate, toDateString } from './schedule.js';
import { el, fillTopbar, formatDateShort, formatTime, showToast } from './dom.js';
import { answerRequest, DECLINE_REASONS, findAbsence, keyStatus, resolveShift, resolvedShifts } from './substitutes.js';
import { createWeekView } from './week-view.js';
import { createRangePicker, rangeLength } from './date-picker.js';
import { keysHeldBy, nextShift, weekSummary } from './summary.js';
import { keyHandovers, openThreadsFor } from './keys.js';
import { messageThread } from './message-thread.js';
import { createShiftDetails } from './shift-details.js';

// 90 → '1,5 h'

const formatHours = (min) => `${String(Math.round((min / 60) * 10) / 10).replace('.', ',')} h`;

const user = requireRole('siivooja');

if (user) {
  fillTopbar(user, logout);

  let data = loadData();
  const firstName = user.name.split(' ')[0];
  const siteOf = (id) => data.sites.find((s) => s.id === id);
  const nameOf = (id) => data.users.find((u) => u.id === id)?.name ?? '';

  // Tallentaa ja päivittää näkymät. silent: vain tallennus (esim. lokimerkintä), ei uudelleenpiirtoa.

  function save(newData, { silent = false } = {}) {
    data = newData;
    saveData(data);
    if (!silent) renderAll();
  }

  // Valitun vuoron tiedot kalenterin alla.

  const details = createShiftDetails({
    container: document.getElementById('shift-details'),
    user,
    getData: () => structuredClone(data),
    save,
    onClose: () => weekView.render(),
  });

  const today = new Date();
  document.getElementById('greeting').textContent =

    // toLocaleDateString palauttaa muodon "maanantaina 30.11.", joten pistettä ei lisätä perään.

    `Hei, ${firstName}! Tänään on ${today.toLocaleDateString('fi-FI', { weekday: 'long', day: 'numeric', month: 'numeric' })}`;

  // ---------- VIIKKOKALENTERI ----------

  // Siivooja näkee vain omat vuoronsa: ne, jotka hän tekee (myös sijaisuudet),
  // ja omat vuoronsa, joista hän on poissa. Muiden vuorot eivät hänelle kuulu.

  function myShifts(weekStart) {
    return generateWeekShifts(data.contracts, weekStart)
      .map((s) => resolveShift(s, data))
      .filter((s) => s.employeeId === user.id || s.originalEmployeeId === user.id || isMyRequest(s));
  }

  const isMyRequest = (s) => s.status === 'pending' && s.pendingEmployeeId === user.id;

  // Tila siivoojan näkökulmasta: teenkö vuoron itse, sijaisena vai olenko poissa.

  function describe(shift) {
    const site = siteOf(shift.siteId);
    if (isMyRequest(shift)) {
      return { cls: 'shift--pending', label: 'Sijaisuuspyyntö – vastaa yllä' };
    }
    if (shift.employeeId === user.id) {
      return shift.status === 'substituted'
        ? { cls: 'shift--sub', label: 'Sijaisuus' }
        : { cls: 'shift--ok', label: site?.address ?? '' };
    }
    if (findAbsence(data.absences, user.id, shift.date)) {
      return { cls: 'shift--postponed', label: shift.status === 'substituted' ? 'Poissa – sijainen hoitaa' : 'Poissa – sijainen järjestetään' };
    }
    return { cls: 'shift--postponed', label: shift.status === 'postponed' ? 'Käynti siirretty' : 'Sijainen hoitaa' };
  }

  // Avaimet, jotka pitää luovuttaa: korttiin tulee avainmerkki.

  const handoverShiftIds = () => new Set(keyHandovers(data, user.id).map((h) => h.shift.id));

  function card(shift) {
    const { cls, label } = describe(shift);
    const active = details.selectedId === shift.id;
    const needsHandover = handoverShiftIds().has(shift.id);
    return el('li', {},
      el('button', {
        type: 'button',
        class: `shift shift-button ${cls}${active ? ' shift--active' : ''}`,
        'aria-pressed': active ? 'true' : 'false',
        'aria-controls': 'shift-details',
        onclick: () => { details.show(shift.id); weekView.render(); },
      },
      el('span', { class: 'shift-time' }, `${formatTime(shift.start)}–${formatTime(shift.end)}`),
      el('span', { class: 'shift-site' }, siteOf(shift.siteId)?.name ?? 'Tuntematon kohde'),
      el('span', { class: 'shift-employee' }, label),
      needsHandover ? el('span', { class: 'shift-flag' }, '🔑 Luovuta avain') : null,
      ),
    );
  }

  // 'Tänään' ja 'Huomenna' ovat selkeämpiä kuin päivämäärät.

  function dayLabel(date) {
    const now = new Date();
    if (date === toDateString(now)) return 'Tänään';
    if (date === toDateString(addDays(now, 1))) return 'Huomenna';
    return formatDateShort(date);
  }

  // ---------- VIIKKOKOONTI ----------

  function renderPanel(weekStart) {
    const sum = weekSummary(data, user.id, weekStart);

    // Seuraava vuoro: aina nykyhetkestä eteenpäin, viikosta riippumatta.

    const next = nextShift(data, user.id);
    const nextBox = document.getElementById('panel-next');
    if (next) {
      const site = siteOf(next.siteId);
      const now = new Date();
      const nowMin = now.getHours() * 60 + now.getMinutes();
      const [h, m] = next.start.split(':').map(Number);
      const ongoing = next.date === toDateString(now) && h * 60 + m <= nowMin;

      // replaceChildren ei suodata tyhjiä arvoja, joten ne poistetaan itse.

      nextBox.replaceChildren(...[
        el('h3', {}, ongoing ? 'Käynnissä nyt' : 'Seuraava vuoro'),
        el('p', { class: 'panel-next-when' }, `${dayLabel(next.date)} klo ${formatTime(next.start)}–${formatTime(next.end)}`),
        el('p', { class: 'panel-next-site' }, site?.name ?? ''),
        el('p', { class: 'muted small' }, site?.address ?? ''),
        next.status === 'substituted' ? el('span', { class: 'pill pill--sub' }, 'Sijaisuus') : null,
      ].filter(Boolean));
    } else {
      nextBox.replaceChildren(el('h3', {}, 'Seuraava vuoro'), el('p', { class: 'muted' }, 'Ei vuoroja kahden viikon sisällä.'));
    }

    // Tunnit suhteessa sopimustunteihin.

    document.getElementById('panel-hours').textContent = formatHours(sum.minutes);
    document.getElementById('panel-target').textContent = sum.targetMinutes ? `/ ${formatHours(sum.targetMinutes)}` : '';
    const meter = document.getElementById('panel-meter');
    const ratio = sum.targetMinutes ? Math.min(sum.minutes / sum.targetMinutes, 1) : 0;
    meter.setAttribute('aria-valuemax', sum.targetMinutes);
    meter.setAttribute('aria-valuenow', sum.minutes);
    meter.classList.toggle('meter--over', sum.minutes > sum.targetMinutes && sum.targetMinutes > 0);

    // Leveys asetetaan JavaScriptillä (CSSOM), mikä on sallittu CSP:n alla toisin kuin style-attribuutti.

    document.getElementById('panel-meter-fill').style.width = `${Math.round(ratio * 100)}%`;

    const diff = sum.minutes - sum.targetMinutes;
    document.getElementById('panel-hours-label').textContent = !sum.targetMinutes
      ? ''
      : diff === 0
        ? 'Sopimustunnit täynnä.'
        : diff < 0
          ? `${formatHours(-diff)} sopimustunneista vapaana.`
          : `${formatHours(diff)} yli sopimustuntien.`;

    // Luvut.

    const stats = [
      ['Vuoroja', sum.shiftCount],
      ['Työpäiviä', sum.workDays],
      ['Sijaisuuksia', sum.substitutionCount],
    ];
    if (sum.pendingCount) stats.push(['Pyyntöjä odottaa', sum.pendingCount, 'pending']);
    if (sum.absentDays) stats.push(['Poissaolopäiviä', sum.absentDays, 'muted']);
    document.getElementById('panel-stats').replaceChildren(...stats.map(([label, value, tone]) =>
      el('div', { class: `panel-stat${tone ? ` panel-stat--${tone}` : ''}` },
        el('dt', {}, label),
        el('dd', {}, value),
      )));

    // Kohteet.

    document.getElementById('panel-sites').replaceChildren(...(sum.sites.length
      ? sum.sites.map((x) => el('li', {},
        el('span', {}, siteOf(x.siteId)?.name ?? ''),
        el('span', { class: 'muted' }, `${x.visits} × · ${formatHours(x.minutes)}`),
      ))
      : [el('li', { class: 'muted' }, 'Ei käyntejä tällä viikolla.')]));

    // Avaimet. Jos avain pitää luovuttaa, merkintä vie suoraan vuoron tietoihin.

    const keys = keysHeldBy(data, user.id);
    const handovers = keyHandovers(data, user.id);
    document.getElementById('panel-keys').replaceChildren(...(keys.length
      ? keys.map((k) => {
        const need = handovers.find((h) => h.key.id === k.id);
        return el('li', {},
          el('span', {}, el('code', {}, k.code), ` ${siteOf(k.siteId)?.name ?? ''}`),
          need
            ? el('button', {
              type: 'button',
              class: 'key-flag key-flag--button',
              onclick: () => { details.show(need.shift.id); weekView.render(); },
            }, `Luovuta ennen ${formatDateShort(need.shift.date)} klo ${formatTime(need.shift.start)} ›`)
            : null,
        );
      })
      : [el('li', { class: 'muted' }, 'Ei avaimia.')]));
  }

  const weekView = createWeekView({
    getShifts: myShifts,
    card,
    onRender: renderPanel,
    summary: (shifts) => {
      const working = shifts.filter((s) => s.employeeId === user.id);
      const minutes = working.reduce((sum, s) => sum + s.durationMin, 0);
      const hours = String(Math.round((minutes / 60) * 10) / 10).replace('.', ',');
      const requests = shifts.filter(isMyRequest).length;
      const away = shifts.length - working.length - requests;
      return `${working.length} ${working.length === 1 ? 'vuoro' : 'vuoroa'} · ${hours} h töitä` +
        (requests ? ` · ${requests} ${requests === 1 ? 'pyyntö' : 'pyyntöä'} odottaa` : '') +
        (away ? ` · ${away} poissa` : '');
    },
  });

  // ---------- SIJAISUUSPYYNNÖT ----------

  // Pyyntö, johon ollaan vastaamassa "En pääse" (syyvalinta auki).

  let decliningId = null;

  function renderRequests() {
    const requests = resolvedShifts(data, new Date(), 14).filter(isMyRequest);
    const section = document.getElementById('requests');
    section.hidden = requests.length === 0;

    document.getElementById('request-list').replaceChildren(...requests.map((shift) => {
      const site = siteOf(shift.siteId);
      const key = keyStatus(shift, data);
      let keyText = null;
      if (key?.holder === user.id) keyText = `Avain ${key.key.code} on sinulla`;
      else if (key?.holder === 'toimisto') keyText = `Avain ${key.key.code} noudetaan toimistolta`;
      else if (key) keyText = `Avain ${key.key.code}: esihenkilö sopii luovutuksen`;

      return el('li', { class: 'request-item' },
        el('div', { class: 'request-info' },
          el('strong', {}, `${formatDateShort(shift.date)} klo ${formatTime(shift.start)}–${formatTime(shift.end)}`),
          el('span', {}, `${site?.name ?? 'Tuntematon kohde'}, ${site?.address ?? ''}`),
          keyText ? el('span', { class: 'muted small' }, keyText) : null,
        ),
        decliningId === shift.id
          ? declineForm(shift)
          : el('div', { class: 'request-actions' },
            el('button', { type: 'button', class: 'btn btn-primary btn-small', onclick: () => answer(shift, true) }, 'Otan vuoron'),
            el('button', {
              type: 'button',
              class: 'btn btn-ghost btn-small',
              onclick: () => {
                decliningId = shift.id;
                renderRequests();
                document.querySelector('.decline-form input')?.focus();
              },
            }, 'En pääse'),
          ),
      );
    }));
  }

  // Kieltäytyminen: syy valitaan (pakollinen), lisätieto on vapaaehtoinen.

  function declineForm(shift) {
    const error = el('p', { class: 'form-message form-message--error', role: 'alert', hidden: true });
    return el('form', {
      class: 'form decline-form',
      onsubmit: (event) => {
        event.preventDefault();
        const fd = new FormData(event.target);
        if (!fd.get('reason')) {
          error.textContent = 'Valitse syy.';
          error.hidden = false;
          return;
        }
        answer(shift, false, { reason: fd.get('reason'), note: fd.get('note') ?? '' });
      },
    },
    el('fieldset', {},
      el('legend', {}, 'Miksi et pääse?'),
      el('div', { class: 'choice-group' },
        Object.entries(DECLINE_REASONS).map(([value, label]) =>
          el('label', { class: 'choice' },
            el('input', { type: 'radio', name: 'reason', value }),
            el('span', {}, label.charAt(0).toUpperCase() + label.slice(1)),
          )),
      ),
    ),
    el('label', { for: `note-${shift.id}` }, 'Lisätieto (vapaaehtoinen)'),
    el('textarea', { id: `note-${shift.id}`, name: 'note', rows: 2, maxlength: 300, placeholder: 'Esim. pääsisin klo 18 jälkeen.' }),
    error,
    el('div', { class: 'absence-actions' },
      el('button', { type: 'submit', class: 'btn btn-primary btn-small' }, 'Lähetä vastaus'),
      el('button', { type: 'button', class: 'btn btn-link', onclick: () => { decliningId = null; renderRequests(); } }, 'Peruuta'),
    ));
  }

  function answer(shift, accept, decline) {

    // Luetaan tuore data, jos esihenkilö on ehtinyt muuttaa pyyntöä toisessa välilehdessä.

    data = loadData();
    try {
      data.shiftOverrides[shift.id] = answerRequest(data.shiftOverrides[shift.id], user.id, accept, decline);
    } catch {
      showToast('Pyyntö on jo peruttu tai käsitelty.');
      renderAll();
      return;
    }
    decliningId = null;
    saveData(data);
    renderAll();
    const site = siteOf(shift.siteId)?.name ?? '';
    showToast(accept
      ? `Kiitos! ${site} ${formatDateShort(shift.date)} lisätty vuoroihisi.`
      : 'Vastaus välitetty esihenkilölle.');
  }

  // ---------- VIESTIT ----------

  function renderInbox() {
    const threads = openThreadsFor(data.messages, user.id);
    document.getElementById('inbox').hidden = threads.length === 0;
    document.getElementById('inbox-list').replaceChildren(...threads.map((root) =>
      el('li', { class: 'message' }, messageThread({ data: structuredClone(data), root, user, save }))));
  }

  function renderAll() {
    renderInbox();
    renderRequests();
    weekView.render();
    details.render();
  }

  // ---------- POISSAOLOILMOITUS ----------

  const panel = document.getElementById('report-form');
  const toggle = document.getElementById('absence-toggle');
  const submitBtn = document.getElementById('absence-submit');
  const summaryEl = document.getElementById('absence-summary');
  const messageEl = document.getElementById('rf-message');

  // Vuorot, jotka teen annettuna päivänä (ennen uutta poissaoloa).

  const myWorkOn = (date) => resolvedShifts(data, parseDate(date), 1).filter((s) => s.employeeId === user.id);

  const picker = createRangePicker(document.getElementById('absence-picker'), {
    minDate: toDateString(new Date()),
    dayInfo: (date) => {
      const away = findAbsence(data.absences, user.id, date);
      return {
        shift: !away && myWorkOn(date).length > 0,
        blocked: Boolean(away),
        blockedLabel: 'poissaolo jo ilmoitettu',
      };
    },
    onChange: updateSummary,
  });

  // Valinnan yhteenveto: päivät ja kuinka monta vuoroa jää sijaiselle.

  function updateSummary(range) {
    messageEl.hidden = true;
    submitBtn.disabled = !range;
    if (!range) {
      summaryEl.textContent = 'Ei päiviä valittuna.';
      return;
    }
    const days = rangeLength(range);
    const shifts = resolvedShifts(data, parseDate(range.start), days).filter((s) => s.employeeId === user.id).length;
    const when = range.start === range.end
      ? formatDateShort(range.start)
      : `${formatDateShort(range.start)} – ${formatDateShort(range.end)}`;
    summaryEl.replaceChildren(
      el('strong', {}, when),
      ` · ${days} ${days === 1 ? 'päivä' : 'päivää'} · `,
      shifts
        ? `${shifts} ${shifts === 1 ? 'vuoro siirtyy' : 'vuoroa siirtyy'} sijaiselle`
        : 'ei vuoroja näinä päivinä',
    );
  }

  function openPanel() {
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    picker.render();
    panel.querySelector('input[name="reason"]:checked').focus();
  }

  function closePanel() {
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    picker.reset();
    toggle.focus();
  }

  toggle.addEventListener('click', () => (panel.hidden ? openPanel() : closePanel()));
  document.getElementById('absence-close').addEventListener('click', closePanel);
  document.getElementById('absence-cancel').addEventListener('click', closePanel);
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closePanel();
  });

  function showMessage(text, type) {
    messageEl.textContent = text;
    messageEl.className = `form-message form-message--${type}`;
    messageEl.hidden = false;
  }

  panel.addEventListener('submit', (event) => {
    event.preventDefault();
    const range = picker.range;
    if (!range) return showMessage('Valitse poissaolon päivät kalenterista.', 'error');

    const reason = new FormData(panel).get('reason');
    const days = rangeLength(range);
    const affected = resolvedShifts(data, parseDate(range.start), days).filter((s) => s.employeeId === user.id).length;

    // Tarkistetaan vielä tuoreesta datasta, ettei väli mene päällekkäin aiemman ilmoituksen kanssa.

    data = loadData();
    const overlapping = data.absences.find((a) =>
      a.employeeId === user.id && a.startDate <= range.end && range.start <= a.endDate);
    if (overlapping) return showMessage('Sinulla on jo poissaoloilmoitus osalle näistä päivistä.', 'error');

    data.absences.push({
      id: `a${Date.now()}`,
      employeeId: user.id,
      reason,
      startDate: range.start,
      endDate: range.end,
      reportedBy: user.id,
      reportedAt: new Date().toISOString(),
    });
    saveData(data);
    closePanel();
    renderAll();

    showToast(
      (affected
        ? `Ilmoitus lähetetty. Esihenkilö järjestää sijaisen ${affected} vuorollesi.`
        : 'Ilmoitus lähetetty.') +
      (reason === 'sairas' ? ' Pikaista paranemista!' : ''),
    );
  });

  // Esihenkilön muutokset (esim. sijaisuudet) päivittyvät, jos sivu on auki toisessa välilehdessä.

  window.addEventListener('storage', () => {
    data = loadData();
    renderAll();
  });

  renderAll();
}

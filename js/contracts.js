// Sopimuksen ja kohteen muokkaus. Ei käytä selainta, joten sitä voi testata suoraan Nodella.

import { findConflicts } from './schedule.js';

// Tehtävät kirjoitetaan yksi per rivi. Tyhjät rivit jätetään pois.

export function parseTasks(text) {
  return text.split('\n').map((line) => line.trim()).filter(Boolean);
}

// Tallentaa muokkausikkunan muutokset. Palauttaa { data } tai { error }, jos muutos ei käy.
// edit = {
//   contractId,
//   contract: { weekdays, start, durationMin, employeeId },
//   site: { name, address, instructions, contactName, contactRole, contactPhone, contactEmail, tasksText, doorCode, alarmCode },
//   removeComments: [kommenttien indeksit],
//   newComment: { from, author, text } tai null,
// }

export function applyEdit(data, edit, now = new Date()) {
  const original = data.contracts.find((c) => c.id === edit.contractId);
  if (!original) return { error: 'Sopimusta ei löydy.' };

  const contract = { ...original, ...edit.contract };
  if (contract.weekdays.length === 0) return { error: 'Valitse vähintään yksi viikonpäivä.' };
  if (!contract.start) return { error: 'Anna aloitusaika.' };
  if (!edit.site.name.trim()) return { error: 'Kohteella pitää olla nimi.' };

  const conflicts = findConflicts(data.contracts, contract);
  if (conflicts.length) return { error: 'conflict', conflicts };

  const originalSite = data.sites.find((s) => s.id === contract.siteId);
  const comments = (originalSite.comments ?? []).filter((_, index) => !edit.removeComments.includes(index));
  if (edit.newComment?.text.trim()) {
    comments.unshift({
      from: edit.newComment.from,
      author: edit.newComment.author.trim(),
      date: now.toISOString().slice(0, 10),
      text: edit.newComment.text.trim(),
    });
  }

  const { name, address, instructions, contactName, contactRole, contactPhone = '', contactEmail = '', tasksText, doorCode, alarmCode } = edit.site;
  const site = {
    ...originalSite,
    name: name.trim(),
    address: address.trim(),
    instructions: instructions.trim(),
    contact: contactName.trim()
      ? { name: contactName.trim(), role: contactRole.trim(), phone: contactPhone.trim(), email: contactEmail.trim() }
      : null,
    tasks: parseTasks(tasksText),
    accessInfo: doorCode.trim() ? { doorCode: doorCode.trim(), alarmCode: alarmCode.trim() || null } : null,
    comments,
  };

  return {
    data: {
      ...data,
      contracts: data.contracts.map((c) => (c.id === contract.id ? contract : c)),
      sites: data.sites.map((s) => (s.id === site.id ? site : s)),
    },
  };
}

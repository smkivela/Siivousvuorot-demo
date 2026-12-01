// Kuvitteellinen esimerkkidata. Kaikki nimet, osoitteet ja koodit on keksitty.
// weeklyHours = työntekijän sopimuksen mukaiset viikkotunnit.
// Salasanoja ei tallenneta selväkielisinä, vaan SHA-256-tiivisteinä.
// Kaikkien demotunnusten salasana on demo123.

// Nosta tätä numeroa aina, kun esimerkkidata muuttuu: selaimiin tallennettu vanha data korvataan silloin automaattisesti.

export const DATA_VERSION = 10;

const DEMO_PASSWORD_HASH =
  'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791';

export const sampleData = {
  users: [
    { id: 'u1', username: 'esihenkilo', name: 'Eeva Esihenkilö', role: 'esihenkilo', passwordHash: DEMO_PASSWORD_HASH, active: true },
    { id: 'u2', username: 'soili', name: 'Soili Lahtinen', role: 'siivooja', weeklyHours: 20, passwordHash: DEMO_PASSWORD_HASH, active: true },
    { id: 'u3', username: 'raimo', name: 'Raimo Kettunen', role: 'siivooja', weeklyHours: 15, passwordHash: DEMO_PASSWORD_HASH, active: true },
    { id: 'u4', username: 'heta', name: 'Heta Saarela', role: 'siivooja', weeklyHours: 10, passwordHash: DEMO_PASSWORD_HASH, active: true },
    { id: 'u5', username: 'aamos', name: 'Aamos Rinne', role: 'siivooja', weeklyHours: 20, passwordHash: DEMO_PASSWORD_HASH, active: true },
  ],

  // Siivouskohteet. accessInfo = kulkutiedot, jotka näytetään siivoojalle vain vuoron aikana.

  // contact: tilaajan yhteyshenkilö, jolle ilmoitetaan esim. käynnin siirrosta. Sähköpostit ovat example.com-osoitteita.

  // comments: merkinnät kohteesta. from = 'tilaaja' (siivouksen tilannut taho) tai 'esihenkilo'.

  sites: [
    {
      id: 's1', name: 'Toimisto Kuusi Oy', address: 'Esimerkkikatu 1, Oulu',
      instructions: 'Sisään takaovesta. Siivouskomero 2. kerroksessa portaiden vieressä. Neuvotteluhuoneen pöydälle ei saa koskea.',
      accessInfo: { doorCode: '4821', alarmCode: '0937' },
      contact: { name: 'Minna Koski', role: 'Toimistopäällikkö', phone: '040 000 0101', email: 'minna.koski@example.com' },
      tasks: ['Työpisteiden pinnat', 'Keittiö ja astianpesukoneen tyhjennys', 'WC-tilat', 'Lattioiden imurointi ja moppaus', 'Roskat ja kierrätys'],
      comments: [
        { from: 'tilaaja', author: 'Minna Koski, toimistopäällikkö', date: '2026-11-27', text: 'Neuvotteluhuone 2 on varattu tiistaisin klo 18 asti – siivotkaa se viimeisenä.' },
        { from: 'esihenkilo', author: 'Eeva Esihenkilö', date: '2026-11-24', text: 'Asiakas toivoo, että kahvinkeittimen alusta pyyhitään joka kerta. Muista sammuttaa valot lähtiessä.' },
      ],
    },
    {
      id: 's2', name: 'Hammaslääkäriasema Hymy', address: 'Demotie 5, Oulu',
      instructions: 'Hoitohuoneet siivotaan viimeisenä. Jätteet erilliseen astiaan pihalla.',
      accessInfo: { doorCode: '7710', alarmCode: '5512' },
      contact: { name: 'Sari Nieminen', role: 'Vastaanoton osastonhoitaja', phone: '040 000 0202', email: 'sari.nieminen@example.com' },
      tasks: ['Odotustila ja vastaanottotiski', 'Hoitohuoneiden lattiat (ei hoitotasoja)', 'WC-tilat', 'Henkilökunnan taukotila'],
      comments: [
        { from: 'tilaaja', author: 'Sari Nieminen, osastonhoitaja', date: '2026-11-26', text: 'Hoitohuone 3 on remontissa 7.12. asti, sitä ei siivota.' },
        { from: 'esihenkilo', author: 'Eeva Esihenkilö', date: '2026-11-23', text: 'Käytä hoitohuoneissa vain sinisiä mikrokuituliinoja. Ne ovat siivouskomerossa omassa laatikossaan.' },
      ],
    },
    {
      id: 's3', name: 'Asunto Oy Pihlaja, porraskäytävät', address: 'Kuvitekuja 3, Oulu',
      instructions: 'A- ja B-rappu. Pesuhuone kellarissa.',
      accessInfo: { doorCode: '3366', alarmCode: null },
      contact: { name: 'Kari Laine', role: 'Isännöitsijä', phone: '040 000 0303', email: 'kari.laine@example.com' },
      tasks: ['Porraskäytävien lattiat', 'Kaiteet ja ovenkahvat', 'Ulko-ovien matot', 'Kellarin pesuhuone'],
      comments: [
        { from: 'tilaaja', author: 'Kari Laine, isännöitsijä', date: '2026-11-28', text: 'B-rapun ulko-oven matto on vaihdettu uuteen. Sen saa imuroida, mutta ei pestä.' },
        { from: 'esihenkilo', author: 'Eeva Esihenkilö', date: '2026-11-20', text: 'Kellarin pesuhuoneen lattiakaivo vetää huonosti (huolto tilattu). Älä pese lattiaa märkänä ennen kuin kaivo on korjattu.' },
      ],
    },
    {
      id: 's4', name: 'Kahvila Kaneli', address: 'Testikatu 12, Oulu',
      instructions: 'Siivous sulkemisen jälkeen. Kahvikoneeseen ei kosketa.',
      accessInfo: { doorCode: '9054', alarmCode: '2208' },
      contact: { name: 'Laura Mäki', role: 'Yrittäjä', phone: '040 000 0404', email: 'laura.maki@example.com' },
      tasks: ['Asiakastilan pöydät ja tuolit', 'Lattiat', 'Asiakas-WC', 'Roskat ja biojäte'],
      comments: [
        { from: 'tilaaja', author: 'Laura Mäki, yrittäjä', date: '2026-11-29', text: 'Kahvila on kiinni 23.–26.12., ei siivousta silloin.' },
        { from: 'esihenkilo', author: 'Eeva Esihenkilö', date: '2026-11-25', text: 'Biojäte viedään pihan ruskeaan astiaan, ei sekajätteeseen. Tilaaja on huomauttanut tästä.' },
      ],
    },
  ],

  // Avaimet merkitään koodilla, ei kohteen nimellä. Jos avain katoaa, löytäjä ei tiedä mihin se käy.
  // holder: 'toimisto', 'kadonnut' tai käyttäjän id.

  keys: [
    { id: 'k1', code: 'A-17', siteId: 's1', holder: 'u3', history: [] },
    { id: 'k2', code: 'A-23', siteId: 's2', holder: 'toimisto', history: [] },
    { id: 'k3', code: 'B-04', siteId: 's3', holder: 'u2', history: [] },
    { id: 'k4', code: 'B-11', siteId: 's4', holder: 'toimisto', history: [] },
  ],

  // Toistuvat siivoussopimukset. weekdays: 1 = maanantai ... 7 = sunnuntai.

  contracts: [
    { id: 'c1', siteId: 's1', weekdays: [2, 5], start: '17:00', durationMin: 120, employeeId: 'u3' },
    { id: 'c2', siteId: 's2', weekdays: [1, 3, 5], start: '18:00', durationMin: 90, employeeId: 'u2' },
    { id: 'c3', siteId: 's3', weekdays: [4], start: '09:00', durationMin: 180, employeeId: 'u2' },
    { id: 'c4', siteId: 's4', weekdays: [1, 2, 3, 4, 5], start: '20:00', durationMin: 60, employeeId: 'u4' },

    // Uusi asiakas, jolle ei ole vielä nimetty vakiosiivoojaa: näkyy viikkonäkymässä punaisena.

    { id: 'c5', siteId: 's3', weekdays: [6], start: '10:00', durationMin: 120, employeeId: null },
  ],

  // Kuinka monta kertaa työntekijä on käynyt kohteessa. Tuttu tekijä on paras sijainen.

  siteExperience: [
    { employeeId: 'u3', siteId: 's1', visits: 42 },
    { employeeId: 'u4', siteId: 's1', visits: 6 },
    { employeeId: 'u5', siteId: 's1', visits: 1 },
    { employeeId: 'u2', siteId: 's2', visits: 38 },
    { employeeId: 'u4', siteId: 's2', visits: 2 },
    { employeeId: 'u2', siteId: 's3', visits: 21 },
    { employeeId: 'u5', siteId: 's3', visits: 4 },
    { employeeId: 'u4', siteId: 's4', visits: 55 },
    { employeeId: 'u5', siteId: 's4', visits: 3 },
  ],

  // Poissaolot: { id, employeeId, startDate, endDate, reason: 'sairas' | 'loma' | 'muu', reportedBy, reportedAt }.

  absences: [],

  // Yksittäisiin vuoroihin tehdyt poikkeukset (sijaisuudet ja siirrot), avaimena vuoron tunniste, esim. 'c1@2026-12-01'.
  // Rakenne on kuvattu tiedostossa substitutes.js.

  shiftOverrides: {},

  // Viestit, esim. avaimen luovutuksesta: { id, type, keyId, shiftId, fromId, toId, text, sentAt, confirmedAt }.

  messages: [],

  accessLog: [],
};

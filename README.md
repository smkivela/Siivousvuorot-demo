# Siivousvuorot – toiminnanohjauksen demo

Pieni selaimessa toimiva työkalu siivousyrityksen vuorosuunnitteluun ja päivittäiseen työnjohtoon. Painopiste on **poikkeustilanteessa**: kun siivooja sairastuu, järjestelmä ei vain näytä listaa vapaista työntekijöistä. Se perustelee sijaisehdotukset niin kuin kokenut esihenkilö tekisi, ja huolehtii, että avain ja kulkuoikeudet siirtyvät oikealle ihmiselle.

**Demo:** _(linkki lisätään julkaisun jälkeen)_

| Tunnus | Rooli | Salasana |
|---|---|---|
| `esihenkilo` | Esihenkilö (Eeva Esihenkilö) | `demo123` |
| `raimo`, `soili`, `heta`, `aamos` | Siivoojat | `demo123` |

Kirjautumissivulla tunnusta voi klikata, jolloin tiedot täyttyvät valmiiksi. **Palauta esimerkkidata** palauttaa demon alkutilaan.

---

## Kokeile 5 minuutissa: sairastuminen alusta loppuun

1. **Kirjaudu `raimo`.** Raimo siivoaa Toimisto Kuusen tiistaisin ja perjantaisin klo 17–19. Paina *Ilmoita poissaolo* ja valitse kalenterista päivät seuraavasta tiistaista perjantaihin. Punaiset pisteet näyttävät, mihin vuoroihin poissaolo osuu. Lähetä ilmoitus.
2. Raimolla on Toimisto Kuusen avain A-17. Klikkaa kalenterissa harmaaksi muuttunutta tiistain vuoroa: näet varoituksen **"Luovuta avain A-17 ennen ti … klo 17.00"**. Paina *Sovi luovutuksesta* ja kirjoita viesti.
3. **Kirjaudu `esihenkilo`.** Ylälaidan punainen palkki kertoo, montaa vuoroa ilman tekijää on. Mukana on myös Asunto Oy Pihlajan lauantaisiivous, jolle ei ole vielä nimetty tekijää. Paina *Hoida nyt* ja sitten Raimon tiistain vuoron kohdalla *Etsi sijainen*:
   - **Heta** on paras ehdotus: hän on käynyt kohteessa 6 kertaa, ja päivään mahtuu.
   - Perjantain vuorossa **Soili** ei ole käytettävissä, koska hänellä on päällekkäinen vuoro (syy näytetään).
   - Avainvaroituksessa näkyy Raimon viesti.
4. Lähetä pyyntö Hetalle. Vuoro muuttuu tilaan **"Odottaa vahvistusta"**.
5. **Kirjaudu `heta`** ja hyväksy pyyntö. Vuoro tulee hänen kalenteriinsa sijaisuutena, ja viikkokoonnin tunnit päivittyvät. Kulkutiedot (ovikoodi) avautuvat hänelle vasta tuntia ennen vuoroa.

Jos Heta kieltäytyy, vuoro palaa punaiseksi, eikä Hetaa ehdoteta samaan vuoroon uudelleen. Jos sopivaa tekijää ei löydy, käynnin voi merkitä siirrettäväksi, ja tilaajalle ilmoitetaan.

---

## Ongelma ja rajaus

Valitsin **vuorosuunnittelun ja sairastumisen hoidon**, koska se on siivousalan arjessa toistuva ja kallis ongelma. Halusin kuitenkin mennä pidemmälle kuin "siirrä vuoro toiselle". Oikea esihenkilö miettii sijaista valitessaan:

- **Kenellä on kohteen avain?** Avaimen haltija on käytännössä paras sijainen.
- **Tunteeko sijainen kohteen?** Tutun tekijän ei tarvitse opetella paikkaa.
- **Mahtuuko vuoro päivään?** Päällekkäiset vuorot estetään. Yli 8 tunnin päivä ja alle 30 minuutin siirtymä kohteiden välillä laskevat sijoitusta.
- **Suostuuko työntekijä?** Sijaisuus on ylimääräinen vuoro, joten työntekijä hyväksyy sen itse.
- **Miten avain ja kulkuoikeus siirtyvät?** Sairastunut menettää ovikoodin automaattisesti, ja sijainen saa sen vasta hyväksyttyään vuoron.

**Rajasin pois:**
- **Asiakkaan oman näkymän.** Tehtävä koskee yrityksen sisäistä toimintaa, joten tilaajat ovat järjestelmässä vain tietoina.
- **Rekisteröitymisen.** Työpaikan järjestelmässä tunnukset luo ylläpitäjä. Jos kuka tahansa voisi rekisteröityä esihenkilöksi, hän näkisi kaikkien asiakkaiden kulkutiedot.

## Toiminnot

**Esihenkilö**
- **Viikkonäkymä:** kaikki vuorot värikoodattuina (katettu, odottaa vahvistusta, sijainen, ilman tekijää, siirretään)
- **Sopimukset:** toistuvat siivoussopimukset ("Toimisto Kuusi, ti ja pe klo 17"), joista vuorot syntyvät automaattisesti. Päällekkäinen sopimus samalle siivoojalle estetään.
- **Poissaolot:** hoidettavat vuorot, sijaisehdotukset perusteluineen, sijaisuuspyynnöt ja viestit
- **Avaimet:** kenellä kukin avain on, onko luovutus kesken, avaimen siirto tai kadonneeksi merkitseminen, historia sekä kulkutietojen katseluloki

**Siivooja**
- **Oma viikkokalenteri** ja viikkokoonti: seuraava vuoro, tunnit suhteessa sopimustunteihin, kohteet ja avaimet
- **Vuoron tiedot:** tilaajan ja esihenkilön merkinnät, tehtävät, kulkuohje ja aikarajatut kulkutiedot
- **Sijaisuuspyyntöjen** hyväksyminen tai hylkääminen
- **Poissaoloilmoitus** kalenterista ja avaimen luovutuksesta sopiminen viestillä

## Tekniset valinnat

- **HTML, CSS ja JavaScript ilman kirjastoja tai käännösvaihetta.** Demo on pieni, joten kehys toisi enemmän riippuvuuksia kuin hyötyä. Koodi on jaettu ES-moduuleihin.
- **Logiikka ja käyttöliittymä ovat erillään.** Kaikki päätöksiä tekevä koodi ([schedule.js](js/schedule.js), [substitutes.js](js/substitutes.js), [keys.js](js/keys.js), [summary.js](js/summary.js)) on puhtaita funktioita ilman selainriippuvuuksia, joten sitä voi testata suoraan Nodella.
- **Vuoroja ei tallenneta, vaan ne lasketaan sopimuksista.** Sopimuksen muutos päivittyy kaikkiin tuleviin vuoroihin. Poikkeukset (sijainen, siirto) tallennetaan vuoron pysyvällä tunnisteella `sopimus@päivä`.
- **Tiedot tallennetaan selaimen `localStorage`en.** Eri välilehdet päivittyvät reaaliaikaisesti `storage`-tapahtumalla, joten esihenkilön ja siivoojan näkymiä voi pitää auki rinnakkain. Datalla on versionumero, joten vanhentunut esimerkkidata korvautuu automaattisesti.
- **Saavutettavuus:** semanttinen HTML, näppäimistöllä käytettävät kontrollit, selaimen oma `<dialog>`, `aria-live`-ilmoitukset sekä `prefers-reduced-motion`-asetuksen huomiointi.
- **Ulkoasu** noudattaa Kotovan brändiä: värit, Nunito Sans ja Roboto. Fontit on tallennettu projektiin, koska tietoturvaohjeistus (CSP) sallii vain omat tiedostot.

## Tietoturva

Toteutettu demossa:
- **Salasanat** tallennetaan SHA-256-tiivisteinä, ja kirjautuminen antaa saman virheilmoituksen väärästä tunnuksesta ja väärästä salasanasta.
- **Roolitarkistus:** siivooja ei pääse esihenkilön sivulle.
- **Content-Security-Policy** sallii vain projektin omat skriptit, tyylit ja fontit.
- **Ei `innerHTML`:ää:** käyttäjän kirjoittama teksti (viestit, kommentit) lisätään sivulle aina tekstinä, joten siihen kirjoitettu koodi ei voi suorittua.
- **Vähimmät oikeudet:** ovi- ja hälytyskoodi näkyvät vain vuoron tekijälle ja vain tunnin ennen vuoroa ja vuoron ajan. Jokainen katselu kirjataan lokiin.
- **Avaimissa on koodi (A-17), ei osoitetta.** Jos avain katoaa, löytäjä ei tiedä, mihin oveen se käy.

**Rajoitus:** demo toimii kokonaan selaimessa ilman palvelinta. Siksi tunnistus ja pääsyrajaukset ovat vain käyttöliittymän tasolla, ja kehittäjätyökaluilla kaiken datan näkee. Oikeassa järjestelmässä tunnistus ja oikeustarkistukset tehtäisiin palvelimella, eikä kulkutietoja lähetettäisi selaimeen ennen kuin oikeus on voimassa. Kaikki demon tiedot ovat keksittyjä.

## Testaus

```
npm test
```

**Automaattiset testit:** 55 testiä Noden omalla testityökalulla. Asennuksia ei tarvita (Node 20+). Testit kattavat sovelluksen logiikan:
- **Vuorojen luonti:** viikonpäivät, vuoden- ja kuunvaihde, ISO-viikkonumerot, keskiyön yli menevät ajat
- **Sopimusten päällekkäisyys**
- **Sijaisehdotukset:** järjestys ja perustelut, avaimen haltija, päällekkäisyys, liian pitkä päivä, tiukka siirtymä, kieltäytyminen ja sijaisen sairastuminen
- **Sijaisuuspyynnön hyväksyntä:** vain pyynnön saanut voi vastata ja vain kerran
- **Kulkutietojen aikaikkuna** ja oikeuksien siirtyminen sijaiselle
- **Avainten luovutustarpeet**, kuittaus ja historia
- **Viikkokoonnin tunnit** ja seuraava vuoro
- **Päivävälin valinta**

**Käsin testattu:** koko poikkeusketju (yllä) selaimessa kaikilla rooleilla sekä näkymät työpöydällä ja puhelimen levyisinä (390 px).

## Käynnistys omalla koneella

JavaScript-moduulit vaativat palvelimen, joten tiedostoa ei voi avata tuplaklikkaamalla:

```
python3 -m http.server
```

Avaa sitten http://localhost:8000. Myös VS Coden Live Server -laajennus toimii.

## Rakenne

```
index.html            kirjautuminen
pages/                esihenkilön ja siivoojan näkymät
js/
  schedule.js         vuorojen luonti sopimuksista, päivämäärät
  substitutes.js      poissaolot, vuoron tila, sijaisehdotukset, pyyntöjen hyväksyntä
  keys.js             kulkutietojen aikaikkuna, avainten luovutus ja siirto
  summary.js          siivoojan viikkokoonti
  week-view.js        yhteinen viikkokalenteri
  shift-dialog.js     esihenkilön sijaisikkuna
  shift-details.js    siivoojan vuoron tiedot
  date-picker.js      päivävälin valinta
  data.js             keksitty esimerkkidata
  auth.js, storage.js, dom.js
tests/                automaattiset testit
```

## Mitä jäi kesken ja mitä tekisin seuraavaksi

- **Palvelin ja oikea tunnistus.** Nyt data on yhden selaimen muistissa, eivätkä eri laitteet näe toistensa muutoksia.
- **Ilmoitukset:** sijaisuuspyyntö ja avainviesti menisivät oikeasti tekstiviestinä tai push-ilmoituksena, ja tilaajalle lähtisi automaattinen viesti siirrettävästä käynnistä.
- **Työsuhteen päättyminen:** järjestelmä listaisi palautettavat avaimet ja sulkisi tunnuksen.
- **Esihenkilön poissaololomake** käyttää vielä tavallisia päivämääräkenttiä eikä siivoojan kalenterivalitsinta.
- **Keskiyön yli jatkuvien vuorojen** päällekkäisyyttä ei tarkisteta seuraavan päivän osalta.
- **Saavutettavuus:** ruudunlukijalla testaus ja automaattinen saavutettavuustarkistus puuttuvat.
- **Tilaajan näkymä** (rajattu tietoisesti pois): tilaaja voisi nähdä tulevat käynnit ja jättää merkintöjä.

---

_Kotovan logoa, värejä ja fontteja on käytetty tässä hakemusdemossa vain havainnollistamaan, miltä työkalu voisi näyttää osana Kotovan palvelua. Kaikki henkilöt, kohteet, osoitteet ja koodit ovat keksittyjä._

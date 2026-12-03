# Siivousvuorot

Tein demon siivousyrityksen vuorosuunnitteluun. Pääpaino on siinä, mitä tapahtuu kun siivooja sairastuu. Järjestelmä ehdottaa sijaista ja kertoo miksi, ja huolehtii että avain ja ovikoodi siirtyvät oikealle ihmiselle.

Demo: https://smkivela.github.io/Siivousvuorot-demo/

Lähdekoodi: https://github.com/smkivela/Siivousvuorot-demo

## Tunnukset

Esihenkilö on esihenkilo ja siivoojat raimo, soili, heta ja aamos. Salasana kaikilla demo123. Kirjautumissivulla tunnusta voi myös vain klikata.

## Näin kokeilet

Kirjaudu Raimona ja ilmoita poissaolo ensi viikon tiistaista perjantaihin. Raimolla on Toimisto Kuusen avain, joten tiistain vuorosta näkee, että avain pitää luovuttaa. Lähetä siitä viesti.

Kirjaudu esihenkilönä, paina Hoida nyt ja etsi tiistain vuorolle sijainen. Heta on paras ehdotus, koska hän tuntee kohteen ja vuoro mahtuu hänen päiväänsä. Lähetä hänelle pyyntö, tai lähetä pyyntö kaikille vapaille kerralla, jolloin nopein vastaaja saa vuoron. Ikkuna pysyy auki, ja Pyynnöt-välilehdeltä näkee, keneltä vastausta vielä odotetaan.

Kirjaudu Hetana ja ota vuoro. Vuoro tulee hänen kalenteriinsa ja ovikoodi aukeaa vasta vähän ennen vuoroa. Raimon viestiin voi vastata ja avaimen kuitata saaduksi.

Lauantain vuorolle Asunto Oy Pihlajaan ei ole nimetty vakiosiivoojaa. Avaa se esihenkilönä ja merkitse käynti siirrettäväksi. Näet tilaajan yhteystiedot ja valmiin viestin, jossa on uusia aikoja, joille löytyy vapaa tekijä.

## Miksi näin

Sijaisen valinnassa järjestelmä miettii samoja asioita kuin oikea esihenkilö: kenellä on avain, kuka tuntee kohteen, mahtuuko vuoro päivään ja jääkö siirtymälle aikaa. Sijainen päättää itse, ottaako vuoron, koska se on hänelle ylimääräistä työtä. Jos hän ei pääse, syytä ei tarvitse kertoa, mutta hän voi jättää esihenkilölle viestin, esimerkiksi että pääsisi myöhemmin. Pyynnön voi lähettää kerralla kaikille vapaille, jolloin nopein vastaaja saa vuoron. Jos tekijää ei löydy, käynti merkitään siirrettäväksi, ja järjestelmä ehdottaa asiakkaalle uusia aikoja valmiissa viestissä. Kun esihenkilö lisää uuden kohteen tai sopimuksen, järjestelmä ehdottaa tekijää samalla tavalla ja katsoo lisäksi, kenellä on sopimustunneista vapaata. Sopimuksia ja kohteita voi muokata, ja tilaajan toiveet kirjataan merkintöinä, jotka siivooja näkee vuoron tiedoissa.

Asiakkaan näkymän ja rekisteröitymisen jätin pois. Tehtävä koski yrityksen sisäistä toimintaa, ja työpaikalla tunnukset luo ylläpitäjä.

Tein demon tavallisella HTML:llä, CSS:llä ja JavaScriptillä ilman kirjastoja. Logiikka on erillään käyttöliittymästä, jotta sen voi testata. Ulkoasu on tehty Kotovan ilmeellä.

## Tietoturva

Salasanat on tallennettu tiivisteinä, siivooja ei pääse esihenkilön sivulle ja ovikoodit näkyvät vain vuoron tekijälle vuoron aikana. Jokainen koodin katselu jää lokiin. Avaimissa on koodi eikä osoitetta.

Demo toimii kokonaan selaimessa, joten suojaus on vain käyttöliittymän tasolla. Oikeassa järjestelmässä nämä tarkistukset tehtäisiin palvelimella.

## Testaus ja käynnistys

Testit ajetaan komennolla npm test. Ne kattavat vuorojen luonnin, sijaisehdotukset, pyyntöjen hyväksynnän (myös usealle lähetetyt), siirretyn käynnin uudet ajat, kulkuoikeudet ja avainten luovutuksen. Koko sairastumisketjun testasin myös käsin selaimessa, sekä koneella että puhelimella.

Omalla koneella demo käynnistyy komennolla python3 -m http.server, ja sen jälkeen se aukeaa selaimessa osoitteesta localhost:8000.

## Mitä tekisin seuraavaksi

Palvelin ja oikea kirjautuminen, jotta tiedot näkyisivät kaikille laitteille. Ilmoitukset puhelimeen sijaisuuspyynnöistä ja viesteistä. Asiakkaan valitseman uuden ajan kirjaaminen suoraan kalenteriin siirretyn käynnin tilalle. Työsuhteen päättyessä palautettavien avainten lista.

Kotovan logoa ja ilmettä on käytetty vain havainnollistamaan. Kaikki henkilöt, kohteet ja koodit ovat keksittyjä.

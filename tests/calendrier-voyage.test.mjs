/*
 Tests de js/calendrier-voyage.js. Lancer depuis la racine : node --test tests/calendrier-voyage.test.mjs
 Données factices uniquement.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { construireCalendrier, plier, echapperIcs } from "../js/calendrier-voyage.js";

const voyage = { id: "v1", titre: "Voyage Exemple", date: { start: "2027-04-05", end: "2027-04-09" } };
const billets = [
    { id: "h1", type: "logement", compagnie: "Hôtel Exemple", dateDepart: "2027-04-06", heureDepart: "15:00", retour: { dateDepart: "2027-04-08" },
      destination: { nom: "Rue Exemple 1, Ville", adresse: "Rue Exemple 1, Ville" }, lienApp: "https://exemple.org/resa", notes: "Code 1234; portail" },
    { id: "t1", type: "train", compagnie: "Train Exemple", dateDepart: "2027-04-05", heureDepart: "08:10", heureArrivee: "11:30", lieuDepart: { nom: "Gare A" }, destination: { nom: "Gare B" },
      retour: { dateDepart: "2027-04-09", heureDepart: "17:00" } },
    { id: "r1", type: "restaurant", compagnie: "Resto Exemple", dateDepart: "2027-04-05", heureDepart: "19:30" }
];
const etapes = [
    { id: "e1", titre: "Balade", voyageId: "v1", date: { start: "2027-04-05" }, moment: "apres-midi", lieu: { nom: "Ville A" }, urls: [{ nom: "Site", url: "https://exemple.org" }], description: "Voir la vieille ville" },
    { id: "e2", titre: "Parc", voyageId: "v1", date: { start: "2027-04-07" } },
    { id: "e3", titre: "Idée sans jour", voyageId: "v1" }
];
const { ics, nb, nomFichier } = construireCalendrier(voyage, { billets, etapes, maintenant: Date.UTC(2026, 11, 1), site: "https://exemple.app" });
const deplie = ics.replace(/\r\n /g, "");

test("nombre d'événements et nom du fichier", () => {
    /* voyage + logement (séjour + arrivée) + train (aller + retour) + restaurant + 2 étapes datées */
    assert.equal(nb, 8);
    assert.equal(nomFichier, "envie-voyage-exemple.ics");
});

test("chaque élément porte le nom du voyage et sa catégorie", () => {
    const titres = [...deplie.matchAll(/^SUMMARY:(.*)$/gm)].map(m => m[1]);
    assert.equal(titres.length, 8);
    assert.ok(titres.every(t => t.startsWith("[Voyage Exemple] ")));
    assert.equal([...deplie.matchAll(/^CATEGORIES:EnVie · Voyage Exemple$/gm)].length, 8);
    assert.match(deplie, /X-WR-CALNAME:EnVie · Voyage Exemple/);
});

test("séjour en journées entières sur les nuits, arrivée à l'heure, adresse et notes", () => {
    assert.match(deplie, /UID:envie-billet-h1@mes-envies.pages.dev\r\n[^]*?DTSTART;VALUE=DATE:20270406\r\nDTEND;VALUE=DATE:20270408/);
    assert.match(deplie, /DTSTART;TZID=Europe\/Paris:20270406T150000\r\nDTEND;TZID=Europe\/Paris:20270406T153000/);
    assert.match(deplie, /LOCATION:Rue Exemple 1\\, Ville/);
    assert.match(deplie, /Code 1234\\; portail/);
    assert.match(deplie, /Réservation : https:\/\/exemple.org\/resa/);
    assert.match(deplie, /Ouvrir dans EnVie : https:\/\/exemple.app\/index.html\?ouvrir=v1&billet=h1/);
});

test("étape : créneau du moment, liens ; sans moment : journée entière ; sans jour : listée dans le voyage", () => {
    assert.match(deplie, /DTSTART;TZID=Europe\/Paris:20270405T140000\r\nDTEND;TZID=Europe\/Paris:20270405T180000/);
    assert.match(deplie, /Site : https:\/\/exemple.org/);
    assert.match(deplie, /UID:envie-etape-e2@mes-envies.pages.dev\r\n[^]*?DTSTART;VALUE=DATE:20270407/);
    assert.match(deplie, /Idées pas encore placées :\\n- Idée sans jour/);
});

test("train : heure d'arrivée, retour séparé", () => {
    assert.match(deplie, /DTSTART;TZID=Europe\/Paris:20270405T081000\r\nDTEND;TZID=Europe\/Paris:20270405T113000/);
    assert.match(deplie, /UID:envie-billet-t1-retour@/);
});

test("format : lignes de 75 octets au plus, fins de ligne CRLF", () => {
    const enc = new TextEncoder();
    assert.ok(ics.split("\r\n").every(l => enc.encode(l).length <= 75));
    assert.ok(!/[^\r]\n/.test(ics));
    assert.equal(plier("é".repeat(60)).split("\r\n ").join(""), "é".repeat(60));
    assert.equal(echapperIcs("a,b;c\nd"), "a\\,b\\;c\\nd");
});

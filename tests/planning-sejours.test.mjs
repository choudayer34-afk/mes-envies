/*
 Tests de js/planning-sejours.js. Lancer depuis la racine : node --test tests/planning-sejours.test.mjs
 Données factices uniquement.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { calculerSejours, typologie, lieuCourt } from "../js/planning-sejours.js";

const jours = ["2027-04-05", "2027-04-06", "2027-04-07", "2027-04-08", "2027-04-09"];
const billets = [
    { id: "a", type: "logement", compagnie: "Logement A", dateDepart: "2027-04-05", retour: { dateDepart: "2027-04-06" } },
    { id: "b", type: "logement", compagnie: "Logement B", dateDepart: "2027-04-06", retour: { dateDepart: "2027-04-08" } },
    { id: "c", type: "logement", compagnie: "Logement C", dateDepart: "2027-04-08", retour: { dateDepart: "2027-04-09" } },
    { id: "p", type: "parking", compagnie: "Parking", dateDepart: "2027-04-08", retour: { dateDepart: "2027-04-09" } },
    { id: "t", type: "train", dateDepart: "2027-04-05", retour: { dateDepart: "2027-04-09" } },
    { id: "r", type: "restaurant", dateDepart: "2027-04-07" }
];

test("logements enchaînés : une seule ligne, du milieu du jour d'arrivée au milieu du jour de départ", () => {
    const { bandes, lignes, billetsMasques } = calculerSejours(jours, billets, []);
    const parId = Object.fromEntries(bandes.map(b => [b.id, b]));
    assert.deepEqual([parId.a.colonneDebut, parId.a.colonneFin, parId.a.ligne], [2, 4, 0]);
    assert.deepEqual([parId.b.colonneDebut, parId.b.colonneFin, parId.b.ligne], [4, 8, 0]);
    assert.deepEqual([parId.c.colonneDebut, parId.c.colonneFin, parId.c.ligne], [8, 10, 0]);
    assert.equal(parId.p.ligne, 1);
    assert.equal(lignes, 2);
    assert.ok(billetsMasques.has("a#retour") && !billetsMasques.has("t") && !billetsMasques.has("r"));
});

test("séjour qui déborde du voyage : coupé au bord", () => {
    const { bandes } = calculerSejours(jours, [{ id: "x", type: "logement", dateDepart: "2027-04-01", retour: { dateDepart: "2027-04-12" } }]);
    assert.deepEqual([bandes[0].colonneDebut, bandes[0].colonneFin], [1, 11]);
});

test("étape sur plusieurs jours : bande ; étape d'un jour : non", () => {
    const { bandes } = calculerSejours(jours, [], [
        { id: "e1", titre: "Séjour", date: { start: "2027-04-06", end: "2027-04-07" } },
        { id: "e2", titre: "Visite", date: { start: "2027-04-06" } }
    ]);
    assert.deepEqual(bandes.map(b => b.id), ["e1"]);
});

test("couleurs et lieux courts", () => {
    assert.equal(typologie("logement"), "logement");
    assert.equal(typologie("avion"), "transport");
    assert.equal(typologie("parking"), "voiture");
    assert.equal(typologie("etape"), "idee");
    assert.equal(lieuCourt("PortAventura Park, Avinguda de l'Alcalde, Salou, Tarragone, Espagne"), "PortAventura Park");
});

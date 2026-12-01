/*
 Tests de js/import-complet.js. Lancer depuis la racine : node --test tests/import-complet.test.mjs
 Données factices uniquement.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { normaliserImportComplet, construireBillets } from "../js/import-complet.js";

test("jour et moment : gardés s'ils sont valides, ignorés sinon", () => {
    const { idees } = normaliserImportComplet({ idees: [
        { titre: "A", jour: "2027-04-05", moment: "Après-midi" },
        { titre: "B", jour: "5 avril", moment: "soir" },
        { titre: "C" }
    ] });
    assert.deepEqual(idees.map(i => [i.jour, i.moment]), [["2027-04-05", "apres-midi"], [null, null], [null, null]]);
});

test("ancien format sans réservations : inchangé", () => {
    const r = normaliserImportComplet({ idees: [{ titre: "X" }] });
    assert.equal(r.reservations.length, 0);
    assert.equal(r.idees[0].titre, "X");
});

test("réservations : logement avec fin, notes et lien ; type inconnu → autre", () => {
    const { reservations } = normaliserImportComplet({ reservations: [
        { type: "logement", nom: "Hôtel Exemple", debut: "2027-04-06", heure: "15:00", fin: "2027-04-08", adresse: "Rue Exemple, Ville", lien: "https://exemple.org", notes: "Code 1234" },
        { type: "fusée", nom: "Truc" },
        { type: "logement" }
    ] });
    assert.equal(reservations.length, 2);
    let n = 0;
    const billets = construireBillets(reservations, [], () => `id${n++}`);
    assert.deepEqual(billets[0], {
        id: "id0", type: "logement", compagnie: "Hôtel Exemple", numeroVol: null, dateDepart: "2027-04-06", heureDepart: "15:00",
        heureArrivee: null, dateArrivee: null, lieuDepart: null,
        destination: { nom: "Rue Exemple, Ville", adresse: "Rue Exemple, Ville", latitude: null, longitude: null },
        lienApp: "https://exemple.org", notes: "Code 1234",
        retour: { dateDepart: "2027-04-08", heureDepart: null, heureArrivee: null, dateArrivee: null, numeroVol: null },
        fichiers: []
    });
    assert.equal(billets[1].type, "autre");
});

test("pas de doublon si on importe deux fois", () => {
    const { reservations } = normaliserImportComplet({ reservations: [{ type: "logement", nom: "Hôtel Exemple", debut: "2027-04-06" }] });
    const premiers = construireBillets(reservations, []);
    assert.equal(construireBillets(reservations, premiers).length, 0);
});

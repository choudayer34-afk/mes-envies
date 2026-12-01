/* Abonnement au calendrier : route du service, faux Firestore et clé jetable générée pour le test. */

import test from "node:test";
import assert from "node:assert/strict";
import { gererRequete } from "../index.js";
import { jetonsEgaux, ROUTE_CALENDRIER } from "../abonnement.js";
import { oublierJeton } from "../firebase.js";

const JETON = "A".repeat(43);

async function compteFactice() {
    const paire = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
    const pkcs8 = Buffer.from(await crypto.subtle.exportKey("pkcs8", paire.privateKey)).toString("base64");
    return JSON.stringify({ project_id: "projet-demo", client_email: "service@example.test", private_key: `-----BEGIN PRIVATE KEY-----\n${pkcs8}\n-----END PRIVATE KEY-----\n` });
}

const champ = v => typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v } : v === null ? { nullValue: null }
    : Array.isArray(v) ? { arrayValue: { values: v.map(champ) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, champ(x)])) } };
const doc = (chemin, donnees) => ({ name: `projects/projet-demo/databases/(default)/documents/${chemin}`, fields: champ(donnees).mapValue.fields });

function fauxFetch(voyage, enfants, journal) {
    return async (url, options) => {
        journal.push(String(url));
        if (String(url).includes("oauth2")) return new Response(JSON.stringify({ access_token: "jeton-factice", expires_in: 3600 }));
        if (String(url).endsWith(":batchGet")) return new Response(JSON.stringify([voyage ? { found: doc("foyers/foyerDemo/envies/voyageDemo", voyage) } : { missing: "x" }]));
        if (String(url).endsWith(":runQuery")) {
            const filtre = JSON.parse(options.body).structuredQuery.where.fieldFilter;
            assert.equal(filtre.field.fieldPath, "voyageId");
            return new Response(JSON.stringify(enfants.map(([id, d]) => ({ document: doc(`foyers/foyerDemo/envies/${id}`, d) }))));
        }
        throw new Error("appel inattendu " + url);
    };
}

const VOYAGE = { titre: "Voyage démo", date: { start: "2026-04-05", end: "2026-04-09" }, calendrier: { jeton: JETON, creePar: "uidA" } };
const ENFANTS = [
    ["e1", { voyageId: "voyageDemo", titre: "Visite commune", date: { start: "2026-04-06" } }],
    ["e2", { voyageId: "voyageDemo", titre: "Surprise privée de B", visibilite: "prive", proprietaireId: "uidB", date: { start: "2026-04-07" } }],
    ["e3", { voyageId: "voyageDemo", titre: "Supprimée", supprime: true, date: { start: "2026-04-07" } }]
];

async function appeler(chemin, voyage = VOYAGE) {
    oublierJeton();
    const env = { FIREBASE_SERVICE_ACCOUNT: await compteFactice(), VAPID_PRIVATE: "x", VAPID_PUBLIC: "y", SITE_URL: "https://site.example.test" };
    const journal = [];
    const reponse = await gererRequete(new Request(`https://service.example.test${chemin}`), env, { fetchFn: fauxFetch(voyage, ENFANTS, journal) });
    return { reponse, texte: await reponse.text(), journal };
}

test("route : format strict du chemin", () => {
    assert.ok(ROUTE_CALENDRIER.test(`/calendrier/foyerDemo/voyageDemo/${JETON}.ics`));
    assert.ok(!ROUTE_CALENDRIER.test(`/calendrier/foyerDemo/voyageDemo/court.ics`));
    assert.ok(!ROUTE_CALENDRIER.test(`/calendrier/foyer/../voyageDemo/${JETON}.ics`));
    assert.ok(!ROUTE_CALENDRIER.test(`/calendrier/foyerDemo/voyageDemo/${JETON}.ics/x`));
});

test("jetonsEgaux : égalité stricte, vide refusé", () => {
    assert.ok(jetonsEgaux(JETON, JETON));
    assert.ok(!jetonsEgaux(JETON, JETON.slice(1) + "B"));
    assert.ok(!jetonsEgaux(JETON, JETON + "A"));
    assert.ok(!jetonsEgaux("", ""));
    assert.ok(!jetonsEgaux(undefined, JETON));
});

test("bon jeton : calendrier privé, éléments privés des autres et supprimés exclus", async () => {
    const { reponse, texte } = await appeler(`/calendrier/foyerDemo/voyageDemo/${JETON}.ics`);
    assert.equal(reponse.status, 200);
    assert.match(reponse.headers.get("Content-Type"), /^text\/calendar/);
    assert.match(texte, /^BEGIN:VCALENDAR/);
    assert.match(texte, /Visite commune/);
    assert.doesNotMatch(texte, /Surprise privée|Supprimée/);
    assert.match(texte, /https:\/\/site\.example\.test\/index\.html\?ouvrir=voyageDemo/);
    assert.doesNotMatch(texte, /CLASS:PRIVATE/);
    assert.match(texte, /SUMMARY:\[Voyage démo\] 📍 Étape · Visite commune/);
});

test("mauvais jeton, lien coupé, voyage absent ou supprimé : 404 sans lire les étapes", async () => {
    for (const [chemin, voyage] of [
        [`/calendrier/foyerDemo/voyageDemo/${"B".repeat(43)}.ics`, VOYAGE],
        [`/calendrier/foyerDemo/voyageDemo/${JETON}.ics`, { ...VOYAGE, calendrier: null }],
        [`/calendrier/foyerDemo/voyageDemo/${JETON}.ics`, null],
        [`/calendrier/foyerDemo/voyageDemo/${JETON}.ics`, { ...VOYAGE, supprime: true }]
    ]) {
        const { reponse, journal } = await appeler(chemin, voyage);
        assert.equal(reponse.status, 404);
        assert.ok(!journal.some(u => u.endsWith(":runQuery")));
    }
});

test("autres chemins : inchangés", async () => {
    const { reponse, texte } = await appeler("/");
    assert.equal(reponse.status, 200);
    assert.match(texte, /service de notifications actif/);
});

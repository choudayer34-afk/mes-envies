/*
 abonnement.js : calendrier d'un voyage servi à Outlook (abonnement « à partir du web »).

 Lien : /calendrier/<foyer>/<voyage>/<jeton>.ics
 - le jeton (aléatoire, 256 bits) est rangé dans le voyage (champ calendrier.jeton) par l'application ;
 - lien coupé, voyage supprimé ou jeton différent : 404, sans dire pourquoi ;
 - seuls les éléments visibles par la personne qui a créé le lien sont servis (les éléments privés
   des autres membres du foyer restent hors du calendrier) ;
 - sans CLASS:PRIVATE : Outlook masquerait le contenu même pour soi ; le calendrier abonné
   n'est visible que par la personne abonnée.
 Coût : 1 lecture du voyage + 1 lecture par étape, à chaque rafraîchissement d'Outlook (quelques heures).
*/

import { creerClient } from "./firebase.js";
import { construireCalendrier } from "./calendrier-ics.js";
import { visiblePour } from "./commun.js";

export const ROUTE_CALENDRIER = /^\/calendrier\/([A-Za-z0-9_-]{4,64})\/([A-Za-z0-9_-]{4,64})\/([A-Za-z0-9_-]{32,64})\.ics$/;

/* Comparaison en temps constant (longueur comprise dans la différence). */
export function jetonsEgaux(a, b) {
    a = String(a || ""); b = String(b || "");
    let diff = a.length ^ b.length;
    for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
    return diff === 0 && a.length > 0;
}

const INTROUVABLE = () => new Response("Calendrier introuvable", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function servirCalendrier(chemin, contexte, { fetchFn = fetch, methode = "GET", maintenant = Date.now() } = {}) {

    const [, foyerId, voyageId, jeton] = chemin.match(ROUTE_CALENDRIER);
    const client = creerClient(contexte.compteDeService, fetchFn);

    const voyage = await client.lire(`foyers/${foyerId}/envies/${voyageId}`);
    if (!voyage || voyage.supprime || !jetonsEgaux(voyage.calendrier?.jeton, jeton)) return INTROUVABLE();

    const auteur = voyage.calendrier.creePar || null;

    const enfants = await client.requete(`foyers/${foyerId}`, {
        from: [{ collectionId: "envies" }],
        where: { fieldFilter: { field: { fieldPath: "voyageId" }, op: "EQUAL", value: { stringValue: voyageId } } }
    });
    const etapes = enfants.filter(e => auteur ? visiblePour(e, auteur) : (!e.supprime && e.visibilite !== "prive"));

    const site = contexte.SITE_URL ? new URL(contexte.SITE_URL).origin : "https://mes-envies.pages.dev";
    const { ics, nomFichier } = construireCalendrier(voyage, { billets: voyage.billets || [], etapes, site, maintenant, prive: false });

    return new Response(methode === "HEAD" ? null : ics, {
        status: 200,
        headers: {
            "Content-Type": "text/calendar; charset=utf-8",
            "Content-Disposition": `inline; filename="${nomFichier.replace(/[^A-Za-z0-9._-]/g, "_")}"`,
            "Cache-Control": "private, max-age=900",
            "X-Robots-Tag": "noindex"
        }
    });

}

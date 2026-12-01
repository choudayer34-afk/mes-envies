/*
==========================================================
 EnVie
 calendrier-voyage.js : export du programme d'un voyage vers Outlook / l'agenda du téléphone
   - fichier .ics (photo à un instant donné) ;
   - abonnement : lien privé servi par le service de notifications, relu par Outlook
     (mise à jour automatique), que l'on peut couper à tout moment.
 Le calendrier lui-même est construit par js/calendrier-ics.js.
==========================================================
*/

import { construireCalendrier } from "./calendrier-ics.js";

export { construireCalendrier };

/* ---------- Téléchargement depuis l'appli ---------- */

export async function exporterCalendrierVoyage(voyageId) {

    const { getEnvies } = await import("./storage.js");
    const { showToast } = await import("./toast.js");

    const voyage = getEnvies().find(e => e.id === voyageId);
    if (!voyage) { showToast("Voyage introuvable"); return; }

    const etapes = getEnvies().filter(e => e.voyageId === voyageId);
    const { ics, nb, nomFichier } = construireCalendrier(voyage, { billets: voyage.billets || [], etapes, site: window.location.origin });
    if (!nb) { showToast("Rien à exporter : ajoute des dates au voyage"); return; }

    const fichier = new File([ics], nomFichier, { type: "text/calendar" });

    /* iPhone : feuille de partage (Outlook, Calendrier…) ; ordinateur : téléchargement. */
    if (navigator.canShare?.({ files: [fichier] })) {
        try { await navigator.share({ files: [fichier], title: `Calendrier ${voyage.titre || ""}`.trim() }); return; }
        catch (err) { if (err?.name === "AbortError") return; }
    }

    const lien = document.createElement("a");
    lien.href = URL.createObjectURL(fichier);
    lien.download = nomFichier;
    document.body.appendChild(lien);
    lien.click();
    lien.remove();
    setTimeout(() => URL.revokeObjectURL(lien.href), 4000);
    showToast(`📅 ${nb} élément${nb > 1 ? "s" : ""} exporté${nb > 1 ? "s" : ""} : ouvre le fichier pour l'ajouter à Outlook`);
}

/* ---------- Abonnement (mise à jour automatique) ---------- */

/* Jeton aléatoire de 256 bits, en base64url (43 caractères). */
export function nouveauJeton(aleatoire = n => crypto.getRandomValues(new Uint8Array(n))) {
    const octets = aleatoire(32);
    let binaire = "";
    octets.forEach(o => { binaire += String.fromCharCode(o); });
    return btoa(binaire).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function liensAbonnement(serveur, foyerId, voyageId, jeton) {
    const https = `${serveur}/calendrier/${encodeURIComponent(foyerId)}/${encodeURIComponent(voyageId)}/${jeton}.ics`;
    return { https, webcal: https.replace(/^https:\/\//, "webcal://") };
}

function echapperHtml(t) {
    return String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function copier(texte, showToast) {
    try { await navigator.clipboard.writeText(texte); showToast("🔗 Lien copié"); }
    catch { window.prompt("Copie ce lien :", texte); }
}

/* Feuille « Exporter vers Outlook » : fichier ponctuel ou abonnement. */
export async function ouvrirCalendrierVoyage(voyageId) {

    const { getEnvies, updateEnvieCalendrier } = await import("./storage.js");
    const { showToast } = await import("./toast.js");
    const { getFoyerId } = await import("./auth.js");
    const { auth } = await import("./firebase.js");
    const { URL_SERVEUR } = await import("./notifications.js");

    const voyage = getEnvies().find(e => e.id === voyageId);
    if (!voyage) { showToast("Voyage introuvable"); return; }

    /* État local : la base renvoie le changement un peu plus tard. */
    let calendrier = voyage.calendrier?.jeton ? voyage.calendrier : null;

    document.getElementById("niCalendrierFeuille")?.remove();
    const fond = document.createElement("div");
    fond.id = "niCalendrierFeuille";
    fond.className = "niFeuilleFond";
    document.body.appendChild(fond);

    function dessiner() {

        const liens = calendrier ? liensAbonnement(URL_SERVEUR, getFoyerId(), voyageId, calendrier.jeton) : null;

        fond.innerHTML = `
            <div class="niFeuille" role="dialog" aria-label="Exporter vers Outlook">
                <div class="niPoignee"></div>
                <h2 class="niTitreSection" style="font-size:22px">📅 Exporter vers Outlook</h2>
                <p class="niCalSous">Tout le programme de « ${echapperHtml(voyage.titre || "ce voyage")} ».</p>

                <h3 class="niCalTitre">Une fois</h3>
                <p class="niCalSous">Un fichier à ouvrir : événements privés dans ton agenda ; les changements faits ensuite dans EnVie ne suivent pas.</p>
                <button type="button" class="niBouton" data-cal="fichier">⬇️ Télécharger le fichier</button>

                <h3 class="niCalTitre">S'abonner (mise à jour automatique)</h3>
                ${liens ? `
                    <p class="niCalSous">Outlook relit ce lien de lui-même, toutes les quelques heures. Calendrier à part, visible par toi seul. Lien personnel : ne le partage pas (il contient les adresses du voyage).</p>
                    <input class="niRecherche niCalLien" type="text" readonly value="${echapperHtml(liens.https)}" aria-label="Lien d'abonnement">
                    <div class="niBoutons" style="margin-top:8px;flex-wrap:wrap">
                        <button type="button" class="niBouton niBoutonPrimaire" data-cal="copier">🔗 Copier le lien</button>
                        <a class="niBouton" href="${echapperHtml(liens.webcal)}" data-cal="webcal">📲 Ouvrir dans le Calendrier</a>
                    </div>
                    <p class="niCalSous">Outlook : Calendrier › Ajouter un calendrier › S'abonner à partir du web › coller le lien.</p>
                    <button type="button" class="niBouton niCalCouper" data-cal="couper">✂️ Couper le lien</button>
                ` : `
                    <p class="niCalSous">Crée un lien privé à coller dans Outlook : le calendrier suivra les changements du voyage.</p>
                    <button type="button" class="niBouton niBoutonPrimaire" data-cal="creer">Créer le lien</button>
                `}
            </div>`;

    }

    dessiner();

    fond.addEventListener("click", async e => {

        if (e.target === fond) { fond.remove(); return; }

        const action = e.target.closest("[data-cal]")?.dataset.cal;

        if (action === "fichier") { await exporterCalendrierVoyage(voyageId); return; }

        if (action === "creer") {
            if (!getFoyerId()) { showToast("Connexion requise"); return; }
            calendrier = { jeton: nouveauJeton(), creeLe: Date.now(), creePar: auth.currentUser?.uid || null };
            updateEnvieCalendrier(voyageId, calendrier);
            dessiner();
            return;
        }

        if (action === "copier") {
            await copier(liensAbonnement(URL_SERVEUR, getFoyerId(), voyageId, calendrier.jeton).https, showToast);
            return;
        }

        if (action === "couper") {
            if (!window.confirm("Couper le lien ? Outlook ne recevra plus les mises à jour (supprime aussi le calendrier dans Outlook).")) return;
            calendrier = null;
            updateEnvieCalendrier(voyageId, null);
            showToast("✂️ Lien coupé");
            dessiner();
        }

    });

}

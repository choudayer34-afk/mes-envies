/*
==========================================================
 EnVie
 calendrier-voyage.js : tout le programme d'un voyage dans un fichier .ics
 (Outlook, Google Agenda, Calendrier Apple). Lecture seule.

 Pour retrouver et reconnaître les éléments d'un même voyage :
   - titre préfixé par le nom du voyage entre crochets : « [PortAventura] Gérone… » ;
   - catégorie « EnVie · PortAventura » (Outlook l'affiche et permet de filtrer) ;
   - identifiant stable par élément : réimporter le fichier met à jour au lieu de dupliquer
     (selon l'agenda) ;
   - nom de calendrier « EnVie · PortAventura » si l'agenda l'importe comme calendrier à part.
 Contenu de chaque événement : adresse (LOCATION), heure si connue, description, notes,
 liens nommés et lien direct vers l'élément dans EnVie.
 Heures en heure de Paris (Europe/Paris), valable aussi pour l'Espagne, l'Italie, etc.
 Fonction pure : construireCalendrier(voyage, { billets, etapes, maintenant, site }).
==========================================================
*/

const SITE = "https://mes-envies.pages.dev";
const TRAJETS = ["avion", "train", "busferry"];
const EMOJI = { avion: "✈️", train: "🚆", busferry: "🚌", voiture: "🚗", parking: "🅿️", logement: "🛏️", restaurant: "🍽️", activite: "🎟️", assurance: "🛡️", autre: "🎫" };
const MOT = { avion: "Vol", train: "Train", busferry: "Trajet", voiture: "Location de voiture", parking: "Parking", logement: "Logement", restaurant: "Restaurant", activite: "Activité", assurance: "Assurance", autre: "Réservation" };
/* Créneaux des moments de la journée (Programme). */
const CRENEAUX = { matin: ["09:00", "12:00"], midi: ["12:00", "14:00"], "apres-midi": ["14:00", "18:00"], soir: ["19:00", "22:00"] };

const VTIMEZONE_PARIS = [
    "BEGIN:VTIMEZONE", "TZID:Europe/Paris",
    "BEGIN:DAYLIGHT", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "TZNAME:CEST", "DTSTART:19700329T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT",
    "BEGIN:STANDARD", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "TZNAME:CET", "DTSTART:19701025T030000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD",
    "END:VTIMEZONE"
];

/* ---------- Outils ---------- */

export function echapperIcs(t) {
    return String(t ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/* Lignes de 75 octets au plus (norme iCalendar), sans couper un caractère. */
export function plier(ligne) {
    const octets = s => new TextEncoder().encode(s).length;
    if (octets(ligne) <= 75) return ligne;
    const morceaux = [];
    let courant = "";
    for (const c of ligne) {
        const limite = morceaux.length ? 74 : 75;
        if (octets(courant + c) > limite) { morceaux.push(courant); courant = c; }
        else courant += c;
    }
    morceaux.push(courant);
    return morceaux.join("\r\n ");
}

const brut = iso => iso.replace(/-/g, "");
const heureBrute = h => h.replace(":", "") + "00";
const dateValide = t => typeof t === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t);
const heureValide = t => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

function jourPlus(iso, n) {
    const [a, m, j] = iso.split("-").map(Number);
    return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
}

function heurePlus(h, minutes) {
    const [hh, mm] = h.split(":").map(Number);
    const total = Math.min(hh * 60 + mm + minutes, 23 * 60 + 59);
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function nomLieu(lieu) {
    if (!lieu) return "";
    return typeof lieu === "string" ? lieu : (lieu.nom || "");
}

function adresse(lieu) {
    if (!lieu) return "";
    if (typeof lieu === "string") return lieu;
    const nom = lieu.nom || "", adr = lieu.adresse || "";
    if (nom && adr && !adr.includes(nom)) return `${nom}, ${adr}`;
    return adr || nom;
}

function dateCourte(iso) {
    return new Date(iso + "T12:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
}

/* Liens d'une étape : urls [{ nom, url }] ou chaînes. */
function lignesLiens(urls) {
    return (Array.isArray(urls) ? urls : [])
        .map(u => typeof u === "string" ? { nom: "", url: u } : u)
        .filter(u => u?.url)
        .map(u => `${u.nom ? u.nom + " : " : ""}${u.url}`);
}

/* ---------- Événement ---------- */

function evenement(e, contexte) {

    const l = ["BEGIN:VEVENT", `UID:envie-${e.uid}@mes-envies.pages.dev`, `DTSTAMP:${contexte.horodatage}`, `SEQUENCE:${e.sequence || 0}`];

    if (e.heure) {
        const fin = e.heureFin && (e.jourFin || e.jour) + e.heureFin > e.jour + e.heure
            ? { jour: e.jourFin || e.jour, heure: e.heureFin }
            : { jour: e.jour, heure: heurePlus(e.heure, e.duree || 60) };
        l.push(`DTSTART;TZID=Europe/Paris:${brut(e.jour)}T${heureBrute(e.heure)}`, `DTEND;TZID=Europe/Paris:${brut(fin.jour)}T${heureBrute(fin.heure)}`);
    } else {
        /* Journée entière : la fin est exclusive. */
        const finExclusive = e.finExclusive || jourPlus(e.jourFin && e.jourFin > e.jour ? e.jourFin : e.jour, 1);
        l.push(`DTSTART;VALUE=DATE:${brut(e.jour)}`, `DTEND;VALUE=DATE:${brut(finExclusive)}`, "TRANSP:TRANSPARENT");
    }

    l.push(`SUMMARY:${echapperIcs(`[${contexte.nomVoyage}] ${e.titre}`)}`);
    if (e.lieu) l.push(`LOCATION:${echapperIcs(e.lieu)}`);

    const description = [
        e.description,
        e.liens?.length ? "Liens :\n" + e.liens.join("\n") : "",
        `Voyage : ${contexte.nomVoyage} (EnVie)`,
        `Ouvrir dans EnVie : ${e.lienEnvie}`
    ].filter(Boolean).join("\n\n");
    l.push(`DESCRIPTION:${echapperIcs(description)}`);
    l.push(`URL:${e.lienEnvie}`);
    l.push(`CATEGORIES:${echapperIcs(contexte.categorie)}`);
    l.push("END:VEVENT");

    return l.map(plier).join("\r\n");
}

/* ---------- Calendrier d'un voyage ---------- */

/*
 voyage  : l'envie voyage (titre, date, lieu, id)
 billets : voyage.billets (bruts : un logement avec date de fin = un seul billet)
 etapes  : envies rattachées au voyage
 Retourne { ics, nb, nomFichier }.
*/
export function construireCalendrier(voyage, { billets = [], etapes = [], maintenant = Date.now(), site = SITE } = {}) {

    const nomVoyage = (voyage.titre || "Voyage").replace(/[\[\]]/g, "").trim() || "Voyage";
    const contexte = {
        nomVoyage,
        categorie: `EnVie · ${nomVoyage}`,
        horodatage: new Date(maintenant).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z"
    };
    const lienVoyage = `${site}/index.html?ouvrir=${encodeURIComponent(voyage.id)}`;
    const evts = [];

    /* Le voyage entier, en journée entière, avec les étapes non encore datées. */
    if (dateValide(voyage.date?.start)) {
        const sansJour = etapes.filter(e => !e.supprime && !dateValide(e.date?.start)).map(e => `- ${e.titre || "Idée"}`);
        evts.push({
            uid: `voyage-${voyage.id}`,
            titre: `🧳 Le voyage${dateValide(voyage.date.end) && voyage.date.end > voyage.date.start ? ` (${dateCourte(voyage.date.start)} → ${dateCourte(voyage.date.end)})` : ""}`,
            jour: voyage.date.start, jourFin: dateValide(voyage.date.end) ? voyage.date.end : voyage.date.start,
            lieu: adresse(voyage.lieu),
            description: sansJour.length ? `Idées pas encore placées :\n${sansJour.join("\n")}` : "",
            lienEnvie: lienVoyage
        });
    }

    /* Réservations */
    billets.filter(b => b && dateValide(b.dateDepart)).forEach(b => {

        const emoji = EMOJI[b.type] || "🎫";
        const nom = b.compagnie || MOT[b.type] || "Réservation";
        const lienEnvie = `${lienVoyage}&billet=${encodeURIComponent(b.id)}`;
        const notes = b.notes ? `Notes :\n${b.notes}` : "";
        const ref = b.numeroVol ? `Référence : ${b.numeroVol}` : "";
        const liens = b.lienApp ? [`Réservation : ${b.lienApp}`] : [];
        const finSejour = dateValide(b.retour?.dateDepart) && b.retour.dateDepart > b.dateDepart ? b.retour.dateDepart : null;

        if (TRAJETS.includes(b.type)) {
            /* Trajet : aller, et retour s'il existe, à leurs heures. */
            const trajet = (de, vers) => [nomLieu(de), nomLieu(vers)].filter(Boolean).join(" → ");
            evts.push({
                uid: `billet-${b.id}`, titre: `${emoji} ${nom}${trajet(b.lieuDepart, b.destination) ? " : " + trajet(b.lieuDepart, b.destination) : ""}`,
                jour: b.dateDepart, heure: heureValide(b.heureDepart) ? b.heureDepart : null,
                jourFin: b.dateArrivee || b.dateDepart, heureFin: heureValide(b.heureArrivee) ? b.heureArrivee : null,
                lieu: adresse(b.lieuDepart), description: [ref, notes].filter(Boolean).join("\n\n"), liens, lienEnvie
            });
            if (dateValide(b.retour?.dateDepart)) {
                evts.push({
                    uid: `billet-${b.id}-retour`, titre: `${emoji} ${nom} retour${trajet(b.destination, b.lieuDepart) ? " : " + trajet(b.destination, b.lieuDepart) : ""}`,
                    jour: b.retour.dateDepart, heure: heureValide(b.retour.heureDepart) ? b.retour.heureDepart : null,
                    jourFin: b.retour.dateArrivee || b.retour.dateDepart, heureFin: heureValide(b.retour.heureArrivee) ? b.retour.heureArrivee : null,
                    lieu: adresse(b.destination), description: [b.retour.numeroVol ? `Référence : ${b.retour.numeroVol}` : ref, notes].filter(Boolean).join("\n\n"), liens,
                    lienEnvie: `${lienVoyage}&billet=${encodeURIComponent(b.id + "#retour")}`
                });
            }
            return;
        }

        const lieu = adresse(b.destination) || adresse(b.lieuDepart);

        if (finSejour) {
            /* Séjour (logement, parking, location) : bande sur les nuits, et arrivée à l'heure prévue. */
            evts.push({
                uid: `billet-${b.id}`, titre: `${emoji} ${nom} (${dateCourte(b.dateDepart)} → ${dateCourte(finSejour)})`,
                jour: b.dateDepart, finExclusive: finSejour, lieu,
                description: [heureValide(b.heureDepart) ? `Arrivée prévue à ${b.heureDepart}` : "", `Départ le ${dateCourte(finSejour)}`, ref, notes].filter(Boolean).join("\n"),
                liens, lienEnvie
            });
            if (heureValide(b.heureDepart)) {
                evts.push({
                    uid: `billet-${b.id}-arrivee`, titre: `${emoji} Arrivée : ${nom}`,
                    jour: b.dateDepart, heure: b.heureDepart, duree: 30, lieu,
                    description: [ref, notes].filter(Boolean).join("\n\n"), liens, lienEnvie
                });
            }
            return;
        }

        evts.push({
            uid: `billet-${b.id}`, titre: `${emoji} ${nom}`,
            jour: b.dateDepart, heure: heureValide(b.heureDepart) ? b.heureDepart : null, duree: b.type === "restaurant" ? 90 : 60,
            lieu, description: [ref, notes].filter(Boolean).join("\n\n"), liens, lienEnvie
        });
    });

    /* Étapes datées : au créneau de leur moment, sinon en journée entière. */
    etapes.filter(e => !e.supprime && dateValide(e.date?.start)).forEach(e => {
        const creneau = CRENEAUX[e.moment];
        const surPlusieursJours = dateValide(e.date.end) && e.date.end > e.date.start;
        evts.push({
            uid: `etape-${e.id}`, titre: `📍 ${e.titre || "Étape"}`,
            jour: e.date.start, jourFin: surPlusieursJours ? e.date.end : null,
            heure: creneau && !surPlusieursJours ? creneau[0] : null, heureFin: creneau && !surPlusieursJours ? creneau[1] : null,
            lieu: adresse(e.lieu), description: e.description || "", liens: lignesLiens(e.urls),
            lienEnvie: `${site}/index.html?ouvrir=${encodeURIComponent(e.id)}`
        });
    });

    if (!evts.length) return { ics: "", nb: 0, nomFichier: "" };

    const ics = [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//EnVie//Calendrier du voyage//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
        plier(`X-WR-CALNAME:${echapperIcs(contexte.categorie)}`), "X-WR-TIMEZONE:Europe/Paris",
        ...VTIMEZONE_PARIS,
        ...evts.map(e => evenement(e, contexte)),
        "END:VCALENDAR"
    ].join("\r\n") + "\r\n";

    const slug = nomVoyage.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "voyage";
    return { ics, nb: evts.length, nomFichier: `envie-${slug}.ics` };
}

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

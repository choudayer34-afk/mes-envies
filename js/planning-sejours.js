/*
==========================================================
 EnVie - Nouvelle interface
 planning-sejours.js : bandes des séjours dans le calendrier de « Préparer » (fonctions pures)
 Un élément sur plusieurs jours (logement, parking, location de voiture, étape datée sur
 une période) devient une bande horizontale, alignée sur les colonnes des jours :
 elle commence au milieu du jour d'arrivée et finit au milieu du jour de départ,
 comme un planning d'hôtel. Les bandes qui se chevauchent passent sur une autre ligne.
 Chaque jour occupe deux colonnes de grille (matin, soir).
==========================================================
*/

/* Trajets : l'aller et le retour restent deux éléments distincts, sur leurs jours. */
const TRAJETS = ["avion", "train", "busferry"];

export function estSejourBillet(b) {
    return !!(b && b.retour?.dateDepart && b.dateDepart && b.retour.dateDepart > b.dateDepart && !TRAJETS.includes(b.type));
}

export function estSejourEtape(e) {
    return !!(e?.date?.start && e.date.end && e.date.end > e.date.start);
}

/*
 jours      : dates du voyage (AAAA-MM-JJ), dans l'ordre
 billets    : billets bruts du voyage (voyage.billets, aller et retour non séparés)
 etapes     : étapes du voyage (envies rattachées)
 Retourne { bandes, lignes, billetsMasques } :
   bandes         : [{ cle, sorte: "billet"|"etape", id, type, titre, debut, fin, colonneDebut, colonneFin, ligne }]
                    colonneDebut / colonneFin : lignes de grille (1 = bord gauche du premier jour)
   lignes         : nombre de lignes de bandes
   billetsMasques : identifiants de billets à ne plus montrer dans les colonnes (aller et « #retour »)
*/
export function calculerSejours(jours, billets = [], etapes = []) {

    const n = jours.length;
    const bandes = [];
    const billetsMasques = new Set();
    if (!n) return { bandes, lignes: 0, billetsMasques };

    const premier = jours[0];
    const dernier = jours[n - 1];
    const index = new Map(jours.map((j, i) => [j, i]));

    /* Colonne de grille (1 à 2n+1) d'une date : milieu du jour, ou bord si hors du voyage. */
    const debutColonne = d => d < premier ? 1 : d > dernier ? null : 2 * index.get(d) + 2;
    const finColonne = d => d > dernier ? 2 * n + 1 : d < premier ? null : 2 * index.get(d) + 2;

    const candidats = [
        ...billets.filter(estSejourBillet).map(b => ({ sorte: "billet", id: b.id, type: b.type, titre: b.compagnie || "", debut: b.dateDepart, fin: b.retour.dateDepart, notes: !!b.notes, heure: b.heureDepart || "" })),
        ...etapes.filter(estSejourEtape).map(e => ({ sorte: "etape", id: e.id, type: "etape", titre: e.titre || "Séjour", debut: e.date.start, fin: e.date.end, notes: false, heure: "" }))
    ];

    candidats.forEach(c => {
        if (c.sorte === "billet") { billetsMasques.add(c.id); billetsMasques.add(`${c.id}#retour`); }
        const colonneDebut = debutColonne(c.debut);
        const colonneFin = finColonne(c.fin);
        if (colonneDebut == null || colonneFin == null || colonneFin <= colonneDebut) return;
        bandes.push({ ...c, cle: `${c.sorte}:${c.id}`, colonneDebut, colonneFin });
    });

    /* Lignes : la première ligne libre sur toute la largeur de la bande. */
    bandes.sort((a, b) => a.colonneDebut - b.colonneDebut || b.colonneFin - a.colonneFin);
    const finsParLigne = [];
    bandes.forEach(b => {
        let ligne = finsParLigne.findIndex(fin => fin <= b.colonneDebut);
        if (ligne === -1) { ligne = finsParLigne.length; finsParLigne.push(0); }
        finsParLigne[ligne] = b.colonneFin;
        b.ligne = ligne;
    });

    return { bandes, lignes: finsParLigne.length, billetsMasques };
}

/* Typologie (couleur) d'un élément du planning. */
export function typologie(type) {
    if (type === "etape") return "idee";
    if (type === "logement") return "logement";
    if (TRAJETS.includes(type)) return "transport";
    if (type === "voiture" || type === "parking") return "voiture";
    if (type === "restaurant") return "restaurant";
    if (type === "activite") return "activite";
    return "autre";
}

/* Lieu court : le premier morceau d'une adresse longue (« PortAventura Park »). */
export function lieuCourt(nom) {
    return String(nom || "").split(",").map(s => s.trim()).filter(Boolean)[0] || "";
}

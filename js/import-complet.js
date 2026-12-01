/*
==========================================================
 EnVie
 import-complet.js : import d'un voyage complet en un collage (fonctions pures, testables)
 En plus du format habituel { "idees": [...] }, l'import accepte :
   - pour chaque idée : "jour" (AAAA-MM-JJ) et "moment" (matin, midi, apres-midi, soir)
     → l'étape est placée dans le Programme ;
   - "reservations": [{ type, nom, debut, heure, fin, adresse, reference, lien, notes }]
     → ajoutées aux réservations du voyage (logement, restaurant, activité, parking…).
 Tout champ invalide est ignoré, sans bloquer l'import.
==========================================================
*/

const MOMENTS = ["matin", "midi", "apres-midi", "soir"];
const TYPES = ["avion", "train", "busferry", "voiture", "parking", "logement", "restaurant", "activite", "assurance", "autre"];

const dateValide = t => typeof t === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t);
const heureValide = t => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const texte = t => (typeof t === "string" ? t.trim() : "");

function normaliserMoment(m) {
    const v = texte(m).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, "-");
    return MOMENTS.includes(v) ? v : null;
}

export function normaliserImportComplet(data) {

    const idees = (Array.isArray(data?.idees) ? data.idees : []).map(i => ({
        ...i,
        jour: dateValide(i?.jour) ? i.jour : null,
        moment: dateValide(i?.jour) ? normaliserMoment(i?.moment) : null
    }));

    const reservations = (Array.isArray(data?.reservations) ? data.reservations : [])
        .filter(r => r && typeof r === "object")
        .map(r => ({
            type: TYPES.includes(texte(r.type)) ? texte(r.type) : "autre",
            nom: texte(r.nom),
            debut: dateValide(r.debut) ? r.debut : null,
            heure: heureValide(r.heure) ? r.heure : null,
            fin: dateValide(r.fin) ? r.fin : null,
            adresse: texte(r.adresse),
            reference: texte(r.reference),
            lien: /^https?:\/\//.test(texte(r.lien)) ? texte(r.lien) : "",
            notes: texte(r.notes)
        }))
        .filter(r => r.nom || r.debut || r.notes);

    return { idees, reservations };
}

/* Billets au format de l'appli (comme le formulaire « Nouveau billet »), sans doublon avec ceux déjà présents. */
export function construireBillets(reservations, existants = [], nouvelId = () => crypto.randomUUID()) {

    const cle = b => [b.type, (b.compagnie || "").toLowerCase(), b.dateDepart || ""].join("|");
    const deja = new Set(existants.map(cle));
    const sortie = [];

    for (const r of reservations) {

        const billet = {
            id: nouvelId(),
            type: r.type,
            compagnie: r.nom || null,
            numeroVol: r.reference || null,
            dateDepart: r.debut,
            heureDepart: r.heure,
            heureArrivee: null,
            dateArrivee: null,
            lieuDepart: null,
            destination: r.adresse ? { nom: r.adresse, adresse: r.adresse, latitude: null, longitude: null } : null,
            lienApp: r.lien || null,
            notes: r.notes || null,
            retour: r.fin && r.fin !== r.debut
                ? { dateDepart: r.fin, heureDepart: null, heureArrivee: null, dateArrivee: null, numeroVol: null }
                : null,
            fichiers: []
        };

        if (deja.has(cle(billet))) continue;
        deja.add(cle(billet));
        sortie.push(billet);
    }

    return sortie;
}

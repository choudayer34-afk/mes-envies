import { searchLocation } from "./location.js";
import { showToast } from "./toast.js";
import { creerEnvieDansVoyage, getEnvieCategories, getPromptImport, getEnvies, telechargerPhotoDepuisUrl, updateEnvieBillets } from "./storage.js";
import { normaliserImportComplet, construireBillets } from "./import-complet.js";
import { getDureeJours } from "./periode.js";
import { getPersonnes, calculerAgeDepuisNaissance } from "./storage.js";


let modeTriRapport = "pertinence";
let urlArticleSource = null;

const categoriesRepliees = new Set();


export function openVoyageImport(voyageId) {

    voyageIdActuel = voyageId;

    const voyage = getEnvies().find(e => e.id === voyageId);

    document.getElementById("voyageImportDestination").value = voyage?.lieu?.nom || "";

    document.getElementById("voyageImportDates").value = formatDatesVoyage(voyage?.date);

    const jours = voyage?.date ? getDureeJours(voyage.date) : null;
    document.getElementById("voyageImportDuree").value = jours ? `${jours} jour${jours > 1 ? "s" : ""}` : "";

    document.getElementById("voyageImportPersonnes").value = formatPersonnesVoyage(voyage?.personnesIds);

    document.getElementById("voyageImportActivites").value = formatCategoriesParDefaut();

    document.getElementById("voyageImportJsonInput").value = "";
    document.getElementById("voyageImportReport").innerHTML = "";

    document.getElementById("voyageImportFormStep").classList.remove("hidden");
    document.getElementById("voyageImportJsonStep").classList.add("hidden");

    document.getElementById("voyageImportModal").classList.remove("hidden");

}

function formatDatesVoyage(date) {

    if (!date?.start)
        return "";

    const formatDate = (iso) =>
        new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

    if (date.type === "range" && date.end) {
        return `Du ${formatDate(date.start)} au ${formatDate(date.end)}`;
    }

    return formatDate(date.start);

}

function formatPersonnesVoyage(personnesIds) {

    if (!personnesIds || personnesIds.length === 0)
        return "";

    const personnes = getPersonnes().filter(p => personnesIds.includes(p.id));

    const ages = personnes.map(p => calculerAgeDepuisNaissance(p.dateNaissance));
    const enfants = ages.filter(age => age !== null && age < 18).sort((a, b) => a - b);
    const adultes = personnes.length - enfants.length;

    let texte = `${adultes} adulte${adultes > 1 ? "s" : ""}`;

    if (enfants.length > 0) {
        texte += `, ${enfants.length} enfant${enfants.length > 1 ? "s" : ""} (${enfants.map(a => `${a} an${a > 1 ? "s" : ""}`).join(", ")})`;
    }

    return texte;

}


function formatCategoriesParDefaut() {

    const categories = getEnvieCategories()
        .filter(c => !c.conteneur)
        .map(c => c.label);

    if (categories.length === 0)
        return "";

    return `Activités variées dans ces catégories : ${categories.join(", ")}, évènements quinont lieu sur la ville ou les environs sur la periode dans un rayon de 20km, ainsi que toute autre idée pertinente pour ce voyage. tu peux t'appuyer sur les cartes touristiques de la region, les carte touristiques de google autour de ce lieu, tripadvisor, l'office du tourisme du lieu, visorando, komoot, l'agenda regional ou departemental, les evenements sur les agenda du lieu ou des villes aux alentours dans un rayon de 20km.`;

}


let voyageIdActuel = null;

function calculerDistanceKm(lat1, lon1, lat2, lon2) {

    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;

    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) ** 2;

    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

}

export function initVoyageImport() {


        document.getElementById("viderJsonImportButton")?.addEventListener("click", () => {

        document.getElementById("voyageImportJsonInput").value = "";
        document.getElementById("voyageImportJsonInput").focus();

    });

    
        document.getElementById("redemanderFormatButton")?.addEventListener("click", async () => {

        const prompt = genererPromptReformatage();

        try {

            await navigator.clipboard.writeText(prompt);
            showToast("✓ Copié — colle-le dans la même conversation ChatGPT");

        } catch {

            alert(prompt);

        }

    });
    
    document.getElementById("generateVoyageImportPromptButton").addEventListener("click", async () => {

        const texte = genererPromptImport();

        try {
            await navigator.clipboard.writeText(texte);
        } catch {}

        document.getElementById("voyageImportFormStep").classList.add("hidden");
        document.getElementById("voyageImportJsonStep").classList.remove("hidden");

        showToast("✓ Prompt copié, colle-le dans ton IA");

    });

    document.getElementById("backToFormStep").addEventListener("click", () => {
        document.getElementById("voyageImportFormStep").classList.remove("hidden");
        document.getElementById("voyageImportJsonStep").classList.add("hidden");
    });

    document.getElementById("closeVoyageImport").addEventListener("click", closeVoyageImport);

    document.getElementById("voyageImportAnalyserButton").addEventListener("click", analyserImportVoyage);

}



 function genererPromptImport() {

    const destination = document.getElementById("voyageImportDestination").value.trim();
    const dates = document.getElementById("voyageImportDates").value.trim();
    const duree = document.getElementById("voyageImportDuree").value.trim();
    const personnes = document.getElementById("voyageImportPersonnes").value.trim();
    const activites = document.getElementById("voyageImportActivites").value.trim();

    const categoriesListe = getEnvieCategories()
        .filter(c => !c.conteneur)
        .map(c => c.label)
        .join(", ");

    let texte = getPromptImport();

    texte = texte
        .replace(/{{destination}}/g, destination || "[à préciser]")
        .replace(/{{dates}}/g, dates || "[à préciser]")
        .replace(/{{duree}}/g, duree || "[à préciser]")
        .replace(/{{personnes}}/g, personnes || "[à préciser]")
        .replace(/{{activites}}/g, activites || "[à préciser]")
        .replace(/{{categories}}/g, categoriesListe || "Idée");

    return texte;

}

export function genererPromptArticleADecortiquer(url, destination) {

    const categoriesListe = getEnvieCategories()
        .filter(c => !c.conteneur)
        .map(c => c.label)
        .join(", ");

    return `RÉPONDS UNIQUEMENT EN JSON BRUT — même si tu effectues une recherche web, n'affiche jamais de citations, de sources, de liens formatés en Markdown, ni de texte explicatif. Uniquement le JSON demandé plus bas, rien d'autre.

Tu es un assistant qui extrait des idées de voyage concrètes à partir d'un article.

Article à analyser : ${url}
${destination ? `Voyage concerné : ${destination}.` : ""}

Pour chaque idée trouvée (lieu à visiter, restaurant, activité, hébergement, bon plan), donne :
- titre : court et clair
- categorie : choisis EXACTEMENT l'une de ces catégories, en respectant l'orthographe précise (aucune autre valeur n'est acceptée) : ${categoriesListe || "Idée"}
- lieu : le nom du lieu tel qu'il apparaît, avec la ville si connue (permet de le localiser sur une carte ensuite) — laisse vide si non applicable
- description : un texte riche qui inclut, quand c'est pertinent selon le type d'activité : le niveau de difficulté, l'âge minimum conseillé, la durée approximative, le prix indicatif, la meilleure période, et tout autre critère utile mentionné dans l'article
- liens : un tableau d'objets {"nom": "...", "url": "..."} — le nom doit décrire ce que représente le lien ET le site de destination (ex: "Site officiel du JOST Hôtel", "Réservation sur TripAdvisor"), jamais juste "lien". Inclus le lien de l'article lui-même nommé "Article source", et tout autre lien officiel pertinent trouvé (site du lieu, réservation...)
- photo : l'URL d'une image représentative si tu en trouves une (photo du lieu, illustration), sinon laisse vide
- pdf : l'URL d'un PDF utile si tu en identifies un (carte, brochure, horaires), sinon laisse vide

Si tu as la capacité de rechercher sur Internet, complète chaque idée avec des informations à jour plutôt que de te limiter au seul contenu de l'article — mais garde toujours le résultat au format JSON ci-dessous, sans jamais insérer de citations ou de liens de sources dans le texte.

RÈGLES DE FORMAT ABSOLUES, à respecter scrupuleusement car le JSON sera analysé automatiquement par un programme :
1. Réponds UNIQUEMENT avec le JSON demandé — aucun texte avant, aucun texte après, aucune balise \`\`\`, aucune explication, aucune citation de source.
2. Utilise exclusivement des guillemets doubles droits ("), jamais de guillemets typographiques courbes (" " ni ' ').
3. N'ajoute jamais de virgule après le dernier élément d'une liste ou d'un objet.
4. Si un texte contient lui-même des guillemets, remplace-les par des apostrophes simples plutôt que d'essayer de les échapper.
5. Vérifie que chaque accolade { et chaque crochet [ ouverts sont bien refermés avant la fin de ta réponse.

Format exact attendu, et strictement rien d'autre dans ta réponse :
{
  "idees": [
    {
      "titre": "...",
      "categorie": "...",
      "lieu": "...",
      "description": "...",
      "liens": [{"nom": "Article source", "url": "${url}"}],
      "photo": "",
      "pdf": ""
    }
  ]
}

RAPPEL FINAL : ta réponse doit commencer directement par { et se terminer directement par } — rien avant, rien après, aucune source citée.`;

}

export function genererPromptReformatage() {

    const categoriesListe = getEnvieCategories()
        .filter(c => !c.conteneur)
        .map(c => c.label)
        .join(", ");

    return `Reformate ta réponse précédente en JSON strict, sans aucun texte autour, sans citations ni sources, sans balise markdown.

Pour le champ "categorie" de chaque idée, choisis EXACTEMENT l'une de ces valeurs (aucune autre acceptée) : ${categoriesListe || "Idée"}

Format exact attendu, et strictement rien d'autre dans ta réponse :
{
  "idees": [
    {
      "titre": "...",
      "categorie": "...",
      "lieu": "...",
      "description": "...",
      "liens": [{"nom": "Article source", "url": "${url}"}],
      "photo": "",
      "pdf": ""
    }
  ]
}

Rappel : guillemets doubles droits uniquement ("), jamais de virgule après le dernier élément, réponds uniquement avec le JSON, en commençant directement par { et en terminant directement par }.`;

}

function closeVoyageImport() {
    document.getElementById("voyageImportModal").classList.add("hidden");
}

let ideesAImporter = [];
let reservationsAImporter = [];   /* import complet : logements et autres réservations */

function normaliserGuillemets(texte) {

    let propre = texte
        .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
        .replace(/[\u2018\u2019\u201A\u201B]/g, "'");

    // Retire d'éventuelles balises markdown ```json ... ``` autour du JSON
    propre = propre.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/i, "");

    // Retire les virgules juste avant une accolade/crochet fermant (erreur fréquente des IA)
    propre = propre.replace(/,(\s*[}\]])/g, "$1");

    // Ne garde que la portion entre la première { et la dernière }, au cas où du texte traînerait autour
    const debut = propre.indexOf("{");
    const fin = propre.lastIndexOf("}");

    if (debut !== -1 && fin !== -1 && fin > debut) {
        propre = propre.substring(debut, fin + 1);
    }

    return propre.trim();

}

    export function definirUrlArticleSource(url) {
    urlArticleSource = url;
}


function trouverCategorieId(labelSouhaite) {

    const categories = getEnvieCategories();

    const match = categories.find(c =>
        c.label.toLowerCase() === (labelSouhaite || "").toLowerCase()
    );

    if (match)
        return match.id;

    const fallback = categories.find(c => !c.conteneur);

    return fallback ? fallback.id : null;

}

function analyserImportVoyage() {

    let input = document.getElementById("voyageImportJsonInput").value.trim();
    const reportEl = document.getElementById("voyageImportReport");

    reportEl.innerHTML = "";
    ideesAImporter = [];
    reservationsAImporter = [];

    if (!input) {
        reportEl.innerHTML = `<div class="emptyState">Colle d'abord le JSON généré.</div>`;
        return;
    }

    input = normaliserGuillemets(input);

       let data;

    try {
        data = JSON.parse(input);
    } catch (err) {

        if (!input.trim().startsWith("{")) {

            reportEl.innerHTML = `
                <div class="emptyState">
                    ❌ L'IA n'a pas répondu en JSON (probablement à cause d'une recherche web qui a pris le dessus sur la consigne de format).<br><br>
                    Retourne dans ton IA et redemande simplement : <em>"Reformate ta réponse précédente en JSON strict, sans aucune citation ni texte autour, exactement selon le format demandé."</em>
                </div>
            `;

        } else {

            reportEl.innerHTML = `<div class="emptyState">❌ JSON invalide : ${err.message}</div>`;

        }

        return;

    }

    /* Import complet : jour et moment des idées, réservations. Sans ces champs, rien ne change. */
    const complet = normaliserImportComplet(data);
    reservationsAImporter = complet.reservations;

    const idees = complet.idees;
    const valides = idees.filter(i => i.titre);

    ideesAImporter = valides.map(i => {

        const liens = (i.liens || i.urls || []).map(l => typeof l === "string" ? { nom: null, url: l } : l);
        const dejaPresent = liens.some(l => l.url === urlArticleSource);

        return {
            ...i,
            urls: (urlArticleSource && !dejaPresent) ? [...liens, { nom: "Article source", url: urlArticleSource }] : liens,
            selectionne: true
        };

    });

    renderRapportImport();

}

function renderRapportImport() {

    const reportEl = document.getElementById("voyageImportReport");

    const nbSelectionnees = ideesAImporter.filter(i => i.selectionne).length;

    // Calcule la distance pour chaque idée une fois, réutilisée pour le tri
    const voyage = getEnvies().find(e => e.id === voyageIdActuel);

    ideesAImporter.forEach(idee => {

        const latitudeIA = parseFloat(idee.latitude);
        const longitudeIA = parseFloat(idee.longitude);

        if (voyage?.lieu?.latitude && !isNaN(latitudeIA) && !isNaN(longitudeIA)) {

            idee._distance = calculerDistanceKm(
                voyage.lieu.latitude, voyage.lieu.longitude,
                latitudeIA, longitudeIA
            );

        } else {

            idee._distance = null;

        }

    });

    let html = `<div class="containerStatutBox">
        <div class="containerStatutLabel">📊 ${nbSelectionnees} idée${nbSelectionnees > 1 ? "s" : ""} sélectionnée${nbSelectionnees > 1 ? "s" : ""} sur ${ideesAImporter.length}</div>
    </div>`;

    html += `
        <div class="itemTypeToggle" style="margin-bottom:10px;">
            <button type="button" class="itemTypeChip triRapportChip ${modeTriRapport === "pertinence" ? "active" : ""}" data-tri="pertinence">Pertinence</button>
            <button type="button" class="itemTypeChip triRapportChip ${modeTriRapport === "distance" ? "active" : ""}" data-tri="distance">📏 Distance</button>
            <button type="button" class="itemTypeChip triRapportChip ${modeTriRapport === "categorie" ? "active" : ""}" data-tri="categorie">🏷️ Par catégorie</button>
        </div>
    `;

    html += `
        <div style="display:flex;gap:8px;margin-bottom:14px;">
            <button id="toutSelectionnerButton" class="secondaryButton" style="flex:1;">Tout cocher</button>
            <button id="toutDeselectionnerButton" class="secondaryButton" style="flex:1;">Tout décocher</button>
        </div>
    `;

    const indexOriginal = new Map(ideesAImporter.map((idee, i) => [idee, i]));

    function renderCarteIdee(idee) {

        const index = indexOriginal.get(idee);

        const destination = document.getElementById("voyageImportDestination").value.trim();
        const dates = document.getElementById("voyageImportDates").value.trim();

        const rechercheTexte = `${idee.titre} ${idee.lieu || destination} ${dates}`.trim();
        const recherche = encodeURIComponent(rechercheTexte);

        const estRando = (idee.categorie || "").toLowerCase().includes("randon");
        const estLogement = (idee.categorie || "").toLowerCase().includes("logement");

        let liensHtml = `
            <a href="https://www.google.com/search?q=${recherche}" target="_blank" style="font-size:12px;color:var(--color-primary-dark);text-decoration:none;">🔍 Google</a>
            <a href="https://www.tripadvisor.fr/Search?q=${encodeURIComponent(idee.titre + " " + (idee.lieu || destination))}" target="_blank" style="font-size:12px;color:var(--color-primary-dark);text-decoration:none;">🔍 TripAdvisor</a>
        `;

        if (estRando) {
            const rechercheRando = encodeURIComponent(`${idee.titre} ${idee.lieu || destination}`);
            liensHtml += `<a href="https://www.visorando.com/rechercher.php?q=${rechercheRando}" target="_blank" style="font-size:12px;color:var(--color-primary-dark);text-decoration:none;">🥾 Visorando</a>`;
        }

        if (idee.lieu) {
            const rechercheMeteo = encodeURIComponent(idee.lieu);
            liensHtml += `<a href="https://www.windy.com/?${rechercheMeteo}" target="_blank" style="font-size:12px;color:var(--color-primary-dark);text-decoration:none;">🌤️ Météo</a>`;
        }

        if (estLogement) {
            const rechercheBooking = encodeURIComponent(idee.lieu || destination);
            liensHtml += `<a href="https://www.booking.com/searchresults.html?ss=${rechercheBooking}" target="_blank" style="font-size:12px;color:var(--color-primary-dark);text-decoration:none;">🏨 Booking</a>`;
        }

        const distanceLabel = idee._distance !== null ? ` · 📏 ${idee._distance.toFixed(1)} km de la base` : "";

        return `
            <div class="templateRow" style="align-items:flex-start;">
                <label style="display:flex;align-items:flex-start;gap:10px;flex:1;cursor:pointer;">
                    <input type="checkbox" class="ideeCheckbox" data-index="${index}" ${idee.selectionne ? "checked" : ""} style="width:20px;height:20px;margin-top:2px;flex-shrink:0;">
                    <span>
                        <div class="templateRowNom">${idee.titre}</div>
                        <small style="color:var(--color-text-light);">${idee.categorie || ""}${idee.description ? ` · ${idee.description}` : ""}${distanceLabel}</small>
                                               ${(idee.urls?.length > 0 || idee.url) ? `
                            <div style="margin-top:4px;display:flex;flex-direction:column;gap:2px;">
                                ${(idee.urls || idee.liens || []).map(lien => {

                                    const url = typeof lien === "string" ? lien : lien.url;
                                    const nom = typeof lien === "string" ? null : lien.nom;
                                    const label = nom || (url.toLowerCase().includes(".pdf") ? "📄 Document PDF" : "🔗 Lien suggéré");

                                    return `<a href="${url}" target="_blank" style="font-size:12px;color:var(--color-primary);text-decoration:underline;display:block;">${label}</a>`;

                                }).join("")}
                                ${idee.url ? `<a href="${idee.url}" target="_blank" style="font-size:12px;color:var(--color-primary);text-decoration:underline;">🔗 Lien suggéré par l'IA</a>` : ""}
                            </div>
                        ` : ""}

                        <div style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap;">${liensHtml}</div>
                    </span>
                </label>
            </div>
        `;

    }

    if (modeTriRapport === "pertinence") {

        ideesAImporter.forEach(idee => {
            html += renderCarteIdee(idee);
        });

    } else if (modeTriRapport === "distance") {

        const triees = [...ideesAImporter].sort((a, b) => {
            if (a._distance === null) return 1;
            if (b._distance === null) return -1;
            return a._distance - b._distance;
        });

        triees.forEach(idee => {
            html += renderCarteIdee(idee);
        });

      } else if (modeTriRapport === "categorie") {

        const groupes = {};

        ideesAImporter.forEach(idee => {

            const cle = idee.categorie || "Autre";
            groupes[cle] ??= [];
            groupes[cle].push(idee);

        });

        Object.keys(groupes).sort().forEach(categorie => {

            groupes[categorie].sort((a, b) => {
                if (a._distance === null) return 1;
                if (b._distance === null) return -1;
                return a._distance - b._distance;
            });

            const estReplie = categoriesRepliees.has(categorie);
            const nbSelectionneesGroupe = groupes[categorie].filter(i => i.selectionne).length;

            html += `
                <button type="button" class="accordionHeader categorieRepliButton" data-categorie="${categorie}" style="margin-top:12px;">
                    <span>${categorie} <small class="groupProgress">(${nbSelectionneesGroupe}/${groupes[categorie].length})</small></span>
                    <span class="accordionIcon">${estReplie ? "▸" : "▾"}</span>
                </button>
                <div class="categorieRepliContent" data-categorie-content="${categorie}" style="${estReplie ? "display:none;" : ""}">
            `;

            groupes[categorie].forEach(idee => {
                html += renderCarteIdee(idee);
            });

            html += `</div>`;

        });

    }


    if (reservationsAImporter.length > 0) {
        html = `<div class="emptyState" style="text-align:left;margin-bottom:12px;">🛏️ ${reservationsAImporter.length} réservation${reservationsAImporter.length > 1 ? "s" : ""} ser${reservationsAImporter.length > 1 ? "ont" : "a"} aussi ajoutée${reservationsAImporter.length > 1 ? "s" : ""} : ${reservationsAImporter.map(r => (r.nom || r.type).replace(/[<>&"]/g, "")).join(", ")}.</div>` + html;
    }

    if (ideesAImporter.length > 0 || reservationsAImporter.length > 0) {
        html += `<button id="confirmVoyageImportButton" class="primaryButton" style="width:100%;margin-top:14px;">✅ Importer${reservationsAImporter.length ? " (idées et réservations)" : " les idées sélectionnées"}</button>`;
    }

    reportEl.innerHTML = html;

    reportEl.querySelectorAll(".triRapportChip").forEach(chip => {

        chip.addEventListener("click", () => {
            modeTriRapport = chip.dataset.tri;
            renderRapportImport();
        });

    });
    reportEl.querySelectorAll(".categorieRepliButton").forEach(btn => {

        btn.addEventListener("click", () => {

            const categorie = btn.dataset.categorie;
            const content = reportEl.querySelector(`[data-categorie-content="${categorie}"]`);

            if (categoriesRepliees.has(categorie)) {
                categoriesRepliees.delete(categorie);
                content.style.display = "";
                btn.querySelector(".accordionIcon").textContent = "▾";
            } else {
                categoriesRepliees.add(categorie);
                content.style.display = "none";
                btn.querySelector(".accordionIcon").textContent = "▸";
            }

        });

    });

    reportEl.querySelectorAll(".ideeCheckbox").forEach(checkbox => {

        checkbox.addEventListener("change", (event) => {

            const index = parseInt(event.target.dataset.index, 10);
            ideesAImporter[index].selectionne = event.target.checked;

            const label = reportEl.querySelectorAll(".containerStatutLabel")[0];
            const nb = ideesAImporter.filter(i => i.selectionne).length;
            label.textContent = `📊 ${nb} idée${nb > 1 ? "s" : ""} sélectionnée${nb > 1 ? "s" : ""} sur ${ideesAImporter.length}`;

        });

    });

    document.getElementById("toutSelectionnerButton")?.addEventListener("click", () => {
        ideesAImporter.forEach(i => i.selectionne = true);
        renderRapportImport();
    });

    document.getElementById("toutDeselectionnerButton")?.addEventListener("click", () => {
        ideesAImporter.forEach(i => i.selectionne = false);
        renderRapportImport();
    });

    document.getElementById("confirmVoyageImportButton")?.addEventListener("click", confirmerImportVoyage);

}


async function geocoderAvecReplis(texteLieu) {

    const segments = texteLieu.split(",").map(s => s.trim()).filter(Boolean);

    for (let i = 0; i < segments.length; i++) {

        const requete = segments.slice(i).join(", ");

        try {

            const resultats = await searchLocation(requete);

            if (resultats.length > 0) {
                return resultats[0];
            }

        } catch {}

        if (i < segments.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 1100));
        }

    }

    return null;

}

async function confirmerImportVoyage() {

    const reportEl = document.getElementById("voyageImportReport");
    const selection = ideesAImporter.filter(i => i.selectionne);

    if (selection.length === 0 && reservationsAImporter.length === 0) {
        showToast("Aucune idée sélectionnée");
        return;
    }

    reportEl.innerHTML = `<div class="emptyState">📍 Import en cours...</div>`;

    for (const idee of selection) {

        let lieu = null;

        const latitudeIA = parseFloat(idee.latitude);
        const longitudeIA = parseFloat(idee.longitude);

        const coordonneesIAValides =
            !isNaN(latitudeIA) && !isNaN(longitudeIA) &&
            Math.abs(latitudeIA) <= 90 && Math.abs(longitudeIA) <= 180;

        if (coordonneesIAValides) {

            lieu = {
                nom: idee.lieu || "",
                adresse: idee.lieu || "",
                latitude: latitudeIA,
                longitude: longitudeIA
            };

        } else if (idee.lieu) {

                        const resultat = await geocoderAvecReplis(idee.lieu);

            lieu = resultat
                ? { nom: resultat.display_name, adresse: resultat.display_name, latitude: parseFloat(resultat.lat), longitude: parseFloat(resultat.lon) }
                : { nom: idee.lieu, adresse: idee.lieu, latitude: null, longitude: null };

        }

        let photos = [];

        if (idee.photo) {

            const photoTelechargee = await telechargerPhotoDepuisUrl(idee.photo);

            if (photoTelechargee) {
                photos = [photoTelechargee];
            } else {
                idee.urls = [...(idee.urls || []), { nom: "🖼️ Photo suggérée par l'IA", url: idee.photo }];
            }

        }

        creerEnvieDansVoyage(voyageIdActuel, {
            titre: idee.titre,
            categorieId: trouverCategorieId(idee.categorie),
            description: idee.description || "",
            lieu,
            photos,
            urls: idee.urls || [],
            url: idee.url || "",
            pdf: idee.pdf || "",
            date: idee.jour ? { type: "single", start: idee.jour, end: null } : null,
            moment: idee.moment || null
        });


        if (!coordonneesIAValides && idee.lieu) {
            await new Promise(resolve => setTimeout(resolve, 1100));
        }

    }

    /* Réservations : ajoutées au voyage, sans doublon (même type, même nom, même date). */
    let nbReservations = 0;
    if (reservationsAImporter.length) {
        const actuels = getEnvies().find(e => e.id === voyageIdActuel)?.billets || [];
        const nouveaux = construireBillets(reservationsAImporter, actuels);
        nbReservations = nouveaux.length;
        if (nbReservations) updateEnvieBillets(voyageIdActuel, [...actuels, ...nouveaux]);
        reservationsAImporter = [];
    }

    showToast([
        selection.length ? `✓ ${selection.length} idée${selection.length > 1 ? "s" : ""} importée${selection.length > 1 ? "s" : ""}` : "",
        nbReservations ? `${nbReservations} réservation${nbReservations > 1 ? "s" : ""}` : ""
    ].filter(Boolean).join(" · ") || "Rien de nouveau à importer");

    ideesAImporter = [];

    closeVoyageImport();

}


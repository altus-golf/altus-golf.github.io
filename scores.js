/* =========================================================
   Scores des exos (lien entre les jeux de putting et le site Altus)

   exos-points.js est repris TEL QUEL de l'appli d'entraînement : il
   appelle des fonctions qui, là-bas, sont dans scores.js / app.js.
   On les recrée ici, version Altus :
     - les scores restent dans ce téléphone (préfixe altus-scores-v1:) ;
     - après chaque exo, le bilan du joueur est recalculé et envoyé
       au groupe (apresUnExo, app.js).
   ========================================================= */

"use strict";

const PREFIXE_SCORES = "altus-scores-v1:";

// Unité de chaque score : remplie par exos-altus.js (ITEMS_ALTUS)
const UNITES_SCORE = {};

// Exos où le plus petit score est le meilleur (aucun en putting, gardé pour exos-points.js)
const SCORES_PLUS_BAS_MIEUX = new Set(["couloir-precision-fers", "neuf-trajectoires"]);

// Score le plus haut possible (pour les joueurs fictifs de la démo)
function scoreMaxi(id) { return (itemDe(id) || { max: 20 }).max; }

function meilleurScore(idFiche, valeurs) {
  return SCORES_PLUS_BAS_MIEUX.has(idFiche) ? Math.min(...valeurs) : Math.max(...valeurs);
}
function meilleurQue(idFiche, nouveau, ancien) {
  return SCORES_PLUS_BAS_MIEUX.has(idFiche) ? nouveau < ancien : nouveau > ancien;
}

// { idFiche: [{ t, d, v }] }
function lireScores() {
  const s = lireStockage("scores", {}, PREFIXE_SCORES);
  return s && typeof s === "object" ? s : {};
}

function texteScore(idFiche, valeur) {
  valeur = String(valeur).replace(".", ",");   // 72,5 (à la française)
  const unite = UNITES_SCORE[idFiche] || "";
  if (unite.startsWith("/")) return `${valeur} ${unite}`;
  if (unite === "%") return `${valeur} %`;
  return unite ? `${valeur} ${unite}` : String(valeur);
}

function resumeScores(liste, idFiche) {
  if (!liste || liste.length === 0) return null;
  return { dernier: liste[liste.length - 1], record: meilleurScore(idFiche, liste.map((s) => s.v)), nombre: liste.length };
}

/* ---------- 📅 Date du score (Version 2, étape 4, 18/12/2026) ----------
   Pour les scores notés sur la fiche papier puis tapés plus tard : le joueur choisit
   « Aujourd'hui », « Hier » ou un autre jour. Jamais dans le futur, jamais plus de
   JOURS_SCORE_MAX jours en arrière. Le choix est gardé le temps de la visite seulement
   (rechargé = retour à aujourd'hui), et il est affiché en couleur sur chaque exo. */
const JOURS_SCORE_MAX = 14;
let jourDuScore = null;           // null = aujourd'hui, sinon « AAAA-MM-JJ »

// La date à donner au prochain score (toujours valide)
function dateDuScore() {
  const aujourdhui = dateEnTexte(new Date());
  const min = dateEnTexte(ajouterJours(new Date(), -JOURS_SCORE_MAX));
  return jourDuScore && jourDuScore >= min && jourDuScore < aujourdhui ? jourDuScore : aujourdhui;
}
const scoreDAujourdhui = () => dateDuScore() === dateEnTexte(new Date());
// « mercredi 16 décembre »
const texteJourScore = (d) => texteEnDate(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

// Le petit choix en haut de chaque exo
function choixJourScore() {
  const aujourdhui = dateEnTexte(new Date());
  const hier = dateEnTexte(ajouterJours(new Date(), -1));
  const d = dateDuScore();
  const autre = d !== aujourdhui && d !== hier;
  return `<details class="jour-score ${d !== aujourdhui ? "jour-score-passe" : ""}">
    <summary>📅 ${d === aujourdhui ? "Joué aujourd'hui" : `Score rangé au <strong>${echapper(texteJourScore(d))}</strong>`} <small>· changer</small></summary>
    <p class="petit">Quand as-tu fait cet exo ? (pour un score noté sur la fiche papier)</p>
    <div class="filtres choix-jour-score">
      <button type="button" class="filtre ${d === aujourdhui ? "actif" : ""}" data-a="jour-score" data-j="${aujourdhui}">Aujourd'hui</button>
      <button type="button" class="filtre ${d === hier ? "actif" : ""}" data-a="jour-score" data-j="${hier}">Hier</button>
      <label class="filtre ${autre ? "actif" : ""}">Autre jour <input type="date" class="jour-score-date" value="${autre ? d : ""}" min="${dateEnTexte(ajouterJours(new Date(), -JOURS_SCORE_MAX))}" max="${aujourdhui}" aria-label="Autre jour"></label>
    </div>
    <p class="petit">Jamais dans le futur, au plus ${JOURS_SCORE_MAX} jours en arrière. Le Pelz va dans la semaine de ce jour-là.</p>
  </details>`;
}
function changerJourScore(d) {
  jourDuScore = d && d !== dateEnTexte(new Date()) ? d : null;
  const garde = dateDuScore();
  if (jourDuScore && garde !== jourDuScore) { jourDuScore = null; afficherMessage(`Choisis un jour entre aujourd'hui et il y a ${JOURS_SCORE_MAX} jours.`); }
  afficherVue();   // app.js : tous les exos affichent la nouvelle date
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-a='jour-score']");
  if (b) changerJourScore(b.dataset.j);
});
document.addEventListener("change", (e) => {
  if (e.target.classList && e.target.classList.contains("jour-score-date")) changerJourScore(e.target.value);
});

// Ajoute un score (id = un des ITEMS_ALTUS, exos-altus.js), sans rien d'autre
function enregistrerScoreSansSuite(id, valeur) {
  const scores = lireScores();
  const liste = Array.isArray(scores[id]) ? scores[id] : [];
  liste.push({ t: Date.now(), d: dateDuScore(), v: valeur });
  scores[id] = liste;
  ecrireStockage("scores", scores, PREFIXE_SCORES);
}

// Appelé par exos-points.js à la fin d'un exo noté. Le score « façon Altus »
// (Trèfle sur 16, Leap Frog en balles, Snail sur 8, Start Line par distance) remplace le sien.
function enregistrerScore(idFiche, valeur) {
  const scores = scoreAltusEnAttente || [[idFiche, valeur]];
  scores.forEach(([id, v]) => enregistrerScoreSansSuite(id, v));
  apresUnExo(idFiche);   // app.js
}

// Appelé par exos-points.js quand on ferme ou abandonne un exo : on redessine la page
function rafraichirCaseScore() { afficherVue(); }

// Exo sans score (Snail) terminé : il compte quand même comme exo joué
function envoyerScores() { apresUnExo(null); }

// Utilisés par exos-points.js pour le Snail dans l'appli d'origine (pas de programme ici)
const programmeCourant = [];
function lireJournee() { return { faits: [] }; }
function basculerFait() {}

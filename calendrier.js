/* =========================================================
   🗓️ Calendrier (21/11/2026, demandé par le coach) : structure prête, à remplir.
   - Coach : onglet 🗓️ Calendrier (ONGLETS_COACH, coach.js) pour créer / modifier /
     supprimer un événement.
   - Joueur : liste « À venir » (les événements qui le concernent), en lecture seule,
     en bas de l'onglet 🎯 Séance (pas de 7e onglet).
   - En ligne : groupes/ALTUS/calendrier/<id>, écrit par les coachs, lu par les membres
     du groupe (pas confidentiel). Lu avec le groupe (lireGroupe, base.js → groupeDonnees.calendrier).
   - Un événement = { id, type, titre, debut, fin, lieu, joueurs ("tous" ou liste de prénoms),
     note, competition { format, tours, niveau }, resultats { prénom: { tours: [scores], place, note } } }.
     Les résultats seront saisis plus tard (vides pour l'instant).
   - evenementsEntre(debut, fin) : réutilisable plus tard pour le rapport hebdomadaire
     par mail (« semaine prochaine »).
   ========================================================= */

// Types d'événements : nom affiché + couleur de la pastille (le mot est toujours écrit à côté)
const TYPES_EVENEMENTS = [
  { id: "competition", nom: "Compétition", couleur: "#D65B49" },
  { id: "stage", nom: "Stage / voyage", couleur: "#2F7D8C" },
  { id: "scolaire", nom: "Scolaire / examens", couleur: "#B07A12" },
  { id: "tests", nom: "Tests", couleur: "#6A4C9C" },
  { id: "autre", nom: "Autre", couleur: "#7A8396" },
];
const FORMATS_COMPETITION = ["stroke play", "match play"];
const NIVEAUX_COMPETITION = ["club", "régional", "national", "international"];
const JOURS_A_VENIR = 30;          // « dans X jours » pour les 30 prochains jours

let calBrouillon = null;           // coach : événement en cours de saisie
let messageCalendrier = "";

/* ---------- Données ---------- */
const typeEvenement = (id) => TYPES_EVENEMENTS.find((t) => t.id === id) || TYPES_EVENEMENTS[TYPES_EVENEMENTS.length - 1];
const texteCourt = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
function normaliserEvenement(e) {
  if (!e || typeof e !== "object") return null;
  const titre = texteCourt(e.titre, 80);
  if (!titre || !jourValide(e.debut) || typeof e.id !== "string" || !e.id || e.id.length > 40) return null;
  const fin = jourValide(e.fin) && e.fin >= e.debut ? e.fin : e.debut;
  const joueurs = e.joueurs === "tous" ? "tous"
    : (Array.isArray(e.joueurs) ? e.joueurs : []).filter((p) => typeof p === "string" && p.trim()).map((p) => p.trim().slice(0, 30)).slice(0, 40);
  const type = typeEvenement(e.type).id;
  const c = e.competition && typeof e.competition === "object" ? e.competition : {};
  const resultats = {};
  Object.entries(e.resultats && typeof e.resultats === "object" ? e.resultats : {}).slice(0, 40).forEach(([p, r]) => {
    if (!r || typeof r !== "object" || p.length > 30) return;
    resultats[p] = {
      tours: (Array.isArray(r.tours) ? r.tours : []).filter((s) => Number.isInteger(s) && s > 0 && s < 200).slice(0, 10),
      place: Number.isInteger(r.place) && r.place > 0 && r.place < 1000 ? r.place : null,
      note: texteCourt(r.note, 200),
    };
  });
  return {
    id: e.id, type, titre, debut: e.debut, fin, lieu: texteCourt(e.lieu, 80),
    joueurs: joueurs === "tous" || joueurs.length ? joueurs : "tous",
    note: texteCourt(e.note, 300),
    competition: type === "competition" ? {
      format: FORMATS_COMPETITION.includes(c.format) ? c.format : "",
      tours: Number.isInteger(c.tours) && c.tours >= 1 && c.tours <= 10 ? c.tours : null,
      niveau: NIVEAUX_COMPETITION.includes(c.niveau) ? c.niveau : "",
      par: Number.isInteger(c.par) && c.par >= 54 && c.par <= 80 ? c.par : null,   // étape 5 : par du parcours (facultatif)
    } : null,
    resultats,
  };
}
const trierEvenements = (l) => l.sort((a, b) => a.debut.localeCompare(b.debut) || a.titre.localeCompare(b.titre, "fr"));
// Événements qui touchent la période [debut, fin] (dates « AAAA-MM-JJ »), dans l'ordre.
// Réutilisable (rapport hebdomadaire par mail : evenementsEntre(lundi prochain, dimanche prochain)).
function evenementsEntre(debut, fin, liste = (groupeDonnees && groupeDonnees.calendrier) || []) {
  return trierEvenements(liste.filter((e) => e.debut <= fin && e.fin >= debut));
}
const concerne = (e, prenom) => e.joueurs === "tous" || e.joueurs.some((p) => slugPrenom(p) === slugPrenom(prenom));   // classeur.js
function datesEvenement(e) {
  if (e.debut === e.fin) return dateLisible(e.debut);
  return `du ${dateLisible(e.debut)} au ${dateLisible(e.fin)}`;
}
// « aujourd'hui », « demain », « dans 5 jours », « en cours » (30 prochains jours seulement)
function bientot(e) {
  const auj = dateEnTexte(new Date());
  if (e.debut <= auj && e.fin >= auj) return e.debut === e.fin ? "aujourd'hui" : "en cours";
  const jours = Math.round((texteEnDate(e.debut) - texteEnDate(auj)) / 864e5);
  if (jours === 1) return "demain";
  return jours > 0 && jours <= JOURS_A_VENIR ? `dans ${jours} jours` : "";
}
const nomMois = (d) => { const t = texteEnDate(d).toLocaleDateString("fr-FR", { month: "long", year: "numeric" }); return t.charAt(0).toUpperCase() + t.slice(1); };
const pastilleType = (e) => { const t = typeEvenement(e.type); return `<span class="pastille-type" style="--couleur-type:${t.couleur}">${echapper(t.nom)}</span>`; };

/* ---------- Lecture / écriture en ligne ---------- */
// Mode démo : 4 événements fictifs créés la première fois (appelé par lireGroupe, base.js)
function calendrierDemo(db) {
  if (!db.calendrier) {
    const dans = (n) => dateEnTexte(ajouterJours(new Date(), n));
    db.calendrier = [
      { id: "demo-c1", type: "scolaire", titre: "Bac blanc (démo)", debut: dans(5), fin: dans(7), lieu: "Lycée", joueurs: "tous", note: "Pas d'entraînement le matin." },
      { id: "demo-c2", type: "competition", titre: "Grand Prix jeunes (démo)", debut: dans(9), fin: dans(10), lieu: "Golf du club", joueurs: ["Emma", "Lucas", "Hugo"], note: "",
        competition: { format: "stroke play", tours: 2, niveau: "régional" }, resultats: {} },
      { id: "demo-c3", type: "stage", titre: "Stage d'hiver (démo)", debut: dans(25), fin: dans(29), lieu: "", joueurs: "tous", note: "Valise : tenue de pluie." },
      { id: "demo-c4", type: "tests", titre: "Tests physiques (démo)", debut: dans(45), fin: dans(45), lieu: "Salle", joueurs: "tous", note: "" },
      { id: "demo-c5", type: "competition", titre: "Open d'automne (démo)", debut: dans(-30), fin: dans(-29), lieu: "Golf voisin", joueurs: "tous", note: "",
        competition: { format: "stroke play", tours: 2, niveau: "régional", par: 72 },
        resultats: { Emma: { tours: [74, 71], place: 2, note: "" }, Lucas: { tours: [79, 77], place: 9, note: "" }, Hugo: { tours: [76, 73], place: 5, note: "" } } },
      { id: "demo-c6", type: "competition", titre: "Trophée d'hiver (démo)", debut: dans(-6), fin: dans(-5), lieu: "Golf du club", joueurs: "tous", note: "",
        competition: { format: "stroke play", tours: 2, niveau: "club", par: 71 }, resultats: {} },
    ];
    ecrireStockage("demo", db);
  }
  return trierEvenements(db.calendrier.map(normaliserEvenement).filter(Boolean));
}
async function ecrireEvenement(e) {
  const doc = { ...e, maj: dateEnTexte(new Date()) };
  if (!doc.competition) delete doc.competition;   // Firestore n'aime pas les valeurs « undefined » ; null inutile
  if (modeDemo()) {
    const db = baseDemo();
    db.calendrier = (db.calendrier || []).filter((x) => x.id !== e.id).concat([doc]);
    ecrireStockage("demo", db);
  } else {
    try { await groupeCoach(codeCoach()).collection("calendrier").doc(e.id).set(doc); }
    catch (err) { return "Enregistrement refusé : vérifie que le bloc « calendrier » a bien été ajouté aux règles Firestore."; }
  }
  groupeDonnees.calendrier = trierEvenements((groupeDonnees.calendrier || []).filter((x) => x.id !== e.id).concat([e]));
  return "";
}
async function effacerEvenement(id) {
  if (modeDemo()) { const db = baseDemo(); db.calendrier = (db.calendrier || []).filter((x) => x.id !== id); ecrireStockage("demo", db); }
  else {
    try { await groupeCoach(codeCoach()).collection("calendrier").doc(id).delete(); }
    catch (err) { return "Suppression refusée (connexion coach ?)."; }
  }
  groupeDonnees.calendrier = (groupeDonnees.calendrier || []).filter((x) => x.id !== id);
  return "";
}

/* ---------- Joueur : « À venir » en bas de la Séance ---------- */
function listeParMois(evenements, avecActions) {
  let mois = "";
  return evenements.map((e) => {
    const m = nomMois(e.debut);
    const titreMois = m !== mois ? `<h3 class="cal-mois">${echapper(m)}</h3>` : "";
    mois = m;
    const b = bientot(e);
    const c = e.competition;
    const details = [datesEvenement(e), e.lieu, c && c.format, c && c.tours ? `${c.tours} tour${c.tours > 1 ? "s" : ""}` : "", c && c.par ? `par ${c.par}` : "", c && c.niveau].filter(Boolean).map(echapper).join(" · ");
    return `${titreMois}<div class="cal-evenement">
      <div class="cal-tete">${pastilleType(e)}${b ? `<span class="cal-bientot">${echapper(b)}</span>` : ""}</div>
      <strong class="cal-titre">${echapper(e.titre)}</strong>
      <span class="petit">${details}</span>
      ${e.note ? `<span class="cal-note">${echapper(e.note)}</span>` : ""}
      ${avecActions && e.type === "competition" && Object.keys(e.resultats).length ? `<span class="petit cal-podium">🏆 ${Object.entries(e.resultats)
        .sort(([, a], [, b]) => (a.place || 999) - (b.place || 999)).slice(0, 6)
        .map(([p, r]) => `${echapper(p)} ${r.place ? `${r.place}${r.place === 1 ? "er" : "e"}` : echapper(r.note) || (r.tours.length ? `${totalResultat(r)}` : "")}`).join(" · ")}</span>` : ""}
      ${avecActions ? `<span class="petit">👥 ${e.joueurs === "tous" ? "Tout le groupe" : echapper(e.joueurs.join(", "))}</span>
        <div class="cal-actions">${e.type === "competition" && e.debut <= dateEnTexte(new Date()) ? `<button type="button" class="bouton principal" data-a="cal-resultats" data-id="${echapper(e.id)}">🏆 Résultats${Object.keys(e.resultats).length ? ` (${Object.keys(e.resultats).length})` : ""}</button>` : ""}
        <button type="button" class="bouton" data-a="cal-modifier" data-id="${echapper(e.id)}">✏️ Modifier</button>
        <button type="button" class="bouton danger" data-a="cal-effacer" data-id="${echapper(e.id)}">🗑 Supprimer</button></div>` : ""}
    </div>`;
  }).join("");
}
function blocAVenir() {
  const m = moi();
  if (!m || !groupeDonnees) return "";
  const auj = dateEnTexte(new Date());
  const l = (groupeDonnees.calendrier || []).filter((e) => e.fin >= auj && concerne(e, m.prenom));
  return `<section class="bloc pr-bloc bloc-calendrier">
    <h2 class="bloc-titre">🗓️ À venir</h2>
    ${l.length ? listeParMois(trierEvenements(l), false) : `<p class="petit">Aucun événement pour l'instant.</p>`}
  </section>`;
}

// Formulaire commun « Nouvel événement » (🗓️ Calendrier) / « Nouvelle compétition » (🏆 Compétitions)
function blocResultatsASaisir(passes) {
  const l = passes.filter((e) => e.type === "competition" && !Object.keys(e.resultats).length && e.fin >= dateEnTexte(ajouterJours(new Date(), -JOURS_RESULTATS_A_SAISIR)));
  return `${l.length ? `<section class="bloc pr-bloc bloc-commentaires"><h2 class="bloc-titre">🏆 Résultats à saisir</h2>
      <ul class="liste-commentaires">${l.map((e) => `<li><strong>${echapper(e.titre)}</strong><span>${echapper(datesEvenement(e))}
        <button type="button" class="lien-bouton" data-a="cal-resultats" data-id="${echapper(e.id)}">Saisir les résultats</button></span></li>`).join("")}</ul></section>` : ""}
    ${messageResultats ? `<p class="bloc-info">${echapper(messageResultats)}</p>` : ""}`;
}
function formulaireEvenement(prenoms, competitionSeule) {
  const b = calBrouillon;
  const option = (v, choisi, texte = v) => `<option value="${echapper(v)}" ${v === choisi ? "selected" : ""}>${echapper(texte)}</option>`;
  return `<section class="bloc pr-bloc">
      <h2 class="bloc-titre">${b.id ? (competitionSeule ? "✏️ Modifier la compétition" : "✏️ Modifier l'événement") : competitionSeule ? "➕ Nouvelle compétition" : "➕ Nouvel événement"}</h2>
      <div class="prepa-saisie cal-saisie">
        ${competitionSeule ? "" : `<label class="prepa-champ"><span>Type</span><select id="cal-type" class="prepa-select">${TYPES_EVENEMENTS.map((t) => option(t.id, b.type, t.nom)).join("")}</select></label>`}
        <label class="prepa-champ"><span>Début</span><input id="cal-debut" type="date" value="${echapper(b.debut)}"></label>
        <label class="prepa-champ"><span>Fin</span><input id="cal-fin" type="date" value="${echapper(b.fin)}"></label>
      </div>
      <label class="prepa-champ prepa-champ-large"><span>Titre</span><input id="cal-titre" maxlength="80" value="${echapper(b.titre)}" placeholder="ex. Grand Prix de…"></label>
      <label class="prepa-champ prepa-champ-large"><span>Lieu</span><input id="cal-lieu" maxlength="80" value="${echapper(b.lieu)}"></label>
      ${b.type === "competition" ? `<div class="prepa-saisie cal-saisie">
        <label class="prepa-champ"><span>Format</span><select id="cal-format" class="prepa-select">${FORMATS_COMPETITION.map((f) => option(f, b.format)).join("")}</select></label>
        <label class="prepa-champ"><span>Nombre de tours</span><input id="cal-tours" inputmode="numeric" maxlength="2" value="${echapper(String(b.tours ?? ""))}"></label>
        <label class="prepa-champ"><span>Niveau</span><select id="cal-niveau" class="prepa-select">${option("", b.niveau, "—")}${NIVEAUX_COMPETITION.map((n) => option(n, b.niveau)).join("")}</select></label>
        <label class="prepa-champ"><span>Par du parcours</span><input id="cal-par" inputmode="numeric" maxlength="2" value="${echapper(String(b.par ?? ""))}" placeholder="ex. 72"></label>
      </div>` : ""}
      <fieldset class="cal-joueurs"><legend>Joueurs concernés</legend>
        <label class="cal-case"><input type="checkbox" id="cal-tous" ${b.tous ? "checked" : ""}> Tout le groupe</label>
        ${b.tous ? "" : prenoms.map((p, i) => `<label class="cal-case"><input type="checkbox" class="cal-joueur" data-prenom="${echapper(p)}" id="cal-j-${i}" ${b.joueurs.includes(p) ? "checked" : ""}> ${echapper(p)}</label>`).join("")}
      </fieldset>
      <label class="prepa-champ prepa-champ-large"><span>Note</span><textarea id="cal-note" rows="2" maxlength="300" class="forme-commentaire">${echapper(b.note)}</textarea></label>
      ${messageCalendrier ? `<p class="${messageCalendrier.startsWith("✅") ? "bloc-info" : "erreur"}">${echapper(messageCalendrier)}</p>` : ""}
      <div class="cal-actions"><button type="button" class="bouton principal" data-a="cal-enregistrer">${b.id ? "Enregistrer les modifications" : competitionSeule ? "Ajouter la compétition" : "Ajouter au calendrier"}</button>
        ${b.id ? `<button type="button" class="bouton" data-a="cal-nouveau">Annuler</button>` : ""}</div>
    </section>`;
}

/* ---------- Coach : onglet 🗓️ Calendrier ---------- */
function nouveauBrouillonCal() {
  const auj = dateEnTexte(new Date());
  return { id: null, type: "competition", titre: "", debut: auj, fin: auj, lieu: "", tous: true, joueurs: [], note: "", format: "stroke play", tours: "", niveau: "", par: "" };
}
function vueCoachCalendrier() {
  if (resultatsCal) { const r = blocResultatsCal(); if (r) return r; }
  if (!calBrouillon) calBrouillon = nouveauBrouillonCal();
  const b = calBrouillon;
  const prenoms = [...new Set(joueursForme().map((j) => j.prenom))];   // forme.js
  const auj = dateEnTexte(new Date());
  const tous = trierEvenements([...(groupeDonnees.calendrier || [])]);
  const avenir = tous.filter((e) => e.fin >= auj), passes = tous.filter((e) => e.fin < auj).reverse();
  const option = (v, choisi, texte = v) => `<option value="${echapper(v)}" ${v === choisi ? "selected" : ""}>${echapper(texte)}</option>`;
  return `${blocResultatsASaisir(passes)}
    ${formulaireEvenement(prenoms, false)}
    <section class="bloc pr-bloc bloc-calendrier">
      <h2 class="bloc-titre">🗓️ À venir <small>(${avenir.length})</small></h2>
      ${avenir.length ? listeParMois(avenir, true) : `<p class="petit">Aucun événement pour l'instant.</p>`}
      ${passes.length ? `<details class="pr-categorie"><summary><h3 class="pr-categorie-titre">Passés <small>(${passes.length})</small></h3></summary>${listeParMois(passes, true)}</details>` : ""}
      <p class="petit">Les joueurs voient les événements qui les concernent en bas de leur onglet 🎯 Séance. Résultats d'une compétition : bouton « 🏆 Résultats » dès qu'elle a commencé.</p>
    </section>`;
}
/* ---------- Coach : 📊 Groupe › 🏆 Compétitions (18/12/2026, demande du coach) ----------
   Un endroit à part pour créer les compétitions et suivre leurs résultats. Les données restent
   celles du calendrier (même document) : une compétition créée ici apparaît aussi dans
   🗓️ Calendrier et dans le « À venir » des joueurs concernés. */
function vueCoachCompetitions() {
  if (resultatsCal) { const r = blocResultatsCal(); if (r) return r; }
  // Le formulaire est commun avec le calendrier : ici, toujours une compétition
  if (!calBrouillon || calBrouillon.type !== "competition") calBrouillon = nouveauBrouillonCal();   // type « competition » par défaut
  const prenoms = [...new Set(joueursForme().map((j) => j.prenom))];   // forme.js
  const auj = dateEnTexte(new Date());
  const toutes = trierEvenements((groupeDonnees.calendrier || []).filter((e) => e.type === "competition"));
  const avenir = toutes.filter((e) => e.fin >= auj), passees = toutes.filter((e) => e.fin < auj).reverse();
  const annee = String(new Date().getFullYear());
  const nRes = passees.filter((e) => e.debut.startsWith(annee)).reduce((n, e) => n + Object.keys(e.resultats).length, 0);
  return `<div class="kpis">
      <div class="kpi"><span>À venir</span><strong>${avenir.length}</strong><small>${avenir[0] ? `prochaine : ${echapper(avenir[0].titre)}` : "aucune prévue"}</small></div>
      <div class="kpi"><span>Jouées en ${annee}</span><strong>${passees.filter((e) => e.debut.startsWith(annee)).length}</strong><small>${nRes} résultat${nRes > 1 ? "s" : ""} de joueur saisi${nRes > 1 ? "s" : ""}</small></div>
    </div>
    ${blocResultatsASaisir(passees)}
    ${formulaireEvenement(prenoms, true)}
    <section class="bloc pr-bloc bloc-calendrier">
      <h2 class="bloc-titre">🏆 Compétitions à venir <small>(${avenir.length})</small></h2>
      ${avenir.length ? listeParMois(avenir, true) : `<p class="petit">Aucune compétition prévue.</p>`}
    </section>
    <section class="bloc pr-bloc bloc-calendrier">
      <h2 class="bloc-titre">Compétitions passées <small>(${passees.length})</small></h2>
      ${passees.length ? listeParMois(passees, true) : `<p class="petit">Aucune compétition passée.</p>`}
      <p class="petit">Les compétitions créées ici apparaissent aussi dans Réglages › 🗓️ Calendrier et dans le « À venir » des joueurs concernés.</p>
    </section>`;
}

// Champs du formulaire : on garde ce qui est tapé ; type et « Tout le groupe » redessinent
document.addEventListener("input", (e) => {
  const id = e.target.id || "";
  if (!calBrouillon || !id.startsWith("cal-")) return;
  const champs = { "cal-titre": "titre", "cal-lieu": "lieu", "cal-note": "note", "cal-tours": "tours", "cal-par": "par", "cal-debut": "debut", "cal-fin": "fin" };
  if (champs[id]) calBrouillon[champs[id]] = e.target.value;
});
document.addEventListener("change", (e) => {
  const id = e.target.id || "";
  if (!calBrouillon || !id.startsWith("cal-")) return;
  if (id === "cal-type") { calBrouillon.type = e.target.value; return afficherVue(); }
  if (id === "cal-format") calBrouillon.format = e.target.value;
  if (id === "cal-niveau") calBrouillon.niveau = e.target.value;
  if (id === "cal-tous") { calBrouillon.tous = e.target.checked; return afficherVue(); }
  if (e.target.classList.contains("cal-joueur")) {
    const p = e.target.dataset.prenom;
    calBrouillon.joueurs = e.target.checked ? [...new Set([...calBrouillon.joueurs, p])] : calBrouillon.joueurs.filter((x) => x !== p);
  }
  if (id === "cal-debut" && calBrouillon.fin < calBrouillon.debut) { calBrouillon.fin = calBrouillon.debut; afficherVue(); }
});

async function actionCalendrier(a, bouton) {
  messageCalendrier = "";
  if (a === "cal-resultats" || a === "cal-res-fermer" || a === "cal-res-enregistrer" || a === "cal-res-tour") return actionResultats(a, bouton);
  messageResultats = "";
  if (a === "cal-nouveau") { calBrouillon = nouveauBrouillonCal(); return afficherVue(); }
  if (a === "cal-modifier") {
    const e = (groupeDonnees.calendrier || []).find((x) => x.id === bouton.dataset.id);
    if (!e) return;
    const c = e.competition || {};
    calBrouillon = { id: e.id, type: e.type, titre: e.titre, debut: e.debut, fin: e.fin, lieu: e.lieu, tous: e.joueurs === "tous",
      joueurs: e.joueurs === "tous" ? [] : [...e.joueurs], note: e.note, format: c.format || "stroke play", tours: c.tours ?? "", niveau: c.niveau || "", par: c.par ?? "", resultats: e.resultats };
    afficherVue(); window.scrollTo(0, 0);
    return;
  }
  if (a === "cal-effacer") {
    const e = (groupeDonnees.calendrier || []).find((x) => x.id === bouton.dataset.id);
    if (!e || !(await demanderConfirmation(`Supprimer « ${e.titre} » du calendrier ?`, "Oui, supprimer"))) return;   // base.js
    messageCalendrier = (await effacerEvenement(e.id)) || "✅ Événement supprimé.";
    if (calBrouillon && calBrouillon.id === e.id) calBrouillon = nouveauBrouillonCal();
    return afficherVue();
  }
  if (a === "cal-enregistrer") {
    const b = calBrouillon;
    const tours = String(b.tours ?? "").trim() === "" ? null : Number(b.tours);
    const par = String(b.par ?? "").trim() === "" ? null : Number(b.par);
    if (!b.titre.trim()) messageCalendrier = "Donne un titre à l'événement.";
    else if (!jourValide(b.debut)) messageCalendrier = "Choisis la date de début.";
    else if (b.fin && jourValide(b.fin) && b.fin < b.debut) messageCalendrier = "La fin est avant le début.";
    else if (!b.tous && !b.joueurs.length) messageCalendrier = "Coche au moins un joueur (ou « Tout le groupe »).";
    else if (b.type === "competition" && tours !== null && !(Number.isInteger(tours) && tours >= 1 && tours <= 10)) messageCalendrier = "Nombre de tours : de 1 à 10.";
    else if (b.type === "competition" && par !== null && !(Number.isInteger(par) && par >= 54 && par <= 80)) messageCalendrier = "Par du parcours : entre 54 et 80.";
    if (messageCalendrier) return afficherVue();
    const e = normaliserEvenement({
      id: b.id || `ev${Date.now().toString(36)}`, type: b.type, titre: b.titre, debut: b.debut, fin: jourValide(b.fin) ? b.fin : b.debut,
      lieu: b.lieu, joueurs: b.tous ? "tous" : b.joueurs, note: b.note,
      competition: b.type === "competition" ? { format: b.format, tours, niveau: b.niveau, par } : null, resultats: b.resultats || {},
    });
    const quoi = b.type === "competition" ? ["✅ Compétition modifiée.", "✅ Compétition ajoutée (aussi visible dans le calendrier)."] : ["✅ Événement modifié.", "✅ Événement ajouté au calendrier."];
    messageCalendrier = (await ecrireEvenement(e)) || (b.id ? quoi[0] : quoi[1]);
    if (messageCalendrier.startsWith("✅")) calBrouillon = nouveauBrouillonCal();
    return afficherVue();
  }
}

/* ---------- 🏆 Résultats de compétition (Version 2, étape 5, 18/12/2026) ----------
   Saisis par un coach dans 🗓️ Calendrier (bouton « 🏆 Résultats » d'une compétition commencée) :
   score de chaque tour, place, résultat en quelques mots (ex. « quart de finale » en match play).
   Rangés dans le champ `resultats` de l'événement (déjà prévu par les règles : rien à recoller).
   ⚠ Le calendrier est lisible par tout le groupe : ne mettre que des faits (pas d'observation
   personnelle ici ; elles auront leur place dans « Objectifs et observations »).
   Affichés : fiche du joueur (coach) › Résumé, et 📈 Moi du joueur (ses compétitions). */
const JOURS_RESULTATS_A_SAISIR = 60;   // compétitions terminées sans résultat signalées pendant 60 jours
const MAX_TOURS_RESULTATS = 10;
let resultatsCal = null;               // id de la compétition dont on saisit les résultats
let brouillonResultats = null;         // { lignes: [{ prenom, tours: ["72", ""], place: "", note: "" }], nTours }
let messageResultats = "";

const parDe = (e) => (e.competition && e.competition.par) || null;
const estMatchPlay = (e) => !!(e.competition && e.competition.format === "match play");
const totalResultat = (r) => (r.tours.length ? r.tours.reduce((a, b) => a + b, 0) : null);
// « +3 », « −2 », « par » : score par rapport au par sur n tours
function texteParCompet(total, n, par) {
  if (total === null || !par || !n) return "";
  const ecart = total - par * n;
  return ecart === 0 ? "par" : ecart > 0 ? `+${ecart}` : `−${-ecart}`;
}
function ouvrirResultats(e) {
  const prenoms = e.joueurs === "tous" ? [...new Set(joueursForme().map((j) => j.prenom))] : [...e.joueurs];   // forme.js
  Object.keys(e.resultats).forEach((p) => { if (!prenoms.some((x) => slugPrenom(x) === slugPrenom(p))) prenoms.push(p); });
  const lignes = prenoms.sort((a, b) => a.localeCompare(b, "fr")).map((prenom) => {
    const cle = Object.keys(e.resultats).find((p) => slugPrenom(p) === slugPrenom(prenom));
    const r = cle ? e.resultats[cle] : { tours: [], place: null, note: "" };
    return { prenom, tours: r.tours.map(String), place: r.place ? String(r.place) : "", note: r.note };
  });
  const nTours = estMatchPlay(e) ? 0 : Math.max(1, (e.competition && e.competition.tours) || 0, ...lignes.map((l) => l.tours.length));
  resultatsCal = e.id;
  brouillonResultats = { lignes, nTours };
}
function blocResultatsCal() {
  const e = (groupeDonnees.calendrier || []).find((x) => x.id === resultatsCal);
  if (!e) { resultatsCal = null; return ""; }
  const b = brouillonResultats, par = parDe(e), mp = estMatchPlay(e);
  const entier = (v) => (/^\d+$/.test(String(v).trim()) ? Number(v) : null);
  const lignes = b.lignes.map((l, i) => {
    const scores = l.tours.slice(0, b.nTours).map(entier).filter((v) => v !== null);
    const total = scores.length ? scores.reduce((x, y) => x + y, 0) : null;
    return `<tr><th scope="row">${echapper(l.prenom)}</th>
      ${Array.from({ length: b.nTours }, (_, k) => `<td><input class="res-champ" data-i="${i}" data-k="t${k}" inputmode="numeric" maxlength="3" value="${echapper(l.tours[k] || "")}" aria-label="${echapper(l.prenom)} tour ${k + 1}"></td>`).join("")}
      ${mp ? "" : `<td class="nombre">${total === null ? "—" : `${total}${par ? ` <small>(${texteParCompet(total, scores.length, par)})</small>` : ""}`}</td>`}
      <td><input class="res-champ res-place" data-i="${i}" data-k="place" inputmode="numeric" maxlength="3" value="${echapper(l.place)}" aria-label="${echapper(l.prenom)} place"></td>
      <td><input class="res-champ res-note" data-i="${i}" data-k="note" maxlength="60" value="${echapper(l.note)}" placeholder="${mp ? "ex. quart de finale" : "ex. cut manqué"}" aria-label="${echapper(l.prenom)} résultat"></td></tr>`;
  }).join("");
  const c = e.competition || {};
  return `<section class="bloc pr-bloc bloc-resultats">
    <h2 class="bloc-titre">🏆 Résultats · ${echapper(e.titre)}</h2>
    <p class="petit">${[datesEvenement(e), e.lieu, c.format, c.niveau, par ? `par ${par}` : "par non renseigné (✏️ Modifier pour l'ajouter)"].filter(Boolean).map(echapper).join(" · ")}</p>
    <div class="tableau-defilant"><table class="tableau-admin tableau-resultats">
      <thead><tr><th>Joueur</th>${Array.from({ length: b.nTours }, (_, k) => `<th>Tour ${k + 1}</th>`).join("")}${mp ? "" : "<th>Total</th>"}<th>Place</th><th>${mp ? "Résultat" : "Résultat (facultatif)"}</th></tr></thead>
      <tbody>${lignes}</tbody></table></div>
    ${!mp && b.nTours < MAX_TOURS_RESULTATS ? `<button type="button" class="lien-bouton" data-a="cal-res-tour">+ Ajouter un tour</button>` : ""}
    ${messageResultats ? `<p class="${messageResultats.startsWith("✅") ? "bloc-info" : "erreur"}">${echapper(messageResultats)}</p>` : ""}
    <div class="cal-actions"><button type="button" class="bouton principal action-corail" data-a="cal-res-enregistrer">Enregistrer les résultats</button>
      <button type="button" class="bouton" data-a="cal-res-fermer">Fermer</button></div>
    <p class="petit">Laisse vide un joueur qui n'a pas joué. Chaque joueur voit ses résultats dans son onglet 📈 Moi ; comme le calendrier, ils sont lisibles par le groupe : n'écris ici que des faits.</p>
  </section>`;
}
document.addEventListener("input", (e) => {
  if (!brouillonResultats || !e.target.classList || !e.target.classList.contains("res-champ")) return;
  const l = brouillonResultats.lignes[Number(e.target.dataset.i)];
  const k = e.target.dataset.k;
  if (!l) return;
  if (k.startsWith("t")) l.tours[Number(k.slice(1))] = e.target.value;
  else l[k] = e.target.value;
});
async function actionResultats(a, bouton) {
  if (a === "cal-res-fermer") { resultatsCal = null; brouillonResultats = null; messageResultats = ""; return afficherVue(); }
  if (a === "cal-resultats") {
    const e = (groupeDonnees.calendrier || []).find((x) => x.id === bouton.dataset.id);
    if (!e) return;
    messageResultats = ""; ouvrirResultats(e); afficherVue(); window.scrollTo(0, 0);
    return;
  }
  if (a === "cal-res-tour") { brouillonResultats.nTours = Math.min(MAX_TOURS_RESULTATS, brouillonResultats.nTours + 1); return afficherVue(); }
  if (a === "cal-res-enregistrer") {
    const e = (groupeDonnees.calendrier || []).find((x) => x.id === resultatsCal);
    if (!e) return;
    const resultats = {};
    let erreur = "";
    brouillonResultats.lignes.forEach((l) => {
      const tours = l.tours.slice(0, brouillonResultats.nTours).map((v) => String(v || "").trim()).filter(Boolean);
      const place = String(l.place || "").trim(), note = String(l.note || "").trim().slice(0, 60);
      if (!tours.length && !place && !note) return;                  // n'a pas joué
      if (tours.some((v) => !/^\d+$/.test(v) || Number(v) < 50 || Number(v) > 150)) erreur = `${l.prenom} : un score de tour va de 50 à 150.`;
      if (place && (!/^\d+$/.test(place) || Number(place) < 1 || Number(place) > 999)) erreur = `${l.prenom} : la place est un nombre (1, 2, 3…).`;
      resultats[l.prenom.slice(0, 30)] = { tours: tours.map(Number), place: place ? Number(place) : null, note };
    });
    if (erreur) { messageResultats = erreur; return afficherVue(); }
    const message = await ecrireEvenement(normaliserEvenement({ ...e, resultats }));
    const n = Object.keys(resultats).length;
    messageResultats = message || `✅ Résultats enregistrés (${n} joueur${n > 1 ? "s" : ""}).`;
    if (!message) { resultatsCal = null; brouillonResultats = null; }
    return afficherVue();
  }
}

// Compétitions d'un joueur qui ont un résultat, de la plus récente à la plus ancienne
function resultatsDuJoueur(prenom) {
  return ((groupeDonnees && groupeDonnees.calendrier) || []).filter((e) => e.type === "competition").map((e) => {
    const cle = Object.keys(e.resultats).find((p) => slugPrenom(p) === slugPrenom(prenom));
    return cle ? { e, r: e.resultats[cle] } : null;
  }).filter(Boolean).sort((a, b) => b.e.debut.localeCompare(a.e.debut));
}
// Tableau commun : fiche du joueur (coach) et 📈 Moi (joueur)
function blocCompetitionsJoueur(prenom) {
  const l = resultatsDuJoueur(prenom);
  if (!l.length) return "";
  const tours = l.flatMap((x) => x.r.tours);
  const avecPar = l.filter((x) => parDe(x.e) && x.r.tours.length);
  const ecarts = avecPar.flatMap((x) => x.r.tours.map((s) => s - parDe(x.e)));
  const meilleur = avecPar.length ? Math.min(...ecarts) : null;
  const signe = (v) => (v === 0 ? "par" : v > 0 ? `+${String(Math.round(v * 10) / 10).replace(".", ",")}` : `−${String(Math.round(-v * 10) / 10).replace(".", ",")}`);
  const resume = [`${l.length} compétition${l.length > 1 ? "s" : ""}`, tours.length ? `${tours.length} tour${tours.length > 1 ? "s" : ""}` : "",
    tours.length ? `moyenne ${String(Math.round((tours.reduce((a, b) => a + b, 0) / tours.length) * 10) / 10).replace(".", ",")} par tour` : "",
    ecarts.length ? `soit ${signe(ecarts.reduce((a, b) => a + b, 0) / ecarts.length)} par rapport au par` : "",
    meilleur !== null ? `meilleur tour ${signe(meilleur)}` : ""].filter(Boolean).join(" · ");
  return `<p class="petit"><strong>${echapper(resume)}</strong></p>
    <div class="tableau-defilant"><table class="tableau-admin tableau-coach">
      <thead><tr><th>Date</th><th>Compétition</th><th>Tours</th><th>Total</th><th>Place</th><th>Résultat</th></tr></thead>
      <tbody>${l.map(({ e, r }) => { const total = totalResultat(r); return `<tr>
        <td>${echapper(dateLisible(e.debut))}</td>
        <td>${echapper(e.titre)}${e.competition && e.competition.niveau ? ` <small>· ${echapper(e.competition.niveau)}</small>` : ""}</td>
        <td>${r.tours.length ? r.tours.join(" · ") : "—"}</td>
        <td class="nombre">${total === null ? "—" : `${total}${parDe(e) ? ` <small>(${texteParCompet(total, r.tours.length, parDe(e))})</small>` : ""}`}</td>
        <td class="nombre">${r.place ? `${r.place}${r.place === 1 ? "er" : "e"}` : "—"}</td>
        <td>${echapper(r.note) || "—"}</td></tr>`; }).join("")}</tbody></table></div>`;
}


/* ---------- 🗓️ Saison et cycles (Version 2, étape 6, 29/12/2026, maquette « Saison » validée) ----------
   📊 Groupe › 🗓️ Saison : la frise de la saison (cycles construits en marine, emplacements libres
   en pointillés, compétitions du calendrier en losanges corail), puis un cycle se construit en le
   touchant : nom, dates, objectif, priorités, charge prévue semaine par semaine (UA), tests prévus.
   Les compétitions de la période viennent seules du calendrier. Un seul plan pour tout le groupe
   (pas de planification par groupe, choix du coach du 18/12/2026).
   En ligne : groupes/ALTUS/saison/<saison> {maj, cycles: [{id, nom, debut, fin, objectif,
   priorites, charges, tests}]} — COACHS SEULEMENT (règle « saison » à recoller).
   Charge réalisée = médiane des charges de la semaine des joueurs qui ont répondu au moins
   CYCLE_MIN_REPONSES jours (forme.js), comparée à la charge prévue : repère, pas de couleur d'alerte. */
const MAX_CYCLES = 12;
const MAX_SEMAINES_CYCLE = 26;
const CYCLE_MIN_REPONSES = 4;
const PRIORITES_CYCLE = [["grand-jeu", "Grand jeu"], ["petit-jeu", "Petit jeu"], ["putting", "Putting"], ["physique", "Physique"], ["mental", "Mental"]];
const TESTS_CYCLE = [["pelz", "Pelz"], ["test-center", "Test Center"], ["mesures", "Mesures des 3 mois"], ["1rm", "1RM"]];
// Saison = 12 mois à partir de DEBUT_SAISON (classeur.js, à changer à chaque saison)
const FIN_SAISON = () => dateEnTexte(ajouterJours(new Date(Number(DEBUT_SAISON.slice(0, 4)) + 1, Number(DEBUT_SAISON.slice(5, 7)) - 1, Number(DEBUT_SAISON.slice(8, 10))), -1));
const nomSaison = () => `${DEBUT_SAISON.slice(0, 4)}-${Number(DEBUT_SAISON.slice(0, 4)) + 1}`;
let cyclesCoach = null;          // null = pas encore lu ; { cycles } ou { erreur: true }
let cyclesChargement = false;
let brouillonCycle = null;       // cycle en cours de construction (formulaire ouvert)
let messageCycle = "";

function normaliserCycles(data) {
  const texte = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const ok = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const ids = (l, liste) => (Array.isArray(l) ? l : []).filter((x) => liste.some(([k]) => k === x));
  const cycles = (data && Array.isArray(data.cycles) ? data.cycles : []).filter((c) => c && ok(c.debut) && ok(c.fin) && c.debut <= c.fin)
    .slice(0, MAX_CYCLES).map((c, i) => ({
      id: texte(c.id, 20) || `c${i + 1}`, nom: texte(c.nom, 40) || `Cycle ${i + 1}`, debut: c.debut, fin: c.fin,
      objectif: texte(c.objectif, 300), priorites: ids(c.priorites, PRIORITES_CYCLE), tests: ids(c.tests, TESTS_CYCLE),
      charges: (Array.isArray(c.charges) ? c.charges : []).slice(0, MAX_SEMAINES_CYCLE).map((v) => (Number.isInteger(v) && v >= 0 && v <= 20000 ? v : null)),
    })).sort((a, b) => a.debut.localeCompare(b.debut));
  return { cycles };
}
async function chargerCycles() {
  if (cyclesChargement) return;
  cyclesChargement = true;
  let res;
  if (modeDemo()) res = normaliserCycles(baseDemo().saison || cyclesDemo());
  else if (await demarrerFirebase()) {
    try {
      const doc = await groupeCoach(codeCoach()).collection("saison").doc(nomSaison()).get();
      res = normaliserCycles(doc.exists ? doc.data() : null);
    } catch (e) { res = { erreur: true }; }
  } else res = { erreur: true };
  cyclesCoach = res;
  cyclesChargement = false;
  afficherVue();
}
async function ecrireCycles(cycles) {
  const enLigne = { maj: dateEnTexte(new Date()), cycles: normaliserCycles({ cycles }).cycles };
  if (modeDemo()) { const db = baseDemo(); db.saison = enLigne; ecrireStockage("demo", db); }
  else {
    try { await groupeCoach(codeCoach()).collection("saison").doc(nomSaison()).set(enLigne); }
    catch (e) { return "Enregistrement refusé : colle d'abord le bloc « saison » des règles Firestore (outils/regles-firestore.txt) dans la console Firebase."; }
  }
  cyclesCoach = normaliserCycles(enLigne);
  return "";
}
// Démo : le cycle 1 (début de saison → 20 décembre) est construit, le reste est à construire
function cyclesDemo() {
  return { cycles: [{ id: "c1", nom: "Cycle 1 · Fondations", debut: DEBUT_SAISON, fin: "2026-12-20", objectif: "Remettre les bases du petit jeu et installer la prépa.",
    priorites: ["petit-jeu", "putting", "physique"], tests: ["pelz", "mesures"], charges: [1500, 1600, 1700, 1800, 1600, 1900, 1700] }] };
}
// Lundis des semaines d'un cycle (semaine 1 = celle qui contient le début)
function semainesDuCycle(c) {
  const l = [];
  for (let d = lundiDe(texteEnDate(c.debut)); d <= c.fin && l.length < MAX_SEMAINES_CYCLE; d = dateEnTexte(ajouterJours(texteEnDate(d), 7))) l.push(d);
  return l;
}
const cycleDuJour = (d = dateEnTexte(new Date())) => ((cyclesCoach && cyclesCoach.cycles) || []).find((c) => c.debut <= d && d <= c.fin) || null;
const medianeDe = (l) => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// Charge réalisée de la semaine (lundi) : médiane des joueurs qui ont répondu au moins CYCLE_MIN_REPONSES jours
function chargeRealiseeGroupe(lundi) {
  if (!formesCoach || formesCoach.erreur) return null;
  const dimanche = dateEnTexte(ajouterJours(texteEnDate(lundi), 6));
  if (lundi > dateEnTexte(ajouterJours(new Date(), -1))) return null;
  const totaux = joueursForme().map((j) => {
    const jours = joursCharge(formeDe(j).reponses, lundi).filter((x) => x.d <= dimanche && x.rep);   // forme.js
    return jours.length >= CYCLE_MIN_REPONSES ? jours.reduce((t, x) => t + x.golf + x.prepa, 0) : null;
  }).filter((v) => v !== null);
  return totaux.length ? { mediane: Math.round(medianeDe(totaux)), n: totaux.length } : null;
}

// La frise de la saison (12 mois)
function friseSaison(cycles) {
  const debut = texteEnDate(DEBUT_SAISON), fin = texteEnDate(FIN_SAISON());
  const total = (fin - debut) / 864e5 + 1;
  const pos = (d) => Math.max(0, Math.min(100, ((texteEnDate(d) - debut) / 864e5) / total * 100));
  const larg = (a, b) => Math.max(1.2, pos(dateEnTexte(ajouterJours(texteEnDate(b), 1))) - pos(a));
  // Emplacements libres : trous de plus de 7 jours entre les cycles (et jusqu'à la fin de saison)
  const libres = [];
  let curseur = DEBUT_SAISON;
  cycles.forEach((c) => { if ((texteEnDate(c.debut) - texteEnDate(curseur)) / 864e5 > 7) libres.push([curseur, dateEnTexte(ajouterJours(texteEnDate(c.debut), -1))]); if (c.fin >= curseur) curseur = dateEnTexte(ajouterJours(texteEnDate(c.fin), 1)); });
  if ((fin - texteEnDate(curseur)) / 864e5 > 7) libres.push([curseur, FIN_SAISON()]);
  const auj = dateEnTexte(new Date());
  const mois = [];
  for (let m = new Date(debut.getFullYear(), debut.getMonth(), 1); m <= fin; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
    const d = dateEnTexte(m < debut ? debut : m);
    const nom = m.toLocaleDateString("fr-FR", { month: "short" });
    mois.push(`<span class="frise-mois" style="left:${pos(d)}%">${echapper(nom.charAt(0).toUpperCase() + nom.slice(1))}</span>`);
  }
  const compets = ((groupeDonnees && groupeDonnees.calendrier) || []).filter((e) => e.type === "competition" && e.debut >= DEBUT_SAISON && e.debut <= FIN_SAISON());
  return `<div class="tableau-defilant"><div class="frise-saison">
    <div class="frise-mois-ligne">${mois.join("")}</div>
    <div class="frise-piste">
      ${cycles.map((c) => `<button type="button" class="frise-cycle ${c.debut <= auj && auj <= c.fin ? "frise-en-cours" : ""}" data-a="cycle-ouvrir" data-id="${echapper(c.id)}" style="left:${pos(c.debut)}%;width:${larg(c.debut, c.fin)}%" title="${echapper(`${c.nom} · ${dateLisible(c.debut)} → ${dateLisible(c.fin)}`)}">
        <strong>${echapper(c.nom)}</strong><small>${c.debut <= auj && auj <= c.fin ? "en cours · " : ""}${echapper(dateLisible(c.debut))} → ${echapper(dateLisible(c.fin))}</small></button>`).join("")}
      ${libres.map(([a, b]) => `<button type="button" class="frise-libre" data-a="cycle-nouveau" data-debut="${a}" data-fin="${b}" style="left:${pos(a)}%;width:${larg(a, b)}%" title="${echapper(`À construire · ${dateLisible(a)} → ${dateLisible(b)}`)}"><small>à construire</small></button>`).join("")}
    </div>
    <div class="frise-compets">${compets.map((e) => `<span class="frise-compet" style="left:${pos(e.debut)}%" title="${echapper(`${e.titre} · ${datesEvenement(e)}`)}"></span>`).join("")}</div>
    ${auj >= DEBUT_SAISON && auj <= FIN_SAISON() ? `<span class="frise-auj" style="left:${pos(auj)}%">▲ aujourd'hui</span>` : ""}
  </div></div>
  <div class="frise-legende"><span><i class="leg-cycle"></i>Cycle construit</span><span><i class="leg-libre"></i>Cycle à construire</span><span><i class="leg-compet"></i>Compétition du calendrier</span></div>`;
}

// Graphique : charge réalisée (barres marine, médiane des joueurs) et prévue (trait corail) par semaine
function graphiquePrevuRealise(c) {
  const sem = semainesDuCycle(c);
  const points = sem.map((lundi, i) => ({ lundi, prevue: c.charges[i] ?? null, realisee: chargeRealiseeGroupe(lundi) }));
  const maxi = Math.max(1, ...points.map((p) => Math.max(p.prevue || 0, p.realisee ? p.realisee.mediane : 0))) * 1.15;
  const L = 640, H = 200, BAS = 26, pas = L / points.length;
  const y = (v) => H - BAS - (H - BAS - 8) * v / maxi;
  let svg = points.map((p, i) => {
    const x = i * pas + pas * 0.2, l = pas * 0.6;
    const titre = `Semaine du ${dateLisible(p.lundi)} : ${p.realisee ? `${nombreUA(p.realisee.mediane)} UA réalisés (médiane de ${p.realisee.n} joueurs)` : "pas encore de réalisé"}${p.prevue !== null ? ` · ${nombreUA(p.prevue)} UA prévus` : ""}`;
    return `${p.realisee ? `<rect x="${x}" y="${y(p.realisee.mediane)}" width="${l}" height="${H - BAS - y(p.realisee.mediane)}" rx="4" class="moi-barre"><title>${echapper(titre)}</title></rect>`
      : `<rect x="${x}" y="${H - BAS - 2}" width="${l}" height="2" class="ch-vide"><title>${echapper(titre)}</title></rect>`}
      ${p.prevue !== null ? `<line x1="${i * pas + 4}" x2="${(i + 1) * pas - 4}" y1="${y(p.prevue)}" y2="${y(p.prevue)}" class="ligne-prevue"><title>${echapper(titre)}</title></line>` : ""}
      <text x="${i * pas + pas / 2}" y="${H - 8}" text-anchor="middle" class="ch-axe">S${i + 1}</text>`;
  }).join("");
  const derniere = [...points].reverse().find((p) => p.realisee && p.prevue);
  const phrase = derniere ? `Semaine du ${dateLisible(derniere.lundi)} : <strong>${nombreUA(derniere.realisee.mediane)} UA réalisés pour ${nombreUA(derniere.prevue)} prévus (${derniere.realisee.mediane >= derniere.prevue ? "+" : "−"} ${Math.abs(Math.round((derniere.realisee.mediane - derniere.prevue) / derniere.prevue * 100))} %)</strong>.` : "Pas encore de semaine à comparer.";
  return `<div class="frise-legende"><span><i class="leg-cycle"></i>Réalisée (médiane des joueurs)</span><span><i class="leg-prevue"></i>Prévue dans le cycle</span></div>
    <svg class="graphique-moi graphique-cycle" viewBox="0 0 ${L} ${H}" role="img" aria-label="Charge prévue et réalisée par semaine">${svg}</svg>
    <p class="petit">${phrase} Réalisée = médiane des joueurs qui ont rempli au moins ${CYCLE_MIN_REPONSES} questionnaires dans la semaine (minutes × RPE, golf + prépa).</p>`;
}

// Carte « Semaine en cours »
function blocSemaineEnCours(cycles) {
  const auj = dateEnTexte(new Date()), lundi = lundiDe(), dimanche = dateEnTexte(ajouterJours(texteEnDate(lundi), 6));
  const c = cycleDuJour(auj);
  const lignes = [];
  if (c) {
    const sem = semainesDuCycle(c), i = sem.indexOf(lundi);
    lignes.push(["Cycle", `${c.nom} · semaine ${i + 1} sur ${sem.length}`]);
    if (c.charges[i] != null) lignes.push(["Charge prévue", `${nombreUA(c.charges[i])} UA`]);
    if (c.priorites.length) lignes.push(["Priorités", c.priorites.map((p) => PRIORITES_CYCLE.find(([k]) => k === p)[1]).join(", ")]);
    if (c.tests.length) lignes.push(["Tests du cycle", c.tests.map((p) => TESTS_CYCLE.find(([k]) => k === p)[1]).join(", ")]);
  } else lignes.push(["Cycle", "Aucun cycle construit pour cette semaine"]);
  const compets = evenementsEntre(lundi, dimanche).filter((e) => e.type === "competition");
  lignes.push(["Compétition", compets.length ? compets.map((e) => `${e.titre} (${datesEvenement(e)})`).join(" · ") : "aucune cette semaine"]);
  if (typeof semaineProgramme === "function") lignes.push(["Prépa", `Semaine ${semaineProgramme()} du programme`]);   // prepa.js
  return `<section class="bloc pr-bloc"><h2 class="bloc-titre">Semaine en cours</h2>
    <div class="lignes-cle">${lignes.map(([a, b]) => `<div><strong>${echapper(a)}</strong><span>${echapper(b)}</span></div>`).join("")}</div></section>`;
}
// Une ligne pour 👥 Équipe
function ligneCycleEquipe() {
  if (!cyclesCoach) { Promise.resolve().then(chargerCycles); return ""; }
  const c = cycleDuJour();
  if (!c) return "";
  const sem = semainesDuCycle(c), i = sem.indexOf(lundiDe());
  return `<p class="petit ligne-cycle">🗓️ <strong>${echapper(c.nom)}</strong> · semaine ${i + 1} sur ${sem.length}${c.charges[i] != null ? ` · charge prévue ${nombreUA(c.charges[i])} UA` : ""}
    <button type="button" class="lien-bouton" data-a="coach-onglet" data-onglet="c-saison">Voir la saison</button></p>`;
}

// Formulaire du cycle (nouveau ou modifié)
function nouveauCycle(debut, fin) {
  const cycles = (cyclesCoach && cyclesCoach.cycles) || [];
  const d = debut || (cycles.length ? dateEnTexte(ajouterJours(texteEnDate(cycles[cycles.length - 1].fin), 1)) : DEBUT_SAISON);
  // 6 semaines proposées par défaut (sans dépasser l'emplacement libre choisi)
  const sixSemaines = dateEnTexte(ajouterJours(texteEnDate(d), 6 * 7 - 1));
  return { id: null, nom: `Cycle ${cycles.length + 1}`, debut: d, fin: fin && fin < sixSemaines ? fin : sixSemaines, objectif: "", priorites: [], tests: [], charges: [] };
}
function formulaireCycle(cycles) {
  const b = brouillonCycle;
  const sem = semainesDuCycle(b);
  const puces = (cle, liste) => `<div class="filtres">${liste.map(([k, n]) => `<button type="button" class="filtre ${b[cle].includes(k) ? "actif" : ""}" data-a="cycle-puce" data-cle="${cle}" data-v="${k}">${echapper(n)}</button>`).join("")}</div>`;
  const compets = ((groupeDonnees && groupeDonnees.calendrier) || []).filter((e) => e.type === "competition" && e.fin >= b.debut && e.debut <= b.fin);
  const precedent = cycles.filter((c) => c.id !== b.id && c.debut < b.debut).pop();
  return `<section class="bloc pr-bloc bloc-cycle">
    <h2 class="bloc-titre">${b.id ? `✏️ ${echapper(b.nom)}` : "➕ Construire un cycle"}</h2>
    <div class="prepa-saisie cal-saisie">
      <label class="prepa-champ prepa-champ-large"><span>Nom du cycle</span><input class="cycle-champ" data-cle="nom" maxlength="40" value="${echapper(b.nom)}"></label>
      <label class="prepa-champ"><span>Du</span><input class="cycle-champ" data-cle="debut" type="date" value="${b.debut}"></label>
      <label class="prepa-champ"><span>Au</span><input class="cycle-champ" data-cle="fin" type="date" value="${b.fin}"></label>
    </div>
    <label class="prepa-champ prepa-champ-large"><span>Objectif du cycle</span><textarea class="cycle-champ forme-commentaire" data-cle="objectif" rows="2" maxlength="300">${echapper(b.objectif)}</textarea></label>
    <p class="petit"><strong>Priorités</strong></p>${puces("priorites", PRIORITES_CYCLE)}
    <p class="petit"><strong>Charge prévue par semaine (UA, facultatif)</strong> · ${sem.length} semaine${sem.length > 1 ? "s" : ""}</p>
    <div class="cycle-semaines">${sem.map((l, i) => `<label><span>S${i + 1} <small>${echapper(dateLisible(l))}</small></span><input class="cycle-charge" data-i="${i}" inputmode="numeric" maxlength="5" value="${b.charges[i] ?? ""}"></label>`).join("")}</div>
    <p class="petit"><strong>Tests prévus</strong></p>${puces("tests", TESTS_CYCLE)}
    <p class="petit"><strong>Compétitions de la période</strong> (du calendrier) : ${compets.length ? compets.map((e) => `${echapper(e.titre)} (${echapper(datesEvenement(e))})`).join(" · ") : "aucune"}</p>
    ${messageCycle ? `<p class="${messageCycle.startsWith("✅") ? "bloc-info" : "erreur"}">${echapper(messageCycle)}</p>` : ""}
    <div class="cal-actions">
      <button type="button" class="bouton principal action-corail" data-a="cycle-enregistrer">Enregistrer le cycle</button>
      ${precedent && !b.id ? `<button type="button" class="bouton" data-a="cycle-partir" data-id="${echapper(precedent.id)}">Partir de « ${echapper(precedent.nom)} »</button>` : ""}
      <button type="button" class="bouton" data-a="cycle-fermer">Fermer</button>
      ${b.id ? `<button type="button" class="bouton danger" data-a="cycle-supprimer">🗑 Supprimer</button>` : ""}
    </div>
  </section>`;
}

function vueCoachSaison() {
  if (!cyclesCoach) { Promise.resolve().then(chargerCycles); return `<p class="petit">⏳ Lecture de la saison…</p>`; }
  if (!formesCoach) Promise.resolve().then(chargerFormesCoach);   // forme.js (charge réalisée)
  if (cyclesCoach.erreur) return `<section class="bloc pr-bloc"><h2 class="bloc-titre">🗓️ Saison ${nomSaison()}</h2>
    <p class="erreur">La saison n'a pas pu être lue : colle d'abord le bloc « saison » des règles Firestore (outils/regles-firestore.txt) dans la console Firebase.</p></section>`;
  const cycles = cyclesCoach.cycles;
  const enCours = cycleDuJour();
  const cycleGraphe = (brouillonCycle && brouillonCycle.id && cycles.find((c) => c.id === brouillonCycle.id)) || enCours || cycles[cycles.length - 1];
  return `<section class="bloc pr-bloc">
      <div class="entete-bloc"><h2 class="bloc-titre">🗓️ Les cycles de la saison ${nomSaison()}</h2>
        ${cycles.length < MAX_CYCLES ? `<button type="button" class="bouton" data-a="cycle-nouveau">+ Ajouter un cycle</button>` : ""}</div>
      ${friseSaison(cycles)}
      <p class="petit">Un cycle se construit en le touchant : dates, objectif, priorités, charge prévue semaine par semaine, tests. Les compétitions viennent du calendrier. Le nombre et la durée des cycles sont libres : ceux en pointillés sont des emplacements vides.</p>
    </section>
    ${brouillonCycle ? formulaireCycle(cycles) : ""}
    ${messageCycle && !brouillonCycle ? `<p class="bloc-info">${echapper(messageCycle)}</p>` : ""}
    <div class="colonnes-saison">
      ${cycleGraphe ? `<section class="bloc pr-bloc"><h2 class="bloc-titre">Charge prévue et réalisée · ${echapper(cycleGraphe.nom)}</h2>
        ${formesCoach ? (formesCoach.erreur ? `<p class="petit">Questionnaires de forme illisibles.</p>` : graphiquePrevuRealise(cycleGraphe)) : `<p class="petit">⏳ Lecture des questionnaires…</p>`}</section>` : ""}
      ${blocSemaineEnCours(cycles)}
    </div>`;
}

// Saisie du formulaire : on garde ce qui est tapé
document.addEventListener("input", (e) => {
  if (!brouillonCycle || !e.target.classList) return;
  if (e.target.classList.contains("cycle-champ")) brouillonCycle[e.target.dataset.cle] = e.target.value;
  if (e.target.classList.contains("cycle-charge")) brouillonCycle.charges[Number(e.target.dataset.i)] = e.target.value;
});
document.addEventListener("change", (e) => {
  // Nouvelles dates = nouveau nombre de semaines : on redessine
  if (brouillonCycle && e.target.classList && e.target.classList.contains("cycle-champ") && (e.target.dataset.cle === "debut" || e.target.dataset.cle === "fin")) afficherVue();
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-a^='cycle-']");
  if (!b) return;
  const a = b.dataset.a, cycles = (cyclesCoach && cyclesCoach.cycles) || [];
  if (a === "cycle-nouveau") { messageCycle = ""; brouillonCycle = nouveauCycle(b.dataset.debut, b.dataset.fin); return afficherVue(); }
  if (a === "cycle-ouvrir") { messageCycle = ""; const c = cycles.find((x) => x.id === b.dataset.id); if (c) brouillonCycle = JSON.parse(JSON.stringify(c)); return afficherVue(); }
  if (a === "cycle-fermer") { brouillonCycle = null; messageCycle = ""; return afficherVue(); }
  if (a === "cycle-puce") {
    const l = brouillonCycle[b.dataset.cle];
    brouillonCycle[b.dataset.cle] = l.includes(b.dataset.v) ? l.filter((x) => x !== b.dataset.v) : [...l, b.dataset.v];
    return afficherVue();
  }
  if (a === "cycle-partir") {
    const c = cycles.find((x) => x.id === b.dataset.id);
    if (c) Object.assign(brouillonCycle, { objectif: c.objectif, priorites: [...c.priorites], tests: [...c.tests], charges: [...c.charges] });
    return afficherVue();
  }
  if (a === "cycle-supprimer") {
    if (!(await demanderConfirmation(`Supprimer « ${brouillonCycle.nom} » ? Les compétitions du calendrier ne sont pas touchées.`))) return;
    messageCycle = (await ecrireCycles(cycles.filter((c) => c.id !== brouillonCycle.id))) || "✅ Cycle supprimé.";
    if (messageCycle.startsWith("✅")) brouillonCycle = null;
    return afficherVue();
  }
  if (a === "cycle-enregistrer") {
    const c = brouillonCycle;
    const charges = semainesDuCycle(c).map((_, i) => { const v = String(c.charges[i] ?? "").trim(); return v === "" ? null : Number(v); });
    const autres = cycles.filter((x) => x.id !== c.id);
    const chevauche = autres.find((x) => x.debut <= c.fin && c.debut <= x.fin);
    if (!c.nom.trim()) messageCycle = "Donne un nom au cycle.";
    else if (!(c.debut && c.fin && c.debut <= c.fin)) messageCycle = "La fin du cycle doit être après son début.";
    else if (semainesDuCycle(c).length >= MAX_SEMAINES_CYCLE && dateEnTexte(ajouterJours(texteEnDate(semainesDuCycle(c).pop()), 6)) < c.fin) messageCycle = `Un cycle dure au plus ${MAX_SEMAINES_CYCLE} semaines.`;
    else if (chevauche) messageCycle = `Ce cycle chevauche « ${chevauche.nom} » (${dateLisible(chevauche.debut)} → ${dateLisible(chevauche.fin)}).`;
    else if (charges.some((v) => v !== null && !(Number.isInteger(v) && v >= 0 && v <= 20000))) messageCycle = "Charge prévue : un nombre entier d'UA par semaine (0 à 20 000).";
    else if (!c.id && cycles.length >= MAX_CYCLES) messageCycle = `${MAX_CYCLES} cycles au plus par saison.`;
    else {
      const cycle = { ...c, id: c.id || `c${Date.now().toString(36)}`, nom: c.nom.trim(), objectif: c.objectif.trim(), charges };
      const erreur = await ecrireCycles([...autres, cycle]);
      messageCycle = erreur || `✅ « ${cycle.nom} » enregistré.`;
      if (!erreur) brouillonCycle = null;
    }
    return afficherVue();
  }
});

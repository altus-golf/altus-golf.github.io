/* =========================================================
   Interface coach (21/11/2026) : demandée par le coach, sur le modèle de la
   maquette « Interface coach » et avec le même visuel que les écrans des
   joueurs (onglets, blocs, filtres, tableaux).
   Onglets : Semaine, Forme, Équipe, Classements, Pelz, Prépa, Joueur,
   Distances, À vérifier, Gestion (défis, rapport Excel, import du classeur).
   Forme et Prépa sont dans forme.js.
   Les calculs se font à partir des bilans du groupe (groupeDonnees) :
   - hist = les 30 derniers scores par exo → semaine, 30 derniers jours, Pelz ;
   - exos = statistiques de l'année (n, moyenne, record).
   Réutilise classeur.js (joueursDuRapport, scoresDuRapport, pelzSemaineRapport,
   DEBUT_SAISON…) et app.js (courbe, blocDistances, CATEGORIES_PROGRES…).
   ========================================================= */

const ONGLETS_COACH = [
  ["c-aujourdhui", "👥 Équipe"], ["c-semaine", "📅 Semaine"], ["c-forme", "💪 Forme du groupe"], ["c-equipe", "📋 Tableau des exos"],
  ["c-classements", "🏆 Classements"], ["c-pelz", "🏌️ Pelz"], ["c-saison", "🗓️ Saison"], ["c-matchs", "⚔️ Matchs"], ["c-competitions", "🏆 Compétitions"], ["c-sport", "🎓 Sport-études"], ["c-videos", "🎬 Vidéos"], ["c-prepa", "🏋️ Prépa du groupe"],
  ["c-joueur", "👤 Joueur"], ["c-distances", "🎯 Distances"], ["c-verifier", "⚠️ À vérifier"],
  ["c-calendrier", "🗓️ Calendrier"], ["c-seuils", "🎚️ Seuils et groupes"], ["c-gestion", "⚙️ Défis et rapports"],
];
// Réorganisation (maquette du 06/12/2026, après l'analyse « à la place d'un coach ») :
// 5 entrées dans la barre au lieu de 12 onglets ; les anciens onglets deviennent des
// sous-onglets en haut de la page de leur entrée. Chaque entrée répond à une question :
// Aujourd'hui (qu'est-ce qui demande mon attention ?), Groupe (où en est le groupe ?),
// Joueur (où en est ce joueur ?), Physique (forme, charge, prépa, mesures), Gestion.
// Version 2, étape 2 (18/12/2026, maquette validée) : 3 entrées + Réglages. Équipe (le matin : qui
// regarder ?), Joueurs (la liste puis la fiche en onglets), Groupe (où en est le groupe : exos, Pelz,
// classements, forme et prépa du groupe), Réglages (vérifier, calendrier, défis, rapports, imports).
// Les rubriques restent les mêmes : elles changent seulement de place (rien n'est supprimé).
const SECTIONS_COACH = [
  ["c-aujourdhui", "👥 Équipe", ["c-aujourdhui"]],
  ["s-joueur", "👤 Joueurs", ["c-joueur"]],
  ["s-groupe", "📊 Groupe", ["c-saison", "c-semaine", "c-equipe", "c-classements", "c-pelz", "c-matchs", "c-competitions", "c-sport", "c-videos", "c-distances", "c-forme", "c-prepa"]],
  ["s-gestion", "⚙️ Réglages", ["c-seuils", "c-verifier", "c-calendrier", "c-gestion"]],
];
const sectionDe = (id) => SECTIONS_COACH.find(([, , vues]) => vues.includes(id)) || SECTIONS_COACH[0];
const dernierSousOnglet = {};      // entrée → dernier sous-onglet ouvert (retrouvé en revenant)
let ongletCoach = "c-aujourdhui";     // onglet ouvert dans l'espace coachs
let metriqueEquipe = "m30";        // Équipe : moyenne 30 j / année / record / nombre
let categorieCoach = "Putting";    // Équipe et Classements : catégorie affichée
let decalageSemaine = 0;           // Semaine et Pelz : 0 = cette semaine, 1 = la précédente…
let modeSemaine = "semaine";       // 📅 Semaine : "semaine" (qui a fait quoi) ou "jour" (jour par jour)
let jourCoach = null;              // jour par jour : jour choisi (AAAA-MM-JJ), aujourd'hui par défaut
let filtreJour = "tout";           // jour par jour : compartiment affiché

/* --- Outils --- */
const nomCoach = (j) => j.prenom + marqueJoueur(j);   // joueurs.js
const moyenneListe = (l) => (l.length ? l.reduce((t, [, v]) => t + v, 0) / l.length : null);
const texte1 = (v) => (v === null || v === undefined ? "—" : virguleA(arrondi1(v)));   // app.js / classeur.js
function lundiAffiche() { return dateEnTexte(ajouterJours(texteEnDate(lundiDe()), -7 * decalageSemaine)); }
function depuisJours(n) { return dateEnTexte(ajouterJours(new Date(), -n)); }
const anneeEnCours = () => new Date().getFullYear();
// Stats de l'année d'un joueur sur un exo (calculées par le site dans son bilan)
const statsAnnee = (j, id) => (j.annee === anneeEnCours() && j.exos[id] ? j.exos[id] : null);
// Les joueurs et leurs scores (hist trié par date) : { j, scores: { id: [[d, v]] } }
function donneesCoach() { return scoresDuRapport(joueursDuRapport(), {}); }   // classeur.js
const nomCategorie = (cat) => cat.nom.replace(/^\S+\s/, "");                    // « ⛳ Putting » → « Putting »
const itemsCategorie = (nom) => ITEMS_ALTUS.filter((it) => categorieRapport(it.id) === nom);

// Couleur d'une case selon le rang dans sa colonne (t de 0 à 1) : même bleu que les onglets
const fondDegrade = (t) => `background: color-mix(in srgb, var(--accent) ${Math.round(6 + t * 34)}%, var(--carte))`;

function filtresCategories() {
  return `<div class="filtres" role="group" aria-label="Catégorie">${CATEGORIES_PROGRES.map((c) => {
    const nom = nomCategorie(c);
    return `<button type="button" class="filtre ${nom === categorieCoach ? "actif" : ""}" data-a="coach-categorie" data-cat="${echapper(nom)}" aria-pressed="${nom === categorieCoach}">${c.nom}</button>`;
  }).join("")}</div>`;
}
function navigationSemaine() {
  const lundi = lundiAffiche();
  return `<div class="nav-semaine">
    <button type="button" class="bouton" data-a="coach-semaine" data-sens="1" aria-label="Semaine précédente">◀</button>
    <strong>Semaine du ${echapper(dateLisible(lundi))}${decalageSemaine === 0 ? " (en cours)" : ""}</strong>
    <button type="button" class="bouton" data-a="coach-semaine" data-sens="-1" aria-label="Semaine suivante" ${decalageSemaine === 0 ? "disabled" : ""}>▶</button>
  </div>`;
}
const boutonJoueur = (j) => `<button type="button" class="lien-bouton lien-joueur" data-a="coach-ouvrir-joueur" data-uid="${echapper(j.uid)}">${echapper(nomCoach(j))}</button>`;

/* --- Navigation entre les onglets du coach --- */
function ongletsCoach() {
  // contenuOnglet (app.js) : icône fine + nom court ; une entrée par section
  const active = sectionDe(ongletCoach)[0];
  return SECTIONS_COACH.map(([id, nom]) => `<button type="button" class="onglet ${active === id ? "actif" : ""}" data-a="coach-section" data-section="${id}" aria-pressed="${active === id}">${contenuOnglet(id, nom)}</button>`).join("")
    + `<button type="button" class="onglet" data-a="vue" data-vue="seance">${contenuOnglet("retour", "← Retour")}</button>`;
}
// Sous-onglets en haut de la page (seulement pour les entrées qui en ont plusieurs)
function sousOngletsCoach() {
  const vues = sectionDe(ongletCoach)[2];
  if (vues.length < 2) return "";
  return `<nav class="filtres sous-onglets" aria-label="Rubriques">${vues.map((id) => {
    const nom = (ONGLETS_COACH.find(([o]) => o === id) || [, id])[1];
    return `<button type="button" class="filtre ${ongletCoach === id ? "actif" : ""}" data-a="coach-onglet" data-onglet="${id}" aria-pressed="${ongletCoach === id}">${echapper(nom)}</button>`;
  }).join("")}</nav>`;
}

// Actions de l'interface coach (renvoie true si l'action a été traitée ici)
function actionInterfaceCoach(a, bouton) {
  if (a === "coach-section") {
    const sec = SECTIONS_COACH.find(([id]) => id === bouton.dataset.section) || SECTIONS_COACH[0];
    ongletCoach = dernierSousOnglet[sec[0]] || sec[2][0];
    if (sec[0] === "s-joueur") listeJoueursCoach = true;   // joueurs.js : l'entrée Joueurs ouvre la liste
    afficherVue(); window.scrollTo(0, 0); return true;
  }
  if (a === "coach-onglet") { ongletCoach = bouton.dataset.onglet; dernierSousOnglet[sectionDe(ongletCoach)[0]] = ongletCoach; afficherVue(); window.scrollTo(0, 0); return true; }
  if (a === "coach-voir-hier") {   // ☀️ Aujourd'hui → jour par jour d'hier
    modeSemaine = "jour"; jourCoach = dateEnTexte(ajouterJours(new Date(), -1)); filtreJour = "tout"; decalageSemaine = 0;
    ongletCoach = "c-semaine"; dernierSousOnglet["s-groupe"] = ongletCoach; afficherVue(); window.scrollTo(0, 0); return true;
  }
  if (a === "coach-voir-prepa") {   // fiche du joueur → détail de sa prépa et de ses mesures (prepa.js)
    joueurPrepaCoach = bouton.dataset.uid; ongletCoach = "c-prepa"; dernierSousOnglet["s-physique"] = ongletCoach;
    afficherVue(); window.scrollTo(0, 0); return true;
  }
  if (a === "coach-rapport-fiche") {   // fiche du joueur → rapport du mois (rapports.js)
    if (!rapportChoix) rapportChoix = { semaine: lundiDe(), joueur: "", periode: "ce-mois", du: "", au: "", confSemaine: true, confJoueur: false };
    rapportChoix.joueur = bouton.dataset.uid; rapportChoix.periode = "ce-mois";
    actionRapports("rap-joueur"); return true;
  }
  if (a === "coach-metrique") { metriqueEquipe = bouton.dataset.m; afficherVue(); return true; }
  if (a === "coach-categorie") { categorieCoach = bouton.dataset.cat; afficherVue(); return true; }
  if (a === "coach-semaine") { decalageSemaine = Math.max(0, decalageSemaine + Number(bouton.dataset.sens)); afficherVue(); return true; }
  if (a === "coach-mode-semaine") { modeSemaine = bouton.dataset.m === "jour" ? "jour" : "semaine"; afficherVue(); return true; }
  if (a === "coach-jour") { if (jourValide(bouton.dataset.d) && bouton.dataset.d <= dateEnTexte(new Date())) jourCoach = bouton.dataset.d; afficherVue(); return true; }
  if (a === "coach-jour-decaler") {
    const d = dateEnTexte(ajouterJours(texteEnDate(jourCoach || dateEnTexte(new Date())), Number(bouton.dataset.sens)));
    if (d <= dateEnTexte(new Date())) jourCoach = d;
    afficherVue(); return true;
  }
  if (a === "coach-filtre-jour") { filtreJour = bouton.dataset.f; afficherVue(); return true; }
  if (a === "coach-ouvrir-joueur") {
    joueurCoach = bouton.dataset.uid; listeJoueursCoach = false; ongletCoach = "c-joueur";
    if (bouton.dataset.onglet) ongletFiche = bouton.dataset.onglet;   // joueurs.js : ouvrir directement un onglet de la fiche
    afficherVue(); window.scrollTo(0, 0); return true;
  }
  return false;
}

/* ---------- 📅 Semaine : qui a fait quoi ---------- */
// Choix entre la vue de la semaine et le jour par jour (24/11/2026, demande du coach)
const choixModeSemaine = () => `<div class="filtres filtres-mode">${[["semaine", "Vue de la semaine"], ["jour", "Jour par jour"]].map(([m, t]) =>
  `<button type="button" class="filtre ${modeSemaine === m ? "actif" : ""}" data-a="coach-mode-semaine" data-m="${m}">${t}</button>`).join("")}</div>`;
function vueCoachSemaine() {
  if (modeSemaine === "jour") return choixModeSemaine() + vueCoachJour();
  const donnees = donneesCoach();
  const lundi = lundiAffiche();
  const dimanche = dateEnTexte(ajouterJours(texteEnDate(lundi), 6));
  let actifs = 0, nbScores = 0, complets = 0, enCours = 0;
  const lignes = donnees.map((x) => {
    const semaine = [];
    ITEMS_ALTUS.forEach((it) => { if (it.id !== "pelz-total") x.scores[it.id].forEach(([d]) => { if (d >= lundi && d <= dimanche) semaine.push(it); }); });
    const pz = pelzSemaineRapport(x.scores, lundi);   // classeur.js
    let derniere = "";
    ITEMS_ALTUS.forEach((it) => { const l = x.scores[it.id]; if (l.length && l[l.length - 1][0] > derniere) derniere = l[l.length - 1][0]; });
    if (semaine.length) actifs++;
    nbScores += semaine.length;
    if (pz.total !== null) complets++; else if (pz.n) enCours++;
    const statut = x.j.source === "classeur" ? ["Pas inscrit sur le site", "attente"] : !semaine.length ? ["Rien cette semaine", "alerte"] : pz.total !== null ? ["Pelz complet", "top"] : ["Actif", "ok"];
    return { x, n: semaine.length, exos: new Set(semaine.map((it) => it.fiche)).size, pz, derniere, statut };
  }).sort((a, b) => b.n - a.n || a.x.j.prenom.localeCompare(b.x.j.prenom, "fr"));
  const kpi = (titre, valeur, detail) => `<div class="kpi"><span>${titre}</span><strong>${valeur}</strong><small>${detail}</small></div>`;
  return `${choixModeSemaine()}${navigationSemaine()}
    <div class="kpis">
      ${kpi("Joueurs actifs", `${actifs} / ${donnees.length}`, "au moins un score")}
      ${kpi("Scores saisis", nbScores, "tous exos confondus")}
      ${kpi("Pelz complets", complets, `${PELZ_SITUATIONS.length} situations faites`)}
      ${kpi("Pelz en cours", enCours, `1 à ${PELZ_SITUATIONS.length - 1} situations`)}
    </div>
    <section class="bloc pr-bloc">
      <h2 class="bloc-titre">📅 Qui a fait quoi du ${echapper(dateLisible(lundi))} au ${echapper(dateLisible(dimanche))}</h2>
      <div class="tableau-defilant"><table class="tableau-admin tableau-coach">
        <thead><tr><th>Joueur</th><th>Scores</th><th>Exos</th><th>Pelz de la semaine</th><th>Dernière saisie</th><th>Statut</th></tr></thead>
        <tbody>${lignes.map((l) => `<tr>
          <td>${boutonJoueur(l.x.j)}</td><td class="nombre"><strong>${l.n}</strong></td><td class="nombre">${l.exos}</td>
          <td>${!l.pz.n ? "—" : `<span class="pastilles-pelz">${PELZ_SITUATIONS.map((s) => `<span class="pastille-pelz ${l.pz.pts[s.id] !== undefined ? "faite" : ""}" title="${echapper(s.nom)}">${echapper(s.court)}</span>`).join("")}</span>`}
            ${l.pz.total !== null ? ` <strong>${l.pz.total}/${PELZ_MAX_TOTAL}</strong>` : ""}</td>
          <td class="nombre">${l.derniere ? echapper(dateLisible(l.derniere)) : "—"}</td>
          <td><span class="statut statut-${l.statut[1]}">${l.statut[0]}</span></td>
        </tr>`).join("")}</tbody>
      </table></div>
      <p class="petit">Toucher un prénom ouvre sa fiche. « Exos » = exos différents (le Pelz et le Start Line comptent pour un).</p>
    </section>
    ${blocSommeilSemaine()}`;   // forme.js
}

/* ---------- 📅 Semaine > Jour par jour (24/11/2026, demande du coach) ----------
   Le travail de chaque joueur, jour par jour : la semaine en grille (un jour par colonne),
   puis le détail du jour choisi. Filtre par compartiment : Putting, Chipping, Test Center
   (exos du site), Prépa physique (séances notées dans 🏋️ Prépa, sinon prépa déclarée dans la
   Forme) et Golf (durée, RPE et balles déclarés dans la Forme du LENDEMAIN matin).
   Aucun calcul nouveau : on regroupe ce qui est déjà saisi. */
const FILTRES_JOUR = [["tout", "Tout"], ["Putting", "Putting"], ["Chipping", "Chipping"], ["Test Center", "Test Center"], ["prepa", "Prépa physique"], ["golf", "Golf déclaré"]];
const COMPARTIMENTS_EXOS = ["Putting", "Chipping", "Test Center"];
const lendemain = (d) => dateEnTexte(ajouterJours(texteEnDate(d), 1));
// Titre court d'un exo (« Pelz · Approche levée (15 m) » → « Pelz Levée 15 m »)
const titreCourtExo = (it) => (it.id.startsWith("pelz-") ? `Pelz ${(PELZ_SITUATIONS.find((s) => "pelz-" + s.id === it.id) || {}).court || ""}` : it.titre);

// Tout ce qu'un joueur a fait un jour donné
function travailDuJour(x, d) {
  const exos = [];
  ITEMS_ALTUS.forEach((it) => {
    if (it.id === "pelz-total") return;
    const cat = categorieRapport(it.id);   // classeur.js : Putting / Chipping / Test Center
    if (filtreJour !== "tout" && COMPARTIMENTS_EXOS.includes(filtreJour) && cat !== filtreJour) return;
    x.scores[it.id].forEach(([jour, v]) => { if (jour === d) exos.push({ it, v, cat }); });
  });
  const prepa = prepasCoach && !prepasCoach.erreur ? ((prepasCoach[x.j.uid] || {}).seances || []).filter((s) => s.d === d) : [];
  const reponses = formesCoach && !formesCoach.erreur ? formeDe(x.j).reponses : [];   // forme.js
  const forme = reponses.find((r) => r.d === lendemain(d)) || null;   // la Forme du lendemain parle de ce jour-là
  const ressentis = ((groupeDonnees.consignes[x.j.uid] || {}).ressentis || []).filter((r) => r.d === d);
  const matchs = (groupeDonnees.matchs || []).filter((m) => m.date === d && [m.j1, m.j2].some((p) => slugPrenom(p) === slugPrenom(x.j.prenom)));
  return { exos, prepa, forme, ressentis, matchs };
}
// Ce qui compte selon le filtre choisi (pour la grille et pour savoir si le joueur a « fait quelque chose »)
function aTravaille(t) {
  if (filtreJour === "prepa") return t.prepa.length > 0 || !!(t.forme && t.forme.prepaMin);
  if (filtreJour === "golf") return !!(t.forme && t.forme.golfMin);
  if (filtreJour !== "tout") return t.exos.length > 0;
  return t.exos.length > 0 || t.prepa.length > 0 || t.ressentis.length > 0 || t.matchs.length > 0 || !!(t.forme && (t.forme.golfMin || t.forme.prepaMin));
}
function celluleJour(t) {
  if (filtreJour === "prepa") {
    const s = t.prepa[0];
    if (s) return { texte: s.rpe !== null && s.rpe !== undefined ? `RPE ${s.rpe}` : "✓", niveau: 1 };
    return t.forme && t.forme.prepaMin ? { texte: `${t.forme.prepaMin} min`, niveau: 0.6 } : { texte: "", niveau: 0 };
  }
  if (filtreJour === "golf") return t.forme && t.forme.golfMin ? { texte: texteDuree(t.forme.golfMin), niveau: Math.min(1, t.forme.golfMin / 240) } : { texte: "", niveau: 0 };
  const n = t.exos.length;
  if (filtreJour !== "tout") return { texte: n ? String(n) : "", niveau: n ? Math.min(1, n / 6) : 0 };
  // « Tout » : nombre d'exos + P (prépa) + G (golf déclaré)
  const p = t.prepa.length > 0 || !!(t.forme && t.forme.prepaMin), g = !!(t.forme && t.forme.golfMin);
  return { texte: [n ? String(n) : "", p ? "P" : "", g ? "G" : ""].filter(Boolean).join(" "), niveau: Math.min(1, n / 6 + (p ? 0.15 : 0) + (g ? 0.2 : 0)) };
}

function vueCoachJour() {
  // Prépa et Forme : chargées après l'affichage (prepa.js / forme.js)
  if (!prepasCoach) Promise.resolve().then(chargerPrepasCoach);
  if (!formesCoach) Promise.resolve().then(chargerFormesCoach);
  const auj = dateEnTexte(new Date());
  if (!jourCoach || jourCoach > auj) jourCoach = auj;
  const d = jourCoach;
  const lundi = lundiDe(texteEnDate(d));
  const jours = [...Array(7)].map((_, i) => dateEnTexte(ajouterJours(texteEnDate(lundi), i)));
  const donnees = donneesCoach();
  const grille = donnees.map((x) => ({ x, t: jours.map((j) => travailDuJour(x, j)) }));
  const iJour = jours.indexOf(d);
  const nomJour = (j, format = "short") => texteEnDate(j).toLocaleDateString("fr-FR", { weekday: format, day: "numeric", month: format === "short" ? "numeric" : "long" });
  // En-tête de colonne sur 2 lignes (« lun. » / « 16 ») pour tenir sur un téléphone
  const enteteJour = (j) => { const t = texteEnDate(j); return `${echapper(t.toLocaleDateString("fr-FR", { weekday: "short" }))}<br>${t.getDate()}`; };
  const nomFiltre = (FILTRES_JOUR.find(([f]) => f === filtreJour) || FILTRES_JOUR[0])[1];
  const chargement = (!prepasCoach || !formesCoach) ? `<p class="petit">Chargement de la prépa et de la forme…</p>` : "";

  // Détail du jour choisi
  const actifs = grille.filter((g) => aTravaille(g.t[iJour]));
  const inactifs = grille.filter((g) => !aTravaille(g.t[iJour]) && g.x.j.source !== "classeur");
  const nbExos = actifs.reduce((n, g) => n + g.t[iJour].exos.length, 0);
  const nbPrepa = grille.filter((g) => g.t[iJour].prepa.length).length;
  const nbGolf = grille.filter((g) => g.t[iJour].forme && g.t[iJour].forme.golfMin).length;
  const kpi = (titre, valeur, detail) => `<div class="kpi"><span>${titre}</span><strong>${valeur}</strong><small>${detail}</small></div>`;
  const montrer = (f) => filtreJour === "tout" || filtreJour === f || (f === "exos" && COMPARTIMENTS_EXOS.includes(filtreJour));
  const ligneDetail = (g) => {
    const t = g.t[iJour];
    const morceaux = [];
    if (montrer("exos") && t.exos.length) {
      const parCat = COMPARTIMENTS_EXOS.map((c) => [c, t.exos.filter((e) => e.cat === c)]).filter(([, l]) => l.length);
      morceaux.push(parCat.map(([c, l]) => `<p class="jour-ligne"><span class="jour-cat">${echapper(c)}</span> ${l.map((e) => `${echapper(titreCourtExo(e.it))} <strong>${echapper(texteScore(e.it.id, e.v))}</strong>`).join(" · ")}</p>`).join(""));
    }
    if (montrer("prepa")) {
      t.prepa.forEach((s) => {
        const p = planDe(s.cle);   // prepa.js
        morceaux.push(`<p class="jour-ligne"><span class="jour-cat">Prépa</span> ${p ? `Sem. ${p.sem} · séance ${p.seance}` : "Séance libre"}${prescAdaptee(s) ? " <small>(adaptée)</small>" : ""} ${pastilleRpe(s.rpe)}${s.duree ? ` · ${s.duree} min` : ""}${tonnageSeance(s) ? ` · ${Math.round(tonnageSeance(s))} kg` : ""}</p>`);
      });
      if (!t.prepa.length && t.forme && t.forme.prepaMin) morceaux.push(`<p class="jour-ligne"><span class="jour-cat">Prépa</span> ${t.forme.prepaMin} min ${pastilleRpe(t.forme.prepaRpe)} <small>(déclarée dans la Forme, séance non notée)</small></p>`);
    }
    if (montrer("golf") && t.forme && t.forme.golfMin) {
      morceaux.push(`<p class="jour-ligne"><span class="jour-cat">Golf</span> ${texteDuree(t.forme.golfMin)} ${pastilleRpe(t.forme.golfRpe)}${t.forme.balles !== null && t.forme.balles !== undefined ? ` · ${t.forme.balles} balles` : ""}</p>`);
    }
    if (filtreJour === "tout") {
      t.ressentis.forEach((r) => morceaux.push(`<p class="jour-ligne"><span class="jour-cat">Technique</span> ${echapper(((TECHNIQUES.find(([id]) => id === r.id) || [])[1]) || r.id)} : « ${echapper(r.texte)} »</p>`));
      t.matchs.forEach((m) => morceaux.push(`<p class="jour-ligne"><span class="jour-cat">Match</span> ${echapper(texteMatchRapport(m))}</p>`));   // rapports.js
    }
    return `<div class="jour-joueur"><div class="jour-prenom">${boutonJoueur(g.x.j)}${t.exos.length && montrer("exos") ? ` <small>${t.exos.length} exo${t.exos.length > 1 ? "s" : ""}</small>` : ""}</div><div>${morceaux.join("")}</div></div>`;
  };
  const golfPasEncore = d >= auj ? `<p class="petit">Le golf de ce jour sera déclaré demain matin dans la Forme.</p>` : "";

  return `<div class="nav-semaine nav-jour">
      <button type="button" class="bouton" data-a="coach-jour-decaler" data-sens="-1" aria-label="Jour précédent">◀</button>
      <input type="date" id="coach-jour-date" value="${d}" max="${auj}" aria-label="Choisir un jour">
      <button type="button" class="bouton" data-a="coach-jour-decaler" data-sens="1" aria-label="Jour suivant" ${d >= auj ? "disabled" : ""}>▶</button>
      ${d !== auj ? `<button type="button" class="bouton" data-a="coach-jour" data-d="${auj}">Aujourd'hui</button>` : ""}
    </div>
    <div class="filtres">${FILTRES_JOUR.map(([f, n]) => `<button type="button" class="filtre ${filtreJour === f ? "actif" : ""}" data-a="coach-filtre-jour" data-f="${f}">${n}</button>`).join("")}</div>
    ${chargement}
    <section class="bloc pr-bloc">
      <h2 class="bloc-titre">🗓️ Semaine du ${echapper(dateLisible(lundi))}, jour par jour <small>(${echapper(nomFiltre)})</small></h2>
      <div class="tableau-defilant"><table class="tableau-admin tableau-coach grille-jours">
        <thead><tr><th>Joueur</th>${jours.map((j) => `<th class="${j === d ? "jour-choisi" : ""}">${j > auj ? `<span class="jour-futur">${enteteJour(j)}</span>`
          : `<button type="button" class="lien-bouton" data-a="coach-jour" data-d="${j}">${enteteJour(j)}</button>`}</th>`).join("")}</tr></thead>
        <tbody>${grille.map((g) => `<tr><td>${boutonJoueur(g.x.j)}</td>${g.t.map((t, i) => {
          if (jours[i] > auj) return `<td class="jour-futur"></td>`;
          const c = celluleJour(t);
          return `<td class="nombre${jours[i] === d ? " jour-choisi" : ""}"${c.niveau ? ` style="${fondDegrade(c.niveau)}"` : ""}><button type="button" class="case-jour" data-a="coach-jour" data-d="${jours[i]}" title="${echapper(nomJour(jours[i], "long"))}">${c.texte ? echapper(c.texte) : "·"}</button></td>`;
        }).join("")}</tr>`).join("")}
          <tr class="ligne-total"><td>Joueurs actifs</td>${jours.map((j, i) => j > auj ? `<td></td>` : `<td class="nombre${j === d ? " jour-choisi" : ""}"><strong>${grille.filter((g) => aTravaille(g.t[i])).length}</strong></td>`).join("")}</tr>
        </tbody>
      </table></div>
      <p class="petit">${filtreJour === "golf" ? "Durée de golf déclarée dans la Forme du lendemain matin."
        : filtreJour === "prepa" ? "RPE de la séance notée dans 🏋️ Prépa ; en minutes = prépa déclarée dans la Forme sans séance notée."
        : `Nombre d'exos joués${filtreJour === "tout" ? " · P = prépa physique · G = golf (déclaré dans la Forme du lendemain)" : ""}.`} Toucher un jour ou une case affiche le détail.</p>
    </section>
    <div class="kpis">
      ${kpi("Joueurs actifs", `${actifs.length} / ${donnees.length}`, nomFiltre === "Tout" ? "au moins une chose notée" : nomFiltre)}
      ${kpi("Exos joués", nbExos, COMPARTIMENTS_EXOS.includes(filtreJour) ? filtreJour : "tous compartiments")}
      ${kpi("Séances de prépa", nbPrepa, "notées dans 🏋️ Prépa")}
      ${kpi("Golf déclaré", d >= auj ? "—" : nbGolf, d >= auj ? "demain matin" : "joueurs (Forme du lendemain)")}
    </div>
    <section class="bloc pr-bloc">
      <h2 class="bloc-titre">📋 ${echapper(nomJour(d, "long").replace(/^./, (c) => c.toUpperCase()))} <small>(${echapper(nomFiltre)})</small></h2>
      ${actifs.length ? `<div class="liste-jour">${actifs.map(ligneDetail).join("")}</div>` : `<p class="petit">Rien de noté ce jour-là${filtreJour !== "tout" ? " pour ce compartiment" : ""}.</p>`}
      ${golfPasEncore}
      ${inactifs.length ? `<p class="petit"><strong>Rien de noté :</strong> ${inactifs.map((g) => echapper(g.x.j.prenom)).join(", ")}</p>` : ""}
    </section>`;
}
// Choix d'un jour dans le calendrier
document.addEventListener("change", (e) => {
  if (e.target.id !== "coach-jour-date") return;
  const d = e.target.value;
  if (jourValide(d) && d <= dateEnTexte(new Date())) { jourCoach = d; afficherVue(); }
});

/* ---------- 👥 Équipe : tous les joueurs × tous les exos ---------- */
const METRIQUES_EQUIPE = [["m30", "Moy. 30 jours"], ["annee", "Moy. de l'année"], ["record", "Record de l'année"], ["n", "Nb de scores (année)"]];
function valeurEquipe(j, scores, id) {
  if (metriqueEquipe === "m30") return moyenneListe(scores.filter(([d]) => d >= depuisJours(30)));
  const s = statsAnnee(j, id);
  if (!s) return null;
  return metriqueEquipe === "annee" ? s.moy : metriqueEquipe === "record" ? s.record : s.n;
}
function vueCoachEquipe() {
  const donnees = donneesCoach();
  const items = itemsCategorie(categorieCoach);
  const grille = donnees.map((x) => items.map((it) => valeurEquipe(x.j, x.scores[it.id], it.id)));
  const bornes = items.map((it, k) => {
    const vs = grille.map((r) => r[k]).filter((v) => v !== null);
    return vs.length ? [Math.min(...vs), Math.max(...vs)] : [0, 0];
  });
  // Ligne « Groupe »
  const groupe = items.map((it) => {
    if (metriqueEquipe === "m30") return moyenneListe([].concat(...donnees.map((x) => x.scores[it.id].filter(([d]) => d >= depuisJours(30)))));
    const s = donnees.map((x) => statsAnnee(x.j, it.id)).filter(Boolean);
    if (!s.length) return null;
    if (metriqueEquipe === "record") return meilleurScore(it.id, s.map((e) => e.record));   // scores.js
    if (metriqueEquipe === "n") return s.reduce((t, e) => t + e.n, 0);
    return s.reduce((t, e) => t + e.moy * e.n, 0) / s.reduce((t, e) => t + e.n, 0);
  });
  return `<div class="filtres" role="group" aria-label="Indicateur">${METRIQUES_EQUIPE.map(([id, nom]) => `<button type="button" class="filtre ${metriqueEquipe === id ? "actif" : ""}" data-a="coach-metrique" data-m="${id}" aria-pressed="${metriqueEquipe === id}">${nom}</button>`).join("")}</div>
    ${filtresCategories()}
    <section class="bloc pr-bloc">
      <h2 class="bloc-titre">👥 Équipe · ${echapper(categorieCoach)}</h2>
      <div class="tableau-defilant"><table class="tableau-admin tableau-coach tableau-equipe">
        <thead><tr><th>Joueur</th>${items.map((it) => `<th>${echapper(titreCourt(it)).replace("\n", "<br>")}<br><small>${echapper(it.unite)}</small></th>`).join("")}</tr></thead>
        <tbody>${donnees.map((x, r) => `<tr><td>${boutonJoueur(x.j)}</td>${grille[r].map((v, k) => {
          if (v === null) return `<td class="nombre vide">·</td>`;
          // Score « moins = mieux » (Ladder) : le plus petit est le meilleur (sauf pour le nombre de scores)
          const [mi, ma] = bornes[k], inverse = items[k].moinsMieux && metriqueEquipe !== "n";
          const t = ma > mi ? (inverse ? (ma - v) / (ma - mi) : (v - mi) / (ma - mi)) : 1;
          return `<td class="nombre" style="${fondDegrade(t)}">${t === 1 ? "<strong>" : ""}${metriqueEquipe === "n" ? v : texte1(v)}${t === 1 ? "</strong>" : ""}</td>`;
        }).join("")}</tr>`).join("")}</tbody>
        <tfoot><tr><th>Groupe</th>${groupe.map((v) => `<th class="nombre">${v === null ? "—" : metriqueEquipe === "n" ? v : texte1(v)}</th>`).join("")}</tr></tfoot>
      </table></div>
      <p class="petit">Plus la case est foncée, meilleur est le joueur dans la colonne (le meilleur est en gras). « · » = rien sur la période.</p>
    </section>`;
}

/* ---------- 🏆 Classements : 30 derniers jours ET année ---------- */
// Podium (3 premiers) + « Voir le classement complet » (app.js : classementComplet) ; cle = exo + période
function podiumCoach(lignes, minimum, cle, moinsMieux = false) {
  const p = lignes.filter((x) => x.n >= minimum && x.moy !== null).sort((a, b) => (moinsMieux ? a.moy - b.moy : b.moy - a.moy) || b.n - a.n || a.prenom.localeCompare(b.prenom, "fr"));
  const pasClasses = lignes.filter((x) => x.n > 0 && x.n < minimum).sort((a, b) => a.prenom.localeCompare(b.prenom, "fr")).map((x) => `${x.prenom} (${x.n})`);
  return p.length || pasClasses.length
    ? `<div class="classement-court">${classementComplet(cle, p.map((x) => ({ nom: x.prenom, valeur: `${texte1(x.moy)} <small>· ${x.n} fois</small>`, moi: false })), { nonClasses: pasClasses })}</div>`
    : `<p class="petit">—</p>`;
}
function vueCoachClassements() {
  const donnees = donneesCoach();
  const items = itemsCategorie(categorieCoach);
  return `${filtresCategories()}
    ${items.map((it) => {
      const l30 = donnees.map((x) => { const l = x.scores[it.id].filter(([d]) => d >= depuisJours(30)); return { prenom: nomCoach(x.j), n: l.length, moy: moyenneListe(l) }; });
      const lA = donnees.map((x) => { const s = statsAnnee(x.j, it.id); return { prenom: nomCoach(x.j), n: s ? s.n : 0, moy: s ? s.moy : null, s }; });
      const tout30 = [].concat(...donnees.map((x) => x.scores[it.id].filter(([d]) => d >= depuisJours(30))));
      const rec = lA.filter((x) => x.s).sort((a, b) => (it.moinsMieux ? a.s.record - b.s.record : b.s.record - a.s.record) || a.s.recordD.localeCompare(b.s.recordD))[0];
      const min30 = it.id === "pelz-total" ? 1 : 2, minA = it.id === "pelz-total" ? 1 : 3;
      return `<section class="bloc pr-bloc">
        <h2 class="bloc-titre">${echapper(it.titre)} <small>${echapper(it.unite)}</small></h2>
        <p class="bloc-info">Moyenne du groupe sur 30 jours : ${texte1(moyenneListe(tout30))}${rec ? ` · ⭐ Record de l'année : <strong>${texte1(rec.s.record)}</strong> par ${echapper(rec.prenom)} (${echapper(dateLisible(rec.s.recordD))})` : ""}</p>
        <div class="deux-colonnes">
          <div><h3>30 derniers jours <small>(${min30} score${min30 > 1 ? "s" : ""} min.)</small></h3>${podiumCoach(l30, min30, `c30-${it.id}`, it.moinsMieux)}</div>
          <div><h3>Année ${anneeEnCours()} <small>(${minA} score${minA > 1 ? "s" : ""} min.)</small></h3>${podiumCoach(lA, minA, `can-${it.id}`, it.moinsMieux)}</div>
        </div>
      </section>`;
    }).join("")}`;
}

/* ---------- 🏌️ Pelz : situations de la semaine + historique ---------- */
function vueCoachPelz() {
  const donnees = donneesCoach();
  const lundi = lundiAffiche();
  const lignes = donnees.map((x) => ({ x, pz: pelzSemaineRapport(x.scores, lundi) }))
    .sort((a, b) => (b.pz.total ?? -1) - (a.pz.total ?? -1) || b.pz.n - a.pz.n || a.x.j.prenom.localeCompare(b.x.j.prenom, "fr"));
  // Historique : les 6 dernières semaines (jusqu'à la semaine affichée)
  const semaines = [];
  for (let k = 5; k >= 0; k--) semaines.push(dateEnTexte(ajouterJours(texteEnDate(lundi), -7 * k)));
  return `${navigationSemaine()}
    <section class="bloc pr-bloc">
      <h2 class="bloc-titre">🏌️ Pelz de la semaine (points sur 40)</h2>
      <div class="tableau-defilant"><table class="tableau-admin tableau-coach">
        <thead><tr><th>Joueur</th>${PELZ_SITUATIONS.map((s) => `<th class="nombre th-pelz" title="${echapper(s.nom)}">${echapper(s.court)}</th>`).join("")}<th>Faites</th><th>Total</th></tr></thead>
        <tbody>${lignes.map((l) => `<tr><td>${boutonJoueur(l.x.j)}</td>
          ${PELZ_SITUATIONS.map((s) => l.pz.pts[s.id] !== undefined ? `<td class="nombre case-faite">${l.pz.pts[s.id]}</td>` : `<td class="nombre vide">·</td>`).join("")}
          <td class="nombre">${l.pz.n}/${PELZ_SITUATIONS.length}</td>
          <td class="nombre">${l.pz.total !== null ? `<strong class="statut statut-top">${l.pz.total}</strong>` : "—"}</td></tr>`).join("")}</tbody>
      </table></div>
      <p class="petit">Total sur ${PELZ_MAX_TOTAL} quand les ${PELZ_SITUATIONS.length} situations sont faites dans la semaine (dernier score de chaque situation).</p>
    </section>
    <section class="bloc pr-bloc">
      <h2 class="bloc-titre">📈 Total du Pelz, semaine par semaine</h2>
      <div class="tableau-defilant"><table class="tableau-admin tableau-coach">
        <thead><tr><th>Joueur</th>${semaines.map((s) => `<th class="nombre">${echapper(dateLisible(s))}</th>`).join("")}</tr></thead>
        <tbody>${donnees.map((x) => `<tr><td>${boutonJoueur(x.j)}</td>${semaines.map((s) => {
          const p = pelzSemaineRapport(x.scores, s);
          return p.total !== null ? `<td class="nombre case-faite"><strong>${p.total}</strong></td>` : `<td class="nombre vide">${p.n ? `${p.n}/${PELZ_SITUATIONS.length}` : "·"}</td>`;
        }).join("")}</tr>`).join("")}</tbody>
      </table></div>
      <p class="petit">« 5/8 » = Pelz commencé mais pas fini dans la semaine.</p>
    </section>`;
}

/* ---------- 👤 Joueur : tableau de bord (le reste de la fiche est dans app.js) ---------- */
function blocTableauJoueur(j) {
  const donnees = donneesCoach();
  const x = donnees.find((d) => d.j.uid === j.uid);
  if (!x) return "";
  const depuis30 = depuisJours(30);
  const lignes = ITEMS_ALTUS.filter((it) => x.scores[it.id].length || statsAnnee(j, it.id)).map((it) => {
    const l = x.scores[it.id], m30 = moyenneListe(l.filter(([d]) => d >= depuis30));
    const g30 = moyenneListe([].concat(...donnees.map((d) => d.scores[it.id].filter(([dd]) => dd >= depuis30))));
    const s = statsAnnee(j, it.id), dernier = l[l.length - 1];
    const ecart = m30 !== null && g30 !== null ? m30 - g30 : null;
    return { it, m30, g30, s, dernier, ecart };
  });
  const pz = pelzSemaineRapport(x.scores, lundiDe());
  let derniere = "";
  ITEMS_ALTUS.forEach((it) => { const l = x.scores[it.id]; if (l.length && l[l.length - 1][0] > derniere) derniere = l[l.length - 1][0]; });
  return `<section class="bloc pr-bloc">
    <h2 class="bloc-titre">📊 Tableau de bord de ${echapper(j.prenom)}</h2>
    <p class="bloc-info">Dernière saisie : ${derniere ? echapper(dateLisible(derniere)) : "—"} · Pelz de la semaine : ${pz.n}/${PELZ_SITUATIONS.length}${pz.total !== null ? ` (${pz.total}/${PELZ_MAX_TOTAL})` : ""}</p>
    ${lignes.length ? `<div class="tableau-defilant"><table class="tableau-admin tableau-coach">
      <thead><tr><th>Exo</th><th>Moy. 30 j</th><th>Groupe 30 j</th><th>Écart</th><th>Moy. année</th><th>Record</th><th>Dernier</th></tr></thead>
      <tbody>${lignes.map((r) => `<tr>
        <td>${echapper(r.it.titre)} <small>${echapper(r.it.unite)}</small></td>
        <td class="nombre"><strong>${texte1(r.m30)}</strong></td>
        <td class="nombre">${texte1(r.g30)}</td>
        <td class="nombre">${r.ecart === null ? "—" : `<span class="statut ${r.ecart >= 0 ? "statut-ok" : "statut-alerte"}">${r.ecart >= 0 ? "+" : "−"}${texte1(Math.abs(r.ecart))}</span>`}</td>
        <td class="nombre">${r.s ? texte1(r.s.moy) : "—"}</td>
        <td class="nombre">${r.s ? texte1(r.s.record) : "—"}</td>
        <td class="nombre">${r.dernier ? `${texte1(r.dernier[1])} <small>${echapper(dateLisible(r.dernier[0]))}</small>` : "—"}</td>
      </tr>`).join("")}</tbody>
    </table></div>
    <p class="petit">Écart = sa moyenne des 30 derniers jours moins celle du groupe. Les courbes de chaque exo sont plus bas (📈 Progrès).</p>` : `<p class="petit">Pas encore de score.</p>`}
  </section>`;
}

/* ---------- 🎯 Distances : réussite du groupe ---------- */
// 📏 Test Center Fix du groupe : moyenne par distance de chaque joueur (17/12/2026), lu dans les sauvegardes
let detailsTCGroupe;   // { uid: [détails] }, null = lecture impossible, undefined = pas encore lu
let detailsTCEnLecture = false;
function blocDetailsTCGroupe(joueurs) {
  const duSite = joueurs.filter((j) => j.source !== "classeur");
  if (detailsTCGroupe === undefined && !detailsTCEnLecture && duSite.length) {
    detailsTCEnLecture = true;
    Promise.resolve().then(async () => {
      const erreurs = [];
      const res = await lireSauvegardesCoach(duSite.map((j) => j.uid), erreurs);   // base.js
      detailsTCGroupe = {};
      Object.entries(res).forEach(([uid, s]) => { detailsTCGroupe[uid] = detailsTCValides(s.detailsTC, s.scores); });   // exos-altus.js
      if (erreurs.length === duSite.length) detailsTCGroupe = null;
      detailsTCEnLecture = false;
      afficherVue();
    });
  }
  if (detailsTCGroupe === undefined) return `<section class="bloc pr-bloc"><h2 class="bloc-titre">📏 Test Center Fix par distance</h2><p class="petit">Chargement…</p></section>`;
  if (detailsTCGroupe === null) return `<section class="bloc pr-bloc"><h2 class="bloc-titre">📏 Test Center Fix par distance</h2><p class="petit">Impossible de lire les sauvegardes (réseau ou règles Firebase).</p></section>`;
  const un = (x) => String(Math.round(x * 10) / 10).replace(".", ",");
  return Object.keys(DISTANCES_TC_FIX).map((id) => {
    const lignes = duSite.map((j) => ({ j, l: (detailsTCGroupe[j.uid] || []).filter((z) => z.id === id) })).filter((x) => x.l.length);
    const ds = DISTANCES_TC_FIX[id].filter((m) => lignes.some((x) => x.l.some((z) => z.dist[m] !== undefined)));
    const moy = (l, m) => { const v = l.map((z) => z.dist[m]).filter((v) => v !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    return `<section class="bloc pr-bloc">
      <h2 class="bloc-titre">📏 ${echapper(itemDe(id).titre)} <small>score Trackman moyen par distance</small></h2>
      ${lignes.length ? `<div class="tableau-defilant"><table class="tableau-admin tableau-coach">
        <thead><tr><th>Joueur</th><th>Tests</th>${ds.map((m) => `<th>${m} m</th>`).join("")}</tr></thead>
        <tbody>${lignes.map((x) => `<tr><td>${boutonJoueur(x.j)}</td><td class="nombre">${x.l.length}</td>${ds.map((m) => { const v = moy(x.l, m); return `<td class="nombre">${v === null ? "·" : un(v)}</td>`; }).join("")}</tr>`).join("")}</tbody>
        <tfoot><tr><th>Groupe</th><th class="nombre">${lignes.reduce((t, x) => t + x.l.length, 0)}</th>${ds.map((m) => { const v = moy(lignes.flatMap((x) => x.l), m); return `<th class="nombre">${v === null ? "—" : un(v)}</th>`; }).join("")}</tr></tfoot>
      </table></div>` : `<p class="petit">Personne n'a encore noté le détail par distance de ce test.</p>`}
    </section>`;
  }).join("");
}

function vueCoachDistances() {
  const joueurs = joueursDuRapport();
  const parExo = {};
  joueurs.forEach((j) => Object.entries(j.dist || {}).filter(([exo]) => EXOS_POINTS[exo]).forEach(([exo, parD]) => {
    const config = EXOS_POINTS[exo];
    Object.entries(parD).forEach(([d, [r, t]]) => {
      const texte = config.libelle ? config.libelle(Number(d)) : d;
      const e = (parExo[exo] = parExo[exo] || {});
      const l = (e[texte] = e[texte] || { r: 0, t: 0, joueurs: new Set(), pieds: Infinity });
      l.r += r; l.t += t; l.joueurs.add(j.uid);
      l.pieds = Math.min(l.pieds, config.piedsDe ? config.piedsDe(Number(d)) : Number(d));
    });
  }));
  const exos = Object.keys(parExo).sort((a, b) => EXOS_POINTS[a].nom.localeCompare(EXOS_POINTS[b].nom, "fr"));
  if (!exos.length) return `<section class="bloc pr-bloc"><h2 class="bloc-titre">🎯 Réussite par distance</h2><p class="petit">Pas encore de données : elles arrivent quand les joueurs jouent les exos interactifs du site.</p></section>` + blocDetailsTCGroupe(joueurs);
  return `<p class="semaine-info">Tout le groupe, année ${anneeEnCours()}. Le détail de chaque joueur est dans son onglet 👤 Joueur.</p>
    ${exos.map((exo) => {
      const mot = motReussi(exo);   // exos-points.js
      const tri = Object.entries(parExo[exo]).sort((a, b) => a[1].pieds - b[1].pieds);
      return `<section class="bloc pr-bloc">
        <h2 class="bloc-titre">🎯 ${echapper(EXOS_POINTS[exo].nom)}</h2>
        <table class="table-distances">
          <thead><tr><th>Distance</th><th>${echapper(mot.charAt(0).toUpperCase() + mot.slice(1))}</th><th>Putts</th></tr></thead>
          <tbody>${tri.map(([texte, l]) => {
            const pc = l.t ? Math.round((100 * l.r) / l.t) : 0;
            return `<tr><td>${echapper(texte)}</td><td><span class="barre-pc"><span style="width:${pc}%"></span></span> <strong>${pc} %</strong></td><td>${l.r}/${l.t} <small>· ${l.joueurs.size} j.</small></td></tr>`;
          }).join("")}</tbody>
        </table>
      </section>`;
    }).join("")}
    ${blocDetailsTCGroupe(joueurs)}`;
}

/* ---------- ⚠️ À vérifier : erreurs de saisie et manques ---------- */
// Scores incohérents par joueur : Map(x → [textes]) (⚠️ À vérifier et ☀️ Aujourd'hui)
function scoresAVerifier(donnees) {
  const aujourdhui = dateEnTexte(new Date());
  const parJoueur = new Map();
  const noter = (x, texte) => { if (!parJoueur.has(x)) parJoueur.set(x, []); parJoueur.get(x).push(texte); };
  donnees.forEach((x) => ITEMS_ALTUS.forEach((it) => {
    // Le même exo plusieurs fois le même jour (même score compris) est NORMAL : tout est noté,
    // ce n'est plus signalé (demande de l'utilisateur, 18/12/2026)
    x.scores[it.id].forEach(([d, v]) => {
      const raisons = [];
      if (d < DEBUT_SAISON) raisons.push("date avant la saison");     // classeur.js
      if (d > aujourdhui) raisons.push("date dans le futur");
      if (v > it.max) raisons.push(`au-dessus du maximum (${it.max})`);
      if (!it.id.startsWith("tc-") && !Number.isInteger(v)) raisons.push("score à virgule");
      if (raisons.length) noter(x, `<strong>${echapper(it.titre)}</strong> · ${echapper(dateLisible(d))} : ${echapper(texteScore(it.id, v))} <small>(${raisons.join(", ")})</small>`);
    });
  }));
  return parJoueur;
}
function vueCoachVerifier() {
  const donnees = donneesCoach();
  const parJoueur = scoresAVerifier(donnees);
  const sansScore = donnees.filter((x) => !ITEMS_ALTUS.some((it) => x.scores[it.id].length));
  const pasInscrits = donnees.filter((x) => x.j.source === "classeur");
  const nb = [...parJoueur.values()].reduce((t, l) => t + l.length, 0);
  return `<section class="bloc pr-bloc">
      <h2 class="bloc-titre">⚠️ Scores à vérifier <small>(${nb})</small></h2>
      ${nb ? [...parJoueur.entries()].map(([x, l]) => `<details class="pr-categorie">
        <summary><h3 class="pr-categorie-titre">${echapper(nomCoach(x.j))} <small>(${l.length})</small></h3></summary>
        <ul class="liste-verifier">${l.map((t) => `<li>${t}</li>`).join("")}</ul>
        <button type="button" class="bouton" data-a="coach-ouvrir-joueur" data-uid="${echapper(x.j.uid)}">Ouvrir la fiche pour corriger (✏️ Effacer / ➕ Ajouter)</button>
      </details>`).join("") : `<p class="petit">✅ Rien à signaler : dates et scores cohérents.</p>`}
      <p class="petit">Contrôles : date avant le début de saison (${echapper(dateLisible(DEBUT_SAISON))}) ou dans le futur, score au-dessus du maximum, score à virgule (sauf Test Center). Le même exo plusieurs fois dans la journée est normal (tout est compté). Sur les 30 derniers scores de chaque exo.</p>
    </section>
    <section class="bloc pr-bloc">
      <h2 class="bloc-titre">👀 Joueurs à relancer</h2>
      <p><strong>Sans aucun score :</strong> ${sansScore.length ? sansScore.map((x) => boutonJoueur(x.j)).join(", ") : "personne ✅"}</p>
      <p><strong>Historique du classeur pas encore repris (📄) :</strong> ${pasInscrits.length ? pasInscrits.map((x) => boutonJoueur(x.j)).join(", ") : "personne ✅"}</p>
      <p class="petit">📄 = joueur pas encore inscrit sur le site : son historique du classeur l'attend, il le récupère en choisissant son prénom à l'accueil.</p>
    </section>
    ${blocVerifierSuivi()}`;   // forme.js : balles, sommeil, mesures en retard
}

/* ---------- ☀️ Aujourd'hui (maquette du 06/12/2026) ----------
   L'écran du matin : ce qui demande l'attention du coach, sur une seule page.
   Aucun calcul nouveau : mêmes repères que 💪 Forme (statutForme, statutSommeil,
   statutBalles), ⚠️ À vérifier (scoresAVerifier, mesures en retard), jour par jour
   (travailDuJour) et calendrier (evenementsEntre). Les signaux d'un même joueur sont
   seulement mis côte à côte : pas de score de risque. */
const JOURS_A_VENIR_COACH = 14;
function vueCoachAujourdhui() {
  if (!formesCoach) Promise.resolve().then(chargerFormesCoach);     // forme.js
  if (!prepasCoach) Promise.resolve().then(chargerPrepasCoach);     // prepa.js
  if (!mesuresCoach) Promise.resolve().then(chargerMesuresCoach);   // mesures.js
  const formesOk = formesCoach && !formesCoach.erreur;
  const auj = dateEnTexte(new Date());
  const hier = dateEnTexte(ajouterJours(new Date(), -1));
  const lundi = lundiDe();
  const joueursTous = joueursForme();   // forme.js : sans les coachs
  const joueurs = joueursTous.filter(dansLeFiltre);   // joueurs.js : filtre par groupe (coach seulement)
  const donnees = donneesCoach().filter((x) => joueurs.some((j) => j.uid === x.j.uid));
  const ancienFiltre = filtreJour; filtreJour = "tout";             // travailDuJour suit le filtre du jour par jour
  const lignes = donnees.map((x) => {
    const f = formeDe(x.j);
    const r = f.reponses.find((y) => y.d === auj) || null;
    const st = r ? statutForme(f.reponses, r) : null;
    const ss = statutSommeil(f.reponses);
    const sb = statutBalles(f.reponses, r);
    const signaux = [];
    if (st && st.code !== "vert") signaux.push({ code: st.code, texte: `Forme ${st.texte.toLowerCase()}${st.calibrage ? "*" : ""} · Hooper ${indiceHooper(r)}${st.moy !== null ? ` <small>(habituel ${texte1(st.moy)})</small>` : ""}` });
    if (ss.code === "orange" || ss.code === "rouge") signaux.push({ code: ss.code, texte: `Sommeil 7 j : ${texte1(ss.moy)} h${ss.nuits ? ` <small>· ${ss.nuits} nuit${ss.nuits > 1 ? "s" : ""} &lt; ${SEUIL_SOMMEIL} h</small>` : ""}` });
    if (sb && sb.code !== "vert") signaux.push({ code: sb.code, texte: `${r.balles} balles hier <small>(habituel ${Math.round(sb.moy)})</small>` });
    const t = travailDuJour(x, hier);
    const semaine = ITEMS_ALTUS.reduce((n, it) => n + (it.id === "pelz-total" ? 0 : x.scores[it.id].filter(([d]) => d >= lundi).length), 0);
    return { x, f, r, signaux, hier: t, actifHier: aTravaille(t), semaine, poids: signaux.reduce((p, s) => p + (s.code === "rouge" ? 3 : 1), 0) };
  });
  filtreJour = ancienFiltre;
  const aSurveiller = lignes.filter((l) => l.signaux.length).sort((a, b) => b.poids - a.poids || a.x.j.prenom.localeCompare(b.x.j.prenom, "fr"));
  const sansForme = lignes.filter((l) => !l.r);
  const commentaires = lignes.filter((l) => l.r && l.r.com);
  const actifsHier = lignes.filter((l) => l.actifHier);
  const aRelancer = new Date().getDay() === 1 ? [] : lignes.filter((l) => !l.semaine);   // le lundi, personne n'a encore eu le temps
  const evenements = evenementsEntre(auj, dateEnTexte(ajouterJours(new Date(), JOURS_A_VENIR_COACH)));   // calendrier.js
  const aVerifier = [...scoresAVerifier(donnees).values()].reduce((n, l) => n + l.length, 0);
  const mesuresRetard = alertesMesuresVerifier();   // mesures.js
  const nomJ = (j) => `<button type="button" class="lien-bouton lien-joueur" data-a="coach-ouvrir-joueur" data-uid="${echapper(j.uid)}">${echapper(j.prenom)}</button>`;
  const kpi = (titre, valeur, detail) => `<div class="kpi"><span>${titre}</span><strong>${valeur}</strong><small>${detail}</small></div>`;
  const resumeHier = (t) => [t.exos.length ? `${t.exos.length} exo${t.exos.length > 1 ? "s" : ""}` : "", t.prepa.length || (t.forme && t.forme.prepaMin) ? "prépa" : "",
    t.forme && t.forme.golfMin ? `golf ${texteDuree(t.forme.golfMin)}` : "", t.matchs.length ? "match" : ""].filter(Boolean).join(" · ");
  const prochain = evenements[0];
  return `<p class="bloc-info date-du-jour">${echapper(dateLongueCoach(auj))}</p>
    ${ligneCycleEquipe()}
    <div class="kpis kpis-6">
      ${kpi("Forme remplie", formesOk ? `${lignes.length - sansForme.length} / ${lignes.length}` : "…", formesOk && sansForme.length ? `manquent : ${sansForme.slice(0, 3).map((l) => echapper(l.x.j.prenom)).join(", ")}${sansForme.length > 3 ? "…" : ""}` : "questionnaires du matin")}
      ${kpi("À surveiller", formesOk ? aSurveiller.length : "…", formesOk ? `${aSurveiller.filter((l) => l.signaux.some((s) => s.code === "rouge")).length} avec du rouge` : "chargement")}
      ${formesOk ? (() => {
        const balles = lignes.map((l) => ballesSemaine(l.f.reponses)).filter((v) => v !== null);
        const ecarts = lignes.map((l) => chargeVsNorme(l.f.reponses).ecart).filter((v) => v !== null).sort((a, b) => a - b);
        const med = ecarts.length ? ecarts[Math.floor(ecarts.length / 2)] : null;
        return kpi("Balles de l'équipe, 7 j", balles.length ? balles.reduce((t, v) => t + v, 0).toLocaleString("fr-FR") : "—", `${balles.length} joueur${balles.length > 1 ? "s" : ""} renseigné${balles.length > 1 ? "s" : ""}`)
          + kpi("Charge de l'équipe, 7 j", med === null ? "—" : `${med > 0 ? "▲ +" : med < 0 ? "▼ " : "● "}${med} %`, "médiane des joueurs, chacun / sa norme");
      })() : ""}
      ${kpi("Actifs hier", `${actifsHier.length} / ${lignes.length}`, "exos, prépa ou golf noté")}
      ${kpi("Prochain événement", prochain ? echapper(bientot(prochain) || dateLisible(prochain.debut)) : "—", prochain ? echapper(prochain.titre) : `rien sur ${JOURS_A_VENIR_COACH} jours`)}
    </div>
    <section class="bloc pr-bloc bloc-grille-equipe">
      <h2 class="bloc-titre">👥 L'équipe ce matin</h2>
      ${filtreGroupesEquipe(joueursTous)}
      ${!formesCoach ? `<p class="petit">Chargement des réponses…</p>` : !formesOk ? `<p class="petit">Réponses de la Forme illisibles (règles Firestore « forme » ?).</p>` : grilleEquipe(lignes)}
    </section>
    ${(() => {   // Version 2, étape 3 : « Aujourd'hui, je suis… » (forme.js)
      const indispo = lignes.filter((l) => l.r && l.r.dispo);
      return indispo.length ? `<section class="bloc pr-bloc bloc-commentaires"><h2 class="bloc-titre">📍 Disponibilité du jour</h2>
        <ul class="liste-commentaires">${indispo.map((l) => `<li><strong>${echapper(l.x.j.prenom)}</strong><span>${pastilleStatut(l.r.dispo === "malade" || l.r.dispo === "blesse" ? "rouge" : "gris", texteDispo(l.r.dispo))}</span></li>`).join("")}</ul>
        <p class="petit">Déclaré par le joueur dans la Forme du matin. Les autres sont à l'entraînement (ou n'ont pas encore répondu).</p></section>` : "";
    })()}
    ${formesOk ? blocSanteASuivre(lignes) : ""}
    ${commentaires.length ? `<section class="bloc pr-bloc bloc-commentaires"><h2 class="bloc-titre">💬 Commentaires du matin</h2>
      <ul class="liste-commentaires">${commentaires.map((l) => `<li><strong>${echapper(l.x.j.prenom)}</strong><span>${echapper(l.r.com)}</span></li>`).join("")}</ul></section>` : ""}
    <section class="bloc pr-bloc">
      <h2 class="bloc-titre">📋 Hier · ${echapper(dateLisible(hier))}</h2>
      ${actifsHier.length ? `<ul class="liste-commentaires">${actifsHier.map((l) => `<li><strong>${echapper(l.x.j.prenom)}</strong><span>${resumeHier(l.hier)}</span></li>`).join("")}</ul>` : `<p class="petit">Rien de noté hier.</p>`}
      ${lignes.length > actifsHier.length ? `<p class="petit"><strong>Rien de noté :</strong> ${lignes.filter((l) => !l.actifHier).map((l) => echapper(l.x.j.prenom)).join(", ")}</p>` : ""}
      <button type="button" class="bouton" data-a="coach-voir-hier">Voir le détail (jour par jour)</button>
    </section>
    ${aRelancer.length ? `<section class="bloc pr-bloc">
      <h2 class="bloc-titre">📣 À relancer cette semaine</h2>
      <p>Aucun exo noté depuis lundi : ${aRelancer.map((l) => nomJ(l.x.j)).join(", ")}</p>
    </section>` : ""}
    <section class="bloc pr-bloc bloc-calendrier">
      <h2 class="bloc-titre">🗓️ Dans les ${JOURS_A_VENIR_COACH} prochains jours</h2>
      ${evenements.length ? listeParMois(evenements, false) : `<p class="petit">Rien au calendrier.</p>`}
    </section>
    <section class="bloc pr-bloc">
      <h2 class="bloc-titre">🧹 À faire côté gestion</h2>
      <ul class="liste-verifier">
        <li>Scores à vérifier : <strong>${aVerifier}</strong></li>
        <li>Mesures en retard : <strong>${mesuresRetard.length}</strong>${mesuresRetard.length ? ` <small>(${mesuresRetard.map((m) => echapper(m.j.prenom)).join(", ")})</small>` : ""}</li>
      </ul>
      ${aVerifier || mesuresRetard.length ? `<button type="button" class="bouton" data-a="coach-onglet" data-onglet="c-verifier">Ouvrir ⚠️ À vérifier</button>` : ""}
    </section>`;
}
const dateLongueCoach = (d) => { const t = texteEnDate(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }); return t.charAt(0).toUpperCase() + t.slice(1); };

/* ---------- 👤 Fiche joueur unique (maquette du 06/12/2026) ----------
   Tout sur un joueur au même endroit, en sections repliables : vue d'ensemble, petit jeu,
   forme et charge, prépa, mesures, matchs, à venir, exos donnés, corrections.
   Les données viennent des mêmes lectures que les autres onglets (aucun calcul nouveau). */
const ficheOuverte = new Set();   // sections ouvertes (gardées le temps de la visite) ; tout fermé au départ = fiche courte
document.addEventListener("toggle", (e) => {
  const d = e.target;
  if (d && d.dataset && d.dataset.fiche) { if (d.open) ficheOuverte.add(d.dataset.fiche); else ficheOuverte.delete(d.dataset.fiche); }
}, true);
// Version 2, étape 2 : la fiche est en onglets, chaque partie est affichée ouverte
const sectionFiche = (id, titre, resume, contenu) => `<section class="fiche-panneau" data-fiche="${id}">
  <h3 class="fiche-panneau-titre"><span class="fiche-titre">${titre}</span>${resume ? `<span class="fiche-resume">${resume}</span>` : ""}</h3>
  <div class="fiche-contenu">${contenu}</div></section>`;
const SECTION_A_VENIR = (titre, texte) => `<div class="fiche-section fiche-bientot"><div class="fiche-bientot-tete"><span class="fiche-titre">${titre}</span><span class="statut statut-attente">À construire</span></div><p class="petit">${texte}</p></div>`;

function matchsDuJoueur(j) {
  const annee = String(new Date().getFullYear());
  return ((groupeDonnees && groupeDonnees.matchs) || []).filter((m) => m.date.startsWith(annee) && [m.j1, m.j2].some((p) => slugPrenom(p) === slugPrenom(j.prenom)))
    .sort((a, b) => b.date.localeCompare(a.date));
}
function bilanMatchs(j, l) {
  const s = slugPrenom(j.prenom);
  let v = 0, n = 0, d = 0;
  l.forEach((m) => {
    if (m.gagnant === 0) { n++; return; }
    const gagnant = m.gagnant === 1 ? m.j1 : m.j2;
    if (slugPrenom(gagnant) === s) v++; else d++;
  });
  return { v, n, d };
}

// Haut de la fiche : les chiffres qui comptent, avant le détail
function vueEnsembleJoueur(j) {
  if (!formesCoach) Promise.resolve().then(chargerFormesCoach);
  if (!prepasCoach) Promise.resolve().then(chargerPrepasCoach);
  if (!mesuresCoach) Promise.resolve().then(chargerMesuresCoach);
  const auj = dateEnTexte(new Date());
  const lundi = lundiDe();
  const x = scoresDuRapport([j], {})[0];   // classeur.js
  const f = formeDe(j);
  const r = f.reponses.find((y) => y.d === auj);
  const st = r ? statutForme(f.reponses, r) : null;
  const ss = statutSommeil(f.reponses);
  const exosSemaine = ITEMS_ALTUS.reduce((n, it) => n + (it.id === "pelz-total" ? 0 : x.scores[it.id].filter(([d]) => d >= lundi).length), 0);
  const prepa = prepasCoach && !prepasCoach.erreur ? (prepasCoach[j.uid] || { seances: [] }).seances.filter((s) => s.d >= lundi).length : null;
  const pelz = x.scores["pelz-total"] || [];
  const dernierPelz = pelz[pelz.length - 1];
  const m = bilanMatchs(j, matchsDuJoueur(j));
  const kpi = (titre, valeur, detail) => `<div class="kpi"><span>${titre}</span><strong>${valeur}</strong><small>${detail}</small></div>`;
  return `<div class="kpis kpis-fiche">
      ${kpi("Forme du jour", !formesCoach ? "…" : st ? `<span class="statut statut-forme-${st.code}">${st.texte}</span>` : `<span class="statut statut-attente">Pas remplie</span>`, st ? `Hooper ${indiceHooper(r)}${st.moy !== null ? ` · habituel ${texte1(st.moy)}` : ""}` : f.reponses.length ? `dernière : ${echapper(dateLisible(f.reponses[f.reponses.length - 1].d))}` : "jamais remplie")}
      ${kpi("Sommeil 7 j", ss.moy === null ? "—" : `${texte1(ss.moy)} <small>h</small>`, ss.code === "gris" ? "pas assez de réponses" : ss.code === "vert" ? "dans les repères" : `<span class="statut statut-forme-${ss.code}">${ss.texte}</span>${ss.nuits ? ` ${ss.nuits} nuit${ss.nuits > 1 ? "s" : ""} &lt; ${SEUIL_SOMMEIL} h` : ""}`)}
      ${kpi("Exos cette semaine", `${exosSemaine} <small>/ ${EXOS_ATTENDUS_SEMAINE}</small>`, "repère de la semaine")}
      ${kpi("Prépa cette semaine", prepa === null ? "…" : `${prepa} <small>/ 3</small>`, "séances notées")}
      ${kpi("Dernier Pelz", dernierPelz ? `${dernierPelz[1]} <small>/ ${PELZ_MAX_TOTAL}</small>` : "—", dernierPelz ? echapper(dateLisible(dernierPelz[0])) : "pas encore complet")}
      ${kpi("Matchs de l'année", m.v + m.n + m.d ? `${m.v}-${m.n}-${m.d}` : "—", "victoires · nuls · défaites")}
    </div>
    <button type="button" class="bouton" data-a="coach-rapport-fiche" data-uid="${echapper(j.uid)}">🖨️ Rapport du mois (PDF)</button>`;
}

function sectionFormeJoueur(j) {
  if (!formesCoach) return sectionFiche("forme", "💪 Forme et charge", "chargement…", `<p class="petit">Chargement…</p>`);
  if (formesCoach.erreur) return sectionFiche("forme", "💪 Forme et charge", "", `<p class="petit">Réponses illisibles (règles Firestore « forme » ?).</p>`);
  const f = formeDe(j);
  const derniere = f.reponses[f.reponses.length - 1];
  const depuis7 = dateEnTexte(ajouterJours(new Date(), -7));
  const charge7 = f.reponses.filter((x) => x.d > depuis7).reduce((t, x) => t + chargeJour(x), 0);
  return sectionFiche("forme", "💪 Forme et charge", derniere ? `dernière réponse ${echapper(dateLisible(derniere.d))} · charge 7 j ${nombreUA(charge7)} UA` : "jamais remplie",
    f.reponses.length ? `<h3 class="sous-titre-charge">📊 Charge</h3>${contenuCharge(f.reponses)}<h3 class="sous-titre-charge">📈 Monotonie et contrainte</h3>${blocMonotonie(f.reponses)}<h3 class="sous-titre-charge">7 derniers questionnaires</h3>${tableauReponsesForme(f.reponses, 7)}${blocSanteJoueur(f.reponses)}${blocSuiviSante(j)}`
      : `<p class="petit">${echapper(j.prenom)} n'a encore jamais rempli la Forme du matin.</p>`);
}

function sectionPrepaJoueur(j) {
  if (!prepasCoach) return sectionFiche("prepa", "🏋️ Prépa physique", "chargement…", `<p class="petit">Chargement…</p>`);
  if (prepasCoach.erreur) return sectionFiche("prepa", "🏋️ Prépa physique", "", `<p class="petit">Séances illisibles (règles Firestore « prepa » ?).</p>`);
  const p = prepasCoach[j.uid] || { rm: {}, seances: [] };
  const lundi = lundiDe();
  const semaine = p.seances.filter((s) => s.d >= lundi).length;
  const rm = EXOS_1RM_PRINCIPAUX.filter((n) => p.rm[n]);   // prepa.js
  return sectionFiche("prepa", "🏋️ Prépa physique", `${semaine} / 3 cette semaine · semaine ${semaineProgramme()} du programme`,
    `${p.seances.length ? `<ul class="liste-commentaires">${[...p.seances].reverse().slice(0, 5).map((s) => { const pl = planDe(s.cle); return `<li><strong>${echapper(dateLisible(s.d))}</strong><span>${pl ? `Sem. ${pl.sem} séance ${pl.seance}` : "Séance libre"}${prescAdaptee(s) ? " · ✏️ adaptée" : ""} · ${pastilleRpe(s.rpe)} · ${Math.round(tonnageSeance(s))} kg${s.rem ? `<br><small>💬 ${echapper(s.rem)}</small>` : ""}</span></li>`; }).join("")}</ul>`
      : `<p class="petit">Aucune séance notée.</p>`}
    <p class="petit"><strong>1RM :</strong> ${rm.length ? rm.map((n) => `${echapper(n)} ${virguleA(p.rm[n].kg)} kg`).join(" · ") : "aucun saisi"}</p>
    <button type="button" class="bouton" data-a="coach-voir-prepa" data-uid="${echapper(j.uid)}">Détail des séances (prévu / réalisé)</button>`);
}

function sectionMesuresJoueur(j) {
  if (!mesuresCoach) return sectionFiche("mesures", "📐 Croissance et mobilité", "chargement…", `<p class="petit">Chargement…</p>`);
  if (mesuresCoach.erreur) return sectionFiche("mesures", "📐 Croissance et mobilité", "", `<p class="petit">Mesures illisibles (règles Firestore « mesures » ?).</p>`);
  const doc = mesuresDe(j);
  const der = derniereDe(mesuresCroissance(doc));
  const bilan = derniereDe(bilansMobilite(doc));
  const v = vitesseCroissance(doc.mesures);
  const proch = prochaineMesure(doc);
  const enRetard = proch && proch < dateEnTexte(new Date());
  return sectionFiche("mesures", "📐 Croissance et mobilité", der ? `dernière ${echapper(dateLisible(der.d))}${enRetard ? ` · <span class="statut statut-forme-orange">en retard</span>` : proch ? ` · prochaine ${echapper(dateLisible(proch))}` : ""}` : "aucune mesure",
    `${der ? `<div class="mesures-grille">
        <div class="mesure-case"><span>Taille</span><strong>${texteValeur(champMesure("tailleDebout"), der.valeurs.tailleDebout)}</strong></div>
        <div class="mesure-case"><span>Poids</span><strong>${texteValeur(champMesure("poids"), der.valeurs.poids)}</strong></div>
        <div class="mesure-case"><span>Croissance</span><strong>${v === null ? "—" : `${virguleA(Math.round(v * 100) / 100)} cm/mois`}</strong></div>
        <div class="mesure-case"><span>Maturité</span><strong>${decalageCourt(decalageMaturite(doc, der))}</strong></div>
      </div>
      <p class="petit">${echapper(texteMaturite(decalageMaturite(doc, der)))}.</p>` : `<p class="petit">Pas encore de mesure de croissance.</p>`}
    ${bilan ? `<h3 class="sous-titre-charge">Bilan de mobilité du ${echapper(dateLisible(bilan.d))}</h3>${blocBilanMobilite(bilan)}` : ""}
    <button type="button" class="bouton" data-a="coach-voir-prepa" data-uid="${echapper(j.uid)}">Saisir une mesure</button>`);
}

function sectionMatchsJoueur(j) {
  const l = matchsDuJoueur(j);
  const m = bilanMatchs(j, l);
  return sectionFiche("matchs", "⚔️ Matchs", l.length ? `${m.v} V · ${m.n} N · ${m.d} D` : "aucun cette année",
    l.length ? `<ul class="liste-commentaires">${l.slice(0, 10).map((x) => `<li><strong>${echapper(dateLisible(x.date))}</strong><span>${echapper(texteMatch(x))}${x.parcours ? ` <small>· ${echapper(x.parcours)}</small>` : ""}</span></li>`).join("")}</ul>` : `<p class="petit">Aucun match entré cette année.</p>`);
}

function sectionAVenirJoueur(j) {
  const auj = dateEnTexte(new Date());
  const l = evenementsEntre(auj, dateEnTexte(ajouterJours(new Date(), 60))).filter((e) => concerne(e, j.prenom));
  return sectionFiche("avenir", "🗓️ À venir (60 jours)", l.length ? `${l.length} événement${l.length > 1 ? "s" : ""}` : "rien de prévu",
    l.length ? listeParMois(l, false) : `<p class="petit">Rien au calendrier pour ${echapper(j.prenom)}.</p>`);
}

/* ---------- 📅 Carnet jour par jour d'un joueur (18/12/2026, demande du coach) ----------
   Ce que le joueur a fait chaque jour : exos et scores, Ladder, prépa, golf déclaré dans la
   Forme du lendemain, matchs, ressentis de technique. Même rendu côté coach (fiche du joueur,
   avec TOUS ses scores lus dans sa sauvegarde) et côté joueur (📈 Moi, ses données du téléphone).
   Les jours sans rien de noté sont montrés en gris : on voit la régularité. Aucun calcul nouveau. */
const PERIODES_CARNET = [["7", "7 jours"], ["30", "30 jours"], ["saison", "Saison"]];
let periodeCarnet = "30";
function joursCarnet() {
  const auj = dateEnTexte(new Date());
  const debut = periodeCarnet === "saison" ? DEBUT_SAISON : dateEnTexte(ajouterJours(new Date(), -(Number(periodeCarnet) - 1)));
  const jours = [];
  for (let d = auj; d >= debut; d = dateEnTexte(ajouterJours(texteEnDate(d), -1))) jours.push(d);
  return jours;   // du plus récent au plus ancien
}
// Une journée : { exos: [{it, v, cat}], ladders, prepa, forme (réponse du lendemain), ressentis, matchs }
const journeeActive = (t) => t.exos.length > 0 || t.ladders.length > 0 || t.prepa.length > 0 || t.ressentis.length > 0 || t.matchs.length > 0
  || !!(t.forme && (t.forme.golfMin || t.forme.prepaMin));
function lignesJournee(t, joueur) {
  const rpe = (v) => v === null || v === undefined ? "" : joueur ? ` · RPE ${v}` : ` ${pastilleRpe(v)}`;   // le joueur ne voit pas de couleur
  const l = [];
  COMPARTIMENTS_EXOS.forEach((c) => {
    const e = t.exos.filter((x) => x.cat === c);
    if (e.length) l.push(`<p class="jour-ligne"><span class="jour-cat">${echapper(c)}</span> ${e.map((x) => `${echapper(titreCourtExo(x.it))} <strong>${echapper(texteScore(x.it.id, x.v))}</strong>`).join(" · ")}</p>`);
  });
  if (t.ladders.length) l.push(`<p class="jour-ligne"><span class="jour-cat">Ladder</span> ${t.ladders.map((x) => `${x.de} → ${x.a} m <strong>${x.balles} balles</strong>`).join(" · ")}</p>`);
  t.prepa.forEach((s) => {
    const p = planDe(s.cle);   // prepa.js
    l.push(`<p class="jour-ligne"><span class="jour-cat">Prépa</span> ${p ? `Sem. ${p.sem} · séance ${p.seance}` : "Séance libre"}${rpe(s.rpe)}${s.duree ? ` · ${s.duree} min` : ""}</p>`);
  });
  if (!t.prepa.length && t.forme && t.forme.prepaMin) l.push(`<p class="jour-ligne"><span class="jour-cat">Prépa</span> ${t.forme.prepaMin} min${rpe(t.forme.prepaRpe)}</p>`);
  if (t.forme && t.forme.golfMin) l.push(`<p class="jour-ligne"><span class="jour-cat">Golf</span> ${texteDuree(t.forme.golfMin)}${rpe(t.forme.golfRpe)}${t.forme.balles !== null && t.forme.balles !== undefined ? ` · ${t.forme.balles} balles` : ""}</p>`);
  t.matchs.forEach((m) => l.push(`<p class="jour-ligne"><span class="jour-cat">Match</span> ${echapper(texteMatchRapport(m).replace(/^[^·]*·\s*/, ""))}</p>`));   // rapports.js (sans la date, déjà à gauche)
  t.ressentis.forEach((r) => l.push(`<p class="jour-ligne"><span class="jour-cat">Technique</span> ${echapper(((TECHNIQUES.find(([id]) => id === r.id) || [])[1]) || r.id)} : « ${echapper(r.texte)} »</p>`));
  return l.join("");
}
// Le carnet complet : période, chiffres clés, bande de régularité, puis les jours (par semaine)
function blocCarnet(journee, { joueur = false } = {}) {
  const jours = joursCarnet();
  const liste = jours.map((d) => ({ d, t: journee(d) }));
  const actifs = liste.filter((x) => journeeActive(x.t));
  const nbExos = liste.reduce((n, x) => n + x.t.exos.length + x.t.ladders.length, 0);
  const nbPrepa = liste.filter((x) => x.t.prepa.length || (x.t.forme && x.t.forme.prepaMin)).length;
  const golfMin = liste.reduce((n, x) => n + ((x.t.forme && x.t.forme.golfMin) || 0), 0);
  const kpi = (titre, valeur, detail) => `<div class="kpi"><span>${titre}</span><strong>${valeur}</strong><small>${detail}</small></div>`;
  const niveau = (t) => Math.min(1, (t.exos.length + t.ladders.length) / 6 + (t.prepa.length || (t.forme && t.forme.prepaMin) ? 0.15 : 0) + (t.forme && t.forme.golfMin ? 0.2 : 0));
  const bande = [...liste].reverse().map((x) => `<span class="carnet-case${journeeActive(x.t) ? "" : " vide"}" style="${journeeActive(x.t) ? `background: color-mix(in srgb, var(--accent) ${Math.round(30 + 70 * niveau(x.t))}%, var(--carte))` : ""}" title="${echapper(dateLisible(x.d))}"></span>`).join("");
  // Regroupement par semaine (lundi → dimanche)
  const semaines = [];
  liste.forEach((x) => {
    const l = lundiDe(texteEnDate(x.d));
    if (!semaines.length || semaines[semaines.length - 1].lundi !== l) semaines.push({ lundi: l, jours: [] });
    semaines[semaines.length - 1].jours.push(x);
  });
  // Les jours vides qui se suivent tiennent sur une seule ligne
  const paquets = (l) => l.reduce((acc, x) => {
    const actif = journeeActive(x.t), dernier = acc[acc.length - 1];
    if (!actif && dernier && !dernier.actif) dernier.jours.push(x); else acc.push({ actif, jours: [x] });
    return acc;
  }, []);
  const jourCourt = (d) => { const t = texteEnDate(d).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" }); return t.charAt(0).toUpperCase() + t.slice(1); };
  return `<div class="filtres" role="group" aria-label="Période">${PERIODES_CARNET.map(([p, n]) => `<button type="button" class="filtre ${periodeCarnet === p ? "actif" : ""}" data-a="carnet-periode" data-p="${p}" aria-pressed="${periodeCarnet === p}">${n}</button>`).join("")}</div>
    <div class="kpis kpis-carnet">
      ${kpi("Jours actifs", `${actifs.length} <small>/ ${jours.length}</small>`, "au moins une chose notée")}
      ${kpi("Exos joués", nbExos, `${actifs.length ? (nbExos / Math.max(1, jours.length / 7)).toFixed(0) : 0} par semaine en moyenne`)}
      ${kpi("Prépa", nbPrepa, "jours avec une séance")}
      ${kpi("Golf déclaré", golfMin ? texteDuree(golfMin) : "—", "dans la Forme du matin")}
    </div>
    <div class="carnet-bande" aria-label="Régularité : une case par jour, la plus foncée = la journée la plus remplie">${bande}</div>
    ${semaines.map((s) => {
      const act = s.jours.filter((x) => journeeActive(x.t));
      const ex = s.jours.reduce((n, x) => n + x.t.exos.length + x.t.ladders.length, 0);
      return `<h3 class="carnet-semaine">Semaine du ${echapper(dateLisible(s.lundi))} <small>${act.length} jour${act.length > 1 ? "s" : ""} actif${act.length > 1 ? "s" : ""} · ${ex} exo${ex > 1 ? "s" : ""}</small></h3>
        ${paquets(s.jours).map((p) => p.actif
          ? `<div class="jour-joueur carnet-jour"><div class="jour-prenom"><strong>${echapper(jourCourt(p.jours[0].d))}</strong></div><div>${lignesJournee(p.jours[0].t, joueur)}</div></div>`
          : `<div class="carnet-jour vide"><span>${echapper(jourCourt(p.jours[0].d))}${p.jours.length > 1 ? ` → ${echapper(jourCourt(p.jours[p.jours.length - 1].d))}` : ""}</span><span>Rien de noté${p.jours.length > 1 ? ` (${p.jours.length} jours)` : ""}</span></div>`).join("")}`;
    }).join("")}
    <p class="petit">Le golf et les balles viennent de la Forme du lendemain matin.${joueur ? "" : " Les scores viennent de sa sauvegarde complète (tous ses scores)."}</p>`;
}
// Côté coach : section de la fiche du joueur
function sectionCarnetJoueur(j) {
  const sv = j.source === "classeur" ? null : sauvegardeFicheCoach(j);   // app.js : undefined = en cours, null = illisible
  const complet = sv && Object.values(sv.scores || {}).some((l) => l.length);   // pas encore de sauvegarde : son bilan
  const x = scoresDuRapport([j], complet ? { [j.uid]: sv } : {})[0];    // classeur.js : sans sauvegarde = 30 derniers par exo
  const ladders = (sv && sv.ladders) || [];
  const ancien = filtreJour; filtreJour = "tout";                       // travailDuJour suit le filtre du jour par jour
  const cache = {};
  const journee = (d) => cache[d] || (cache[d] = { ...travailDuJour(x, d), ladders: ladders.filter((l) => l.d === d) });
  const auj = dateEnTexte(new Date());
  const semaine = [...Array(7)].map((_, i) => dateEnTexte(ajouterJours(new Date(), -i))).filter((d) => journeeActive(journee(d))).length;
  const contenu = (sv === undefined ? `<p class="petit">Lecture de tous ses scores… (en attendant : ses 30 derniers par exo)</p>` : !complet && j.source !== "classeur" ? `<p class="petit">${sv === null ? "Sa sauvegarde est illisible" : "Pas encore de sauvegarde complète"} : seuls ses 30 derniers scores par exo sont montrés.</p>` : "")
    + blocCarnet(journee);
  filtreJour = ancien;
  return sectionFiche("carnet", "📅 Jour par jour", `${semaine} jour${semaine > 1 ? "s" : ""} actif${semaine > 1 ? "s" : ""} sur les 7 derniers`, contenu);
}
// Côté joueur : 📈 Moi › Mon carnet (ses données du téléphone)
function blocMonCarnet() {
  const m = moi();
  const scores = lireScores();
  const prepa = maPrepaLocale().seances;   // prepa.js
  const forme = maFormeLocale().reponses;  // forme.js
  const ladders = mesLadders();            // exos-altus.js
  const ressentis = mesConsignes().ressentis;
  const journee = (d) => {
    const exos = [];
    ITEMS_ALTUS.forEach((it) => {
      if (it.id === "pelz-total") return;
      (scores[it.id] || []).forEach((s) => { if (s.d === d) exos.push({ it, v: s.v, cat: categorieRapport(it.id) }); });
    });
    return { exos, ladders: ladders.filter((l) => l.d === d), prepa: prepa.filter((s) => s.d === d), forme: forme.find((r) => r.d === lendemain(d)) || null,
      ressentis: ressentis.filter((r) => r.d === d),
      matchs: ((groupeDonnees && groupeDonnees.matchs) || []).filter((x) => x.date === d && [x.j1, x.j2].some((p) => slugPrenom(p) === slugPrenom(m.prenom))) };
  };
  return `<details class="pr-categorie carnet-moi" ${ficheOuverte.has("mon-carnet") ? "open" : ""} data-fiche="mon-carnet"><summary>📅 Mon carnet jour par jour</summary>${blocCarnet(journee, { joueur: true })}</details>`;
}

/* ---------- ☀️ Aujourd'hui : grille Équipe (18/12/2026, version 2, étape 1) ----------
   Une ligne par joueur, triée « à regarder d'abord » : forme du matin, sommeil 7 j, RPE et charge
   comparés à SA norme, balles, exos, prépa, remplissage 28 j, dernière saisie. Mêmes calculs que
   💪 Forme (forme.js) ; rien de nouveau n'est enregistré. Seuils en haut (à rendre réglables plus tard). */
let SEUIL_RPE_ECART = 1.5;        // RPE moyen des 7 derniers jours : + 1,5 point au-dessus de sa moyenne = orange
let SEUIL_HAUSSE_CHARGE = 25;     // charge par jour (7 j) : + 25 % par rapport à ses 4 semaines d'avant = « Hausse » (information)
let SEUIL_REMPLISSAGE = 60;         // % de formes remplies sur 28 jours sous lequel le chiffre passe en corail (réglable)
const NOMS_HOOPER = { sommeil: "Sommeil", fatigue: "Fatigue", stress: "Stress", courbatures: "Courbatures" };

// RPE moyen (golf et prépa) sur 7 jours, comparé aux 28 jours d'avant (au moins 3 valeurs de chaque côté)
function ecartRpe(reponses) {
  const j7 = dateEnTexte(ajouterJours(new Date(), -7)), j35 = dateEnTexte(ajouterJours(new Date(), -35));
  const valeurs = (l) => l.flatMap((r) => [r.golfMin ? r.golfRpe : null, r.prepaMin ? r.prepaRpe : null]).filter((v) => v !== null);
  const recents = valeurs(reponses.filter((r) => r.d > j7)), avant = valeurs(reponses.filter((r) => r.d <= j7 && r.d > j35));
  if (recents.length < 3 || avant.length < 3) return null;
  const moy = (l) => l.reduce((t, v) => t + v, 0) / l.length;
  const m7 = moy(recents), base = moy(avant), ecart = m7 - base;
  const code = m7 >= SEUILS_RPE.rouge ? "rouge" : ecart >= SEUIL_RPE_ECART ? "orange" : "vert";
  return { m7, base, ecart, code };
}
// Charge par jour des 7 derniers jours comparée à ses 4 semaines d'avant (jours renseignés seulement)
function chargeVsNorme(reponses) {
  const jours = joursCharge(reponses, dateEnTexte(ajouterJours(new Date(), -35)));   // forme.js
  const fin = jours.length - 1;
  const m7 = moyenneCharge(jours, fin, 7, 3);
  const avant = jours.slice(0, Math.max(0, jours.length - 7)).filter((x) => x.rep);
  const base = avant.length >= 10 ? avant.reduce((t, x) => t + x.golf + x.prepa, 0) / avant.length : null;
  const ecart = m7 !== null && base ? Math.round(((m7 - base) / base) * 100) : null;
  return { jours: jours.slice(-7), m7, base, ecart };
}
function miniCharge(c) {
  const max = Math.max(1, c.base || 0, ...c.jours.map((x) => x.golf + x.prepa));
  const barres = c.jours.map((x, i) => {
    const v = x.golf + x.prepa, h = x.rep ? Math.max(2, Math.round(24 * v / max)) : 2;
    return `<rect x="${i * 9}" y="${26 - h}" width="7" height="${h}" rx="2" class="${x.rep ? "mc-barre" : "mc-vide"}"><title>${x.rep ? `${nombreUA(v)} UA` : "pas de réponse"}</title></rect>`;
  }).join("");
  const y = c.base ? 26 - Math.round(24 * c.base / max) : null;
  return `<svg class="mini-charge" width="64" height="28" viewBox="0 0 64 28" aria-hidden="true">${barres}${y !== null ? `<line x1="0" x2="63" y1="${y}" y2="${y}" class="mc-norme"/>` : ""}</svg>`;
}
function remplissage28(reponses) {
  const depuis = dateEnTexte(ajouterJours(new Date(), -28));
  return Math.round((reponses.filter((r) => r.d > depuis).length / 28) * 100);
}
// Dernier jour où le joueur a noté quelque chose (forme, score, prépa)
function derniereSaisie(x, reponses) {
  const dates = [reponses.length ? reponses[reponses.length - 1].d : ""];
  Object.values(x.scores).forEach((l) => { if (l.length) dates.push(l.reduce((m, [d]) => (d > m ? d : m), "")); });
  const p = prepasCoach && !prepasCoach.erreur ? (prepasCoach[x.j.uid] || { seances: [] }).seances : [];
  p.forEach((s) => dates.push(s.d));
  const d = dates.filter(Boolean).sort().pop();
  if (!d) return { texte: "jamais", vieux: true };
  const n = Math.round((texteEnDate(dateEnTexte(new Date())) - texteEnDate(d)) / 86400000);
  return { texte: n <= 0 ? "aujourd'hui" : n === 1 ? "hier" : `il y a ${n} jours`, vieux: n >= 3 };
}
const pastilleStatut = (code, mot) => `<span class="statut ${code === "gris" ? "statut-attente" : `statut-forme-${code}`}">${mot}</span>`;
const jauge = (n, total) => `<span class="jauge"><strong>${n} / ${total}</strong><i style="--p:${Math.min(100, Math.round((100 * n) / total))}%"></i></span>`;

function grilleEquipe(lignes) {
  const lundi = lundiDe();
  const rangs = lignes.map((l) => {
    const rep = l.f.reponses;
    const st = l.r ? statutForme(rep, l.r) : null;
    const ss = statutSommeil(rep);
    const rpe = ecartRpe(rep);
    const ch = chargeVsNorme(rep);
    const prepa = prepasCoach && !prepasCoach.erreur ? (prepasCoach[l.x.j.uid] || { seances: [] }).seances.filter((s) => s.d >= lundi).length : null;
    const der = derniereSaisie(l.x, rep);
    const rem = remplissage28(rep);
    const sante = statutSante(rep);                      // forme.js : santé du lundi (OSTRC-H2)
    const dispo = l.r && l.r.dispo ? l.r.dispo : "";     // forme.js : « Aujourd'hui, je suis… »
    const poids = (st ? { rouge: 30, orange: 10, vert: 0 }[st.code] : 5) + ({ rouge: 3, orange: 1 }[ss.code] || 0)
      + (dispo === "malade" || dispo === "blesse" ? 20 : 0) + ({ rouge: 3, orange: 1 }[sante.code] || 0)
      + (rpe ? { rouge: 3, orange: 1 }[rpe.code] || 0 : 0) + (ch.ecart !== null && ch.ecart >= SEUIL_HAUSSE_CHARGE ? 1 : 0);
    return { l, st, ss, rpe, ch, prepa, der, rem, poids, sante, dispo };
  }).sort((a, b) => b.poids - a.poids || a.l.x.j.prenom.localeCompare(b.l.x.j.prenom, "fr"));
  const cellForme = (g) => {
    if (!g.l.r) return pastilleStatut("gris", "Pas répondu");
    const r = g.l.r;
    const haute = CHAMPS_HOOPER.map(([c]) => c).filter((c) => r[c] >= 5).sort((a, b) => r[b] - r[a])[0];
    return `${pastilleStatut(g.st.code, g.st.texte + (g.st.calibrage ? "*" : ""))}<small>Hooper ${indiceHooper(r)}${g.st.moy !== null ? ` · habituel ${texte1(g.st.moy)}` : ""}</small>${haute ? `<small><strong>${NOMS_HOOPER[haute]} ${r[haute]}</strong></small>` : ""}`;
  };
  const cellSommeil = (ss) => ss.code === "gris" ? `${pastilleStatut("gris", "Pas assez")}<small>${ss.n} réponse${ss.n > 1 ? "s" : ""}</small>`
    : `${pastilleStatut(ss.code, ss.texte)}<small>${texte1(ss.moy)} h · ${ss.nuits} nuit${ss.nuits > 1 ? "s" : ""} &lt; ${SEUIL_SOMMEIL} h</small>`;
  const cellRpe = (rpe) => !rpe ? `<small>—</small>` : `${rpe.code !== "vert" ? pastilleStatut(rpe.code, rpe.code === "rouge" ? "Rouge" : "Orange") : ""}<strong>${rpe.ecart > 0 ? "+" : ""}${texte1(rpe.ecart)}</strong><small>${texte1(rpe.m7)} · hab. ${texte1(rpe.base)}</small>`;
  const cellCharge = (c) => `${c.ecart !== null && c.ecart >= SEUIL_HAUSSE_CHARGE ? pastilleStatut("orange", "Hausse") : ""}<span class="charge-ligne">${miniCharge(c)}<strong>${c.ecart === null ? "—" : `${c.ecart > 0 ? "▲ +" : c.ecart < 0 ? "▼ " : "● "}${c.ecart} %`}</strong></span>`;
  const btn = (j, contenu) => `<button type="button" class="lien-bouton cellule-bouton" data-a="coach-ouvrir-joueur" data-uid="${echapper(j.uid)}">${contenu}</button>`;
  return `<div class="tableau-defile grille-equipe-cadre"><table class="tableau-admin grille-equipe">
    <thead><tr><th>Joueur</th><th>Forme ce matin</th><th>Sommeil 7 j</th><th>RPE 7 j</th><th>Charge 7 j / sa norme</th><th>Balles 7 j</th><th>Exos sem.</th><th>Prépa</th><th>Santé</th><th>Rempl. 28 j</th><th>Dernière saisie</th></tr></thead>
    <tbody>${rangs.map((g) => { const j = g.l.x.j; const grp = groupeDe(j); const b = ballesSemaine(g.l.f.reponses); return `<tr>
      <th scope="row">${boutonJoueur(j)}${grp ? `<small>${echapper(grp)}</small>` : ""}${g.dispo ? `<small>${pastilleStatut(g.dispo === "malade" || g.dispo === "blesse" ? "rouge" : "gris", texteDispo(g.dispo))}</small>` : ""}</th>
      <td data-label="Forme ce matin">${btn(j, cellForme(g))}</td>
      <td data-label="Sommeil 7 j">${cellSommeil(g.ss)}</td>
      <td data-label="RPE 7 j">${cellRpe(g.rpe)}</td>
      <td data-label="Charge 7 j / sa norme">${btn(j, cellCharge(g.ch))}</td>
      <td data-label="Balles 7 j">${b === null ? "—" : b.toLocaleString("fr-FR")}</td>
      <td data-label="Exos sem.">${jauge(g.l.semaine, EXOS_ATTENDUS_SEMAINE)}</td>
      <td data-label="Prépa">${g.prepa === null ? "…" : jauge(g.prepa, 3)}</td>
      <td data-label="Santé">${pastilleStatut(g.sante.code, g.sante.texte)}${g.sante.zone ? `<small>${echapper(g.sante.zone)}</small>` : ""}${texteSuiviSante(g.l.x.j, g.sante)}</td>
      <td data-label="Rempl. 28 j" class="${g.rem < SEUIL_REMPLISSAGE ? "texte-corail" : ""}"><strong>${g.rem} %</strong></td>
      <td data-label="Dernière saisie" class="${g.der.vieux ? "texte-corail" : ""}">${g.der.texte}</td>
    </tr>`; }).join("")}</tbody></table></div>
    <p class="petit">Triés « à regarder d'abord ». Chaque joueur est comparé à SA norme (Hooper 28 j, RPE et charge : ses 4 semaines d'avant). Mini-graphique : une barre par jour, trait corail = sa moyenne habituelle, trait gris en bas = pas de réponse. « Hausse » = charge + ${SEUIL_HAUSSE_CHARGE} % ou plus : une information à discuter, pas un risque. * = ligne de base en construction. Un prénom ou une case ouvre la fiche.</p>`;
}

// Fiche joueur › Charge et forme : santé de la semaine (OSTRC-H2), les 8 dernières semaines (version 2, étape 3)
function blocSanteJoueur(reponses) {
  const l = reponses.filter((r) => r.sante).slice(-8).reverse();
  const tete = `<h3 class="sous-titre-charge">🩺 Santé de la semaine</h3>`;
  if (!l.length) return tete + `<p class="petit">Pas encore de réponse santé (question posée une fois par semaine, le lundi).</p>`;
  return tete + `<div class="tableau-defile"><table class="tableau-admin"><thead><tr><th>Semaine du</th><th>Statut</th><th>Entraînement</th><th>Volume réduit</th><th>Jeu gêné</th><th>Douleurs</th><th>Où / quoi</th><th>Score</th></tr></thead><tbody>
    ${l.map((r) => { const s = r.sante, p = pointsSante(s), imp = s.q[0] === 3 || s.q[1] >= 2 || s.q[2] >= 2; return `<tr>
      <td>${echapper(dateLisible(r.d))}</td><td>${pastilleStatut(imp ? "rouge" : p ? "orange" : "vert", imp ? "Problème important" : p ? "Gêne" : "RAS")}</td>
      ${s.q.map((v, i) => `<td>${echapper(QUESTIONS_SANTE[i][1][v])}</td>`).join("")}<td>${echapper(s.zone) || "—"}</td><td>${p} / 100</td></tr>`; }).join("")}
  </tbody></table></div><p class="petit">Questionnaire OSTRC-H2 (Clarsen et al., 2020) : score de gravité de 0 à 100. « Problème important » = entraînement ou jeu réduits moyennement ou plus.</p>`;
}

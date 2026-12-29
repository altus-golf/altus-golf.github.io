/* =========================================================
   🎯 Séances avec le coach (Version 2, étape 9, 29/12/2026, demande du coach)
   Le coach note une séance faite avec un joueur : date, compartiment (grand jeu, petit jeu,
   putting), club ou situation, ce qui a été fait, ce que le joueur doit retenir, et des
   « données ciblées » : des chiffres Trackman choisis dans une liste (mêmes noms partout =
   courbes dans le temps), ou ajoutés à la main.
   Vue par le COACH (fiche du joueur › Golf, et une ligne dans le Résumé) et par le JOUEUR
   lui-même (📈 Moi › « Mes séances avec le coach »), choix du coach du 29/12/2026.
   En ligne : groupes/ALTUS/seances/<uid> { uid, prenom, maj, seances: [{ id, d, comp, club,
   fait, retenir, donnees: [{ id, nom, unite, v }] }] } — écrit SEULEMENT par les coachs, lu par
   le joueur lui-même et les coachs (règles, bloc « seances »). Joueur sans compte (historique
   importé) : seances/classeur-<prénom>, repris dans son document quand le coach écrit une séance
   après son inscription (comme les mesures).
   Sur le téléphone du joueur : altus-v1:seancesCoach (copie pour les revoir sans réseau).
   Le coach compare lui-même avec les KPI de tournoi (Shot Pattern), hors appli : les chiffres
   sortent dans le rapport Excel (onglet « Séances coach ») et le rapport PDF d'un joueur.
   Actions « sc-… » (ce fichier).
   ========================================================= */

const MAX_SEANCES_COACH = 300;
const MAX_DONNEES_SEANCE = 20;
const COMPARTIMENTS_SEANCE = [["grand-jeu", "Grand jeu"], ["petit-jeu", "Petit jeu"], ["putting", "Putting"]];
// Données Trackman proposées (unités de l'appli : km/h, m, °, rpm). [id, nom, unité, décimales, groupe]
const DONNEES_TRACKMAN = [
  ["vitesse-club", "Vitesse de club", "km/h", 1, "Club"],
  ["attaque", "Angle d'attaque", "°", 1, "Club"],
  ["chemin", "Chemin de club", "°", 1, "Club"],
  ["face", "Angle de face", "°", 1, "Club"],
  ["face-chemin", "Face to path", "°", 1, "Club"],
  ["loft-dyn", "Loft dynamique", "°", 1, "Club"],
  ["spin-loft", "Spin loft", "°", 1, "Club"],
  ["vitesse-balle", "Vitesse de balle", "km/h", 1, "Balle"],
  ["smash", "Smash factor", "", 2, "Balle"],
  ["lancement", "Angle de lancement", "°", 1, "Balle"],
  ["direction", "Direction de départ", "°", 1, "Balle"],
  ["spin", "Spin", "rpm", 0, "Balle"],
  ["axe-spin", "Axe de spin", "°", 1, "Balle"],
  ["carry", "Carry", "m", 1, "Vol"],
  ["total", "Distance totale", "m", 1, "Vol"],
  ["hauteur", "Hauteur max", "m", 1, "Vol"],
  ["atterrissage", "Angle d'atterrissage", "°", 1, "Vol"],
  ["lateral", "Écart latéral", "m", 1, "Résultat"],
  ["proximite", "Distance au trou", "m", 1, "Résultat"],
  ["reussite", "Réussite", "%", 0, "Résultat"],
  ["score-100", "Score Trackman", "/100", 1, "Résultat"],
];
const GROUPES_TRACKMAN = ["Club", "Balle", "Vol", "Résultat"];
const VALEUR_MAX_SEANCE = 100000;

let seancesCoach = null;            // coach : { idDocument: doc normalisé } (ou { erreur: true })
let seancesCoachChargement = false;
let mesSeancesCoach = null;         // joueur : son document
let mesSeancesCoachChargement = false;
let brouillonSeanceCoach = null;    // coach : formulaire ouvert { uid, id?, d, comp, club, fait, retenir, donnees }
let messageSeanceCoach = "";
let compChiffres = "tous";          // compartiment des courbes (coach et joueur)

const donneeTrackman = (id) => DONNEES_TRACKMAN.find(([x]) => x === id) || null;
const nomCompartiment = (c) => (COMPARTIMENTS_SEANCE.find(([x]) => x === c) || [, "Autre"])[1];
const idSeanceCoach = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// « 8,5 », « -2.3 » → nombre ; vide ou faux → null
function nombreSeance(t) {
  const s = String(t ?? "").trim().replace(",", ".").replace(/\s/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) && Math.abs(v) <= VALEUR_MAX_SEANCE ? v : null;
}
// Valeur lisible (virgule, décimales de la donnée)
function texteValeurSeance(x) {
  const t = donneeTrackman(x.id);
  const dec = t ? t[3] : (Number.isInteger(x.v) ? 0 : 1);
  return `${x.v < 0 ? "−" : ""}${Math.abs(x.v).toLocaleString("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: Math.max(dec, Number.isInteger(x.v) ? 0 : 1) })}${x.unite ? (x.unite.startsWith("/") || x.unite === "°" ? "" : "\u00a0") + x.unite : ""}`;
}

/* ---------- Données (reçues en ligne = non fiables) ---------- */
function normaliserDonneeSeance(x) {
  if (!x || typeof x !== "object" || typeof x.v !== "number" || !Number.isFinite(x.v) || Math.abs(x.v) > VALEUR_MAX_SEANCE) return null;
  const t = donneeTrackman(x.id);
  if (t) return { id: t[0], nom: t[1], unite: t[2], v: Math.round(x.v * 100) / 100 };
  if (typeof x.nom !== "string" || !x.nom.trim()) return null;
  return { id: "libre", nom: x.nom.trim().slice(0, 40), unite: typeof x.unite === "string" ? x.unite.trim().slice(0, 12) : "", v: Math.round(x.v * 100) / 100 };
}
function normaliserSeanceCoach(s) {
  if (!s || typeof s !== "object" || typeof s.id !== "string" || !/^[a-z0-9]{6,24}$/.test(s.id) || !jourValide(s.d)) return null;
  const txt = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  return {
    id: s.id, d: s.d,
    comp: COMPARTIMENTS_SEANCE.some(([c]) => c === s.comp) ? s.comp : "grand-jeu",
    club: txt(s.club, 40), fait: txt(s.fait, 1500), retenir: txt(s.retenir, 500),
    donnees: (Array.isArray(s.donnees) ? s.donnees : []).map(normaliserDonneeSeance).filter(Boolean).slice(0, MAX_DONNEES_SEANCE),
  };
}
function normaliserSeancesCoach(doc) {
  const d = doc && typeof doc === "object" ? doc : {};
  const vus = new Set();
  const seances = (Array.isArray(d.seances) ? d.seances : []).map(normaliserSeanceCoach)
    .filter((s) => s && !vus.has(s.id) && vus.add(s.id))
    .sort((a, b) => b.d.localeCompare(a.d)).slice(0, MAX_SEANCES_COACH);
  return { uid: typeof d.uid === "string" ? d.uid : "", prenom: typeof d.prenom === "string" ? d.prenom.slice(0, 30) : "", maj: jourValide(d.maj) ? d.maj : "", seances };
}
const idDocSeances = (j) => (j.source === "classeur" ? "classeur-" + slugPrenom(j.prenom) : j.uid);
// Séances d'un joueur pour le coach : son document + celles notées avant son inscription
function seancesDe(j) {
  if (!seancesCoach || seancesCoach.erreur) return [];
  const propre = (seancesCoach[j.uid] || {}).seances || [];
  const avant = j.source !== "classeur" ? ((seancesCoach["classeur-" + slugPrenom(j.prenom)] || {}).seances || []) : [];
  const ids = new Set(propre.map((s) => s.id));
  return [...propre, ...avant.filter((s) => !ids.has(s.id))].sort((a, b) => b.d.localeCompare(a.d));
}

/* ---------- Lecture / écriture en ligne ---------- */
// Joueur : lit SES séances (à chaque chargerGroupe) ; ne redessine que si quelque chose a changé
async function chargerMesSeancesCoach() {
  const m = moi();
  if (!m || mesSeancesCoachChargement || PRENOMS_COACHS.includes(m.prenom)) return;
  mesSeancesCoachChargement = true;
  let doc = null;
  if (modeDemo()) doc = normaliserSeancesCoach(seancesCoachDemo(baseDemo())[m.uid]);
  else if (await demarrerFirebase()) {
    try { const d = await groupe(m.code).collection("seances").doc(m.uid).get(); doc = normaliserSeancesCoach(d.exists ? d.data() : null); }
    catch (e) { doc = null; }   // pas de réseau, ou bloc « seances » des règles pas encore collé
  }
  if (doc) ecrireStockage("seancesCoach", doc);
  const avant = JSON.stringify(mesSeancesCoach);
  mesSeancesCoach = doc || normaliserSeancesCoach(lireStockage("seancesCoach", null));
  mesSeancesCoachChargement = false;
  if (JSON.stringify(mesSeancesCoach) !== avant) afficherVue();
}
// Coach : les séances de tout le groupe (redessine sauf si on attend seulement le résultat)
async function chargerSeancesCoach(sansDessiner) {
  if (seancesCoachChargement) return;
  seancesCoachChargement = true;
  const res = {};
  let erreur = false;
  if (modeDemo()) Object.entries(seancesCoachDemo(baseDemo())).forEach(([id, f]) => { res[id] = normaliserSeancesCoach(f); });
  else if (await demarrerFirebase()) {
    try { (await groupeCoach(codeCoach()).collection("seances").get()).forEach((doc) => { res[doc.id] = normaliserSeancesCoach(doc.data()); }); }
    catch (e) { erreur = true; }
  } else erreur = true;
  seancesCoach = erreur ? { erreur: true } : res;
  seancesCoachChargement = false;
  if (!sansDessiner) afficherVue();
}
// Écrit TOUTES les séances du joueur dans son document ; les anciennes « classeur-<prénom> » y sont reprises
async function ecrireSeancesDe(j, seances) {
  const id = idDocSeances(j);
  const ancien = j.source !== "classeur" && seancesCoach["classeur-" + slugPrenom(j.prenom)] ? "classeur-" + slugPrenom(j.prenom) : null;
  const doc = { uid: id, prenom: j.prenom, maj: dateEnTexte(new Date()), seances: seances.slice(0, MAX_SEANCES_COACH) };
  if (modeDemo()) {
    const db = baseDemo(); db.seancesCoach = db.seancesCoach || {}; db.seancesCoach[id] = doc;
    if (ancien) delete db.seancesCoach[ancien];
    ecrireStockage("demo", db);
  } else {
    try {
      const g = groupeCoach(codeCoach());
      await g.collection("seances").doc(id).set(doc);
      if (ancien) { try { await g.collection("seances").doc(ancien).delete(); } catch (e) { /* reste lisible, sans doublon (seancesDe) */ } }
    } catch (e) { return "Enregistrement refusé : vérifie que le bloc « seances » a bien été ajouté aux règles Firestore (outils/regles-firestore.txt)."; }
  }
  seancesCoach[id] = normaliserSeancesCoach(doc);
  if (ancien) delete seancesCoach[ancien];
  return "";
}
// Mode démo : 3 séances fictives par joueur du site (pour voir les courbes)
function seancesCoachDemo(db) {
  db.seancesCoach = db.seancesCoach || {};
  let change = false;
  Object.values(db.bilans || {}).forEach((b, k) => {
    if (db.seancesCoach[b.uid] || b.source === "classeur") return;
    const jour = (n) => dateEnTexte(ajouterJours(new Date(), -n));
    const v = (base, pas) => Math.round((base + k * 0.7 + pas) * 10) / 10;
    db.seancesCoach[b.uid] = { uid: b.uid, prenom: b.prenom, maj: jour(2), seances: [
      { id: "demosc1" + k, d: jour(30), comp: "grand-jeu", club: "Driver", fait: "Travail du chemin de club : rail d'alignement, 30 balles.", retenir: "Sentir le club qui arrive de l'intérieur.",
        donnees: [{ id: "vitesse-club", v: v(150, 0) }, { id: "chemin", v: -3.2 }, { id: "face-chemin", v: 2.1 }, { id: "carry", v: v(205, 0) }] },
      { id: "demosc2" + k, d: jour(16), comp: "grand-jeu", club: "Driver", fait: "Même travail, en ajoutant des balles à la cible.", retenir: "Garder la fin de swing tenue.",
        donnees: [{ id: "vitesse-club", v: v(152, 1.5) }, { id: "chemin", v: -1.6 }, { id: "face-chemin", v: 1.2 }, { id: "carry", v: v(209, 2) }] },
      { id: "demosc3" + k, d: jour(2), comp: "grand-jeu", club: "Driver", fait: "Contrôle des réglages, 20 balles sur le Trackman.", retenir: "",
        donnees: [{ id: "vitesse-club", v: v(154, 2) }, { id: "chemin", v: -0.8 }, { id: "face-chemin", v: 0.6 }, { id: "carry", v: v(214, 3) }] },
      { id: "demosc4" + k, d: jour(9), comp: "putting", club: "Putts de 2 m", fait: "Routine et lecture de pente, 50 putts.", retenir: "Toujours lire depuis le bas de la pente.",
        donnees: [{ id: "reussite", v: 60 + k * 3 }, { id: "libre", nom: "Putts rentrés", unite: "/50", v: 30 + k }] },
    ] };
    change = true;
  });
  if (change) ecrireStockage("demo", db);
  return db.seancesCoach;
}

/* ---------- Affichage commun ---------- */
function carteSeanceCoach(s, uid) {
  return `<article class="carte-seance-coach">
    <div class="seance-coach-tete"><strong>${echapper(dateLisible(s.d))}</strong>
      <span class="pastille-theme">${echapper(nomCompartiment(s.comp))}</span>${s.club ? `<span class="petit">${echapper(s.club)}</span>` : ""}</div>
    ${s.fait ? `<p class="seance-coach-fait">${echapper(s.fait)}</p>` : ""}
    ${s.retenir ? `<p class="seance-coach-retenir"><strong>À retenir :</strong> ${echapper(s.retenir)}</p>` : ""}
    ${s.donnees.length ? `<ul class="seance-coach-donnees">${s.donnees.map((x) => `<li><span>${echapper(x.nom)}</span><strong>${echapper(texteValeurSeance(x))}</strong></li>`).join("")}</ul>` : ""}
    ${uid ? `<div class="video-actions"><button type="button" class="bouton" data-a="sc-modifier" data-uid="${echapper(uid)}" data-id="${echapper(s.id)}">✏️ Modifier</button>
      <button type="button" class="bouton danger" data-a="sc-effacer" data-uid="${echapper(uid)}" data-id="${echapper(s.id)}">🗑 Effacer</button></div>` : ""}
  </article>`;
}
// Liste : les 3 dernières, le reste replié
function listeSeancesCoach(seances, uid) {
  if (!seances.length) return "";
  const premieres = seances.slice(0, 3), reste = seances.slice(3);
  return `<div class="liste-seances-coach">${premieres.map((s) => carteSeanceCoach(s, uid)).join("")}</div>
    ${reste.length ? `<details class="mes-matchs"><summary>Séances plus anciennes (${reste.length})</summary><div class="liste-seances-coach">${reste.map((s) => carteSeanceCoach(s, uid)).join("")}</div></details>` : ""}`;
}
// Chiffres suivis : un même chiffre (même nom, même unité, même club) noté dans plusieurs séances
function chiffresSeancesCoach(seances) {
  const g = {};
  [...seances].sort((a, b) => a.d.localeCompare(b.d)).forEach((s) => {
    if (compChiffres !== "tous" && s.comp !== compChiffres) return;
    s.donnees.forEach((x) => {
      const cle = `${x.id === "libre" ? "libre:" + x.nom.toLowerCase() : x.id}|${x.unite}|${s.club.toLowerCase()}`;
      (g[cle] = g[cle] || { nom: x.nom, unite: x.unite, club: s.club, id: x.id, points: [] }).points.push({ d: s.d, v: x.v });
    });
  });
  return Object.values(g);
}
function blocChiffresSeances(seances) {
  if (!seances.some((s) => s.donnees.length)) return "";
  const comps = COMPARTIMENTS_SEANCE.filter(([c]) => seances.some((s) => s.comp === c && s.donnees.length));
  if (compChiffres !== "tous" && !comps.some(([c]) => c === compChiffres)) compChiffres = "tous";
  const suivis = chiffresSeancesCoach(seances);
  const courbes = suivis.filter((c) => c.points.length >= 2);
  const fmt = (c, v) => texteValeurSeance({ id: c.id, unite: c.unite, v });
  return `<div class="chiffres-seances">
    <h3 class="sous-titre">📈 Évolution des chiffres</h3>
    ${comps.length > 1 ? `<nav class="filtres">${[["tous", "Tout"], ...comps].map(([c, n]) => `<button type="button" class="filtre ${compChiffres === c ? "actif" : ""}" data-a="sc-comp-chiffres" data-v="${c}" aria-pressed="${compChiffres === c}">${n}</button>`).join("")}</nav>` : ""}
    ${courbes.length ? `<div class="liste-chiffres-seances">${courbes.map((c) => {
        const p0 = c.points[0], pn = c.points[c.points.length - 1], ecart = Math.round((pn.v - p0.v) * 100) / 100;
        return `<div class="chiffre-suivi">
          <div class="cs-nom"><strong>${echapper(c.nom)}</strong><small>${c.club ? echapper(c.club) + " · " : ""}${c.points.length} séances</small></div>
          <div class="cs-valeurs">${echapper(fmt(c, p0.v))} → <strong>${echapper(fmt(c, pn.v))}</strong>
            <small>${ecart > 0 ? "+" : ecart < 0 ? "−" : ""}${echapper(fmt(c, Math.abs(ecart)))} depuis le ${echapper(dateLisible(p0.d))}</small></div>
          <div class="cs-courbe">${courbeSeances(c.points.map((p) => p.v))}</div></div>`;
      }).join("")}</div>`
      : `<p class="petit">Les courbes apparaissent dès qu'un même chiffre est noté dans deux séances (avec le même club ou la même situation).</p>`}
  </div>`;
}

// Petite courbe : la DERNIÈRE séance mise en avant (pas la plus haute : un angle plus grand n'est pas « mieux »)
function courbeSeances(valeurs) {
  const l = 240, h = 60, m = 6;
  if (valeurs.length < 2) return "";
  const min = Math.min(...valeurs), max = Math.max(...valeurs), ampl = max - min || 1;
  const x = (i) => m + i * (l - 2 * m) / (valeurs.length - 1);
  const y = (v) => h - m - (v - min) / ampl * (h - 2 * m);
  const n = valeurs.length - 1;
  return `<svg class="pr-courbe" viewBox="0 0 ${l} ${h}" aria-hidden="true">
    <polyline points="${valeurs.map((v, i) => `${x(i)},${y(v)}`).join(" ")}" class="pr-ligne"/>
    ${valeurs.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="${i === n ? 4.5 : 2.5}" class="${i === n ? "cs-dernier" : "pr-point"}"/>`).join("")}
  </svg>`;
}

/* ---------- Coach : fiche du joueur ---------- */
function formulaireSeanceCoach(j, seances) {
  const b = brouillonSeanceCoach;
  const auj = dateEnTexte(new Date());
  const choisis = new Set(b.donnees.filter((x) => x.id !== "libre").map((x) => x.id));
  const precedente = seances.find((s) => s.id !== b.id && s.comp === b.comp && s.donnees.length);
  return `<section class="bloc pr-bloc bloc-seance-coach">
    <h2 class="bloc-titre">${b.id ? "✏️ Modifier la séance" : "➕ Nouvelle séance"} · ${echapper(j.prenom)}</h2>
    <p class="petit">${echapper(j.prenom)} verra cette séance dans son onglet 📈 Moi.</p>
    <div class="champs-seance-coach">
      <label>Date<input type="date" class="sc-champ" data-cle="d" value="${echapper(b.d)}" max="${auj}"></label>
      <label>Club ou situation <small>(facultatif)</small><input type="text" class="sc-champ" data-cle="club" maxlength="40" value="${echapper(b.club)}" placeholder="Driver, fer 7, bunker 15 m, putts de 3 m…"></label>
    </div>
    <p class="etiquette-champ">Compartiment</p>
    <nav class="filtres">${COMPARTIMENTS_SEANCE.map(([c, n]) => `<button type="button" class="filtre ${b.comp === c ? "actif" : ""}" data-a="sc-comp" data-v="${c}" aria-pressed="${b.comp === c}">${n}</button>`).join("")}</nav>
    <label>Ce qui a été fait<textarea class="sc-champ" data-cle="fait" maxlength="1500" rows="3" placeholder="Exercice, consignes, nombre de balles…">${echapper(b.fait)}</textarea></label>
    <label>À retenir pour ${echapper(j.prenom)} <small>(facultatif)</small><textarea class="sc-champ" data-cle="retenir" maxlength="500" rows="2">${echapper(b.retenir)}</textarea></label>
    <p class="etiquette-champ">Données ciblées <small>(touche les chiffres à noter)</small></p>
    ${precedente && !b.donnees.length ? `<button type="button" class="bouton" data-a="sc-memes" data-id="${echapper(precedente.id)}">↺ Mêmes chiffres que la séance du ${echapper(dateLisible(precedente.d))}</button>` : ""}
    <div class="groupes-trackman">${GROUPES_TRACKMAN.map((g) => `<div><small>${g}</small><nav class="filtres">${DONNEES_TRACKMAN.filter((t) => t[4] === g).map(([id, nom, unite]) =>
      `<button type="button" class="filtre ${choisis.has(id) ? "actif" : ""}" data-a="sc-donnee" data-id="${id}" aria-pressed="${choisis.has(id)}">${echapper(nom)}${unite ? ` <small>${echapper(unite)}</small>` : ""}</button>`).join("")}</nav></div>`).join("")}</div>
    ${b.donnees.length ? `<div class="lignes-donnees">${b.donnees.map((x, i) => {
      const t = donneeTrackman(x.id);
      return `<div class="ligne-donnee">
        ${t ? `<span class="nom-donnee">${echapper(t[1])}</span>` : `<input type="text" class="sc-libre" data-i="${i}" data-cle="nom" maxlength="40" value="${echapper(x.nom)}" placeholder="Nom du chiffre" aria-label="Nom du chiffre">`}
        <input type="text" inputmode="decimal" class="sc-valeur" data-i="${i}" value="${echapper(x.valeur)}" placeholder="valeur" aria-label="Valeur${t ? " : " + t[1] : ""}">
        ${t ? `<span class="unite-donnee">${echapper(t[2])}</span>` : `<input type="text" class="sc-libre unite-libre" data-i="${i}" data-cle="unite" maxlength="12" value="${echapper(x.unite)}" placeholder="unité" aria-label="Unité">`}
        <button type="button" class="bouton danger" data-a="sc-retirer" data-i="${i}" aria-label="Retirer ce chiffre">✕</button></div>`;
    }).join("")}</div>` : ""}
    ${b.donnees.length < MAX_DONNEES_SEANCE ? `<button type="button" class="lien-bouton" data-a="sc-libre">+ Ajouter un chiffre à la main</button>` : ""}
    ${messageSeanceCoach ? `<p class="erreur">${echapper(messageSeanceCoach)}</p>` : ""}
    <div class="video-actions"><button type="button" class="bouton principal" data-a="sc-enregistrer" data-uid="${echapper(j.uid)}">Enregistrer la séance</button>
      <button type="button" class="bouton" data-a="sc-fermer">Annuler</button></div>
  </section>`;
}
function sectionSeancesJoueur(j) {
  if (!seancesCoach) { Promise.resolve().then(() => chargerSeancesCoach()); return sectionFiche("seances-coach", "🎯 Séances avec le coach", "", `<p class="petit">⏳ Lecture des séances…</p>`); }
  if (seancesCoach.erreur) return sectionFiche("seances-coach", "🎯 Séances avec le coach", "", `<p class="erreur">Les séances n'ont pas pu être lues : le bloc « seances » des règles Firestore (outils/regles-firestore.txt) doit d'abord être collé dans la console Firebase.</p>`);
  const seances = seancesDe(j);
  const ouvert = brouillonSeanceCoach && brouillonSeanceCoach.uid === j.uid;
  const resume = seances.length ? `${seances.length} séance${seances.length > 1 ? "s" : ""} · dernière le ${dateLisible(seances[0].d)}` : "aucune séance notée";
  return sectionFiche("seances-coach", "🎯 Séances avec le coach", echapper(resume),
    (ouvert ? formulaireSeanceCoach(j, seances) : `<button type="button" class="bouton principal" data-a="sc-nouvelle" data-uid="${echapper(j.uid)}">➕ Nouvelle séance</button>`)
    + (!ouvert && messageSeanceCoach ? `<p class="bloc-info">${echapper(messageSeanceCoach)}</p>` : "")
    + (seances.length ? listeSeancesCoach(seances, j.uid) + blocChiffresSeances(seances) : `<p class="petit">Note ici les séances faites avec ${echapper(j.prenom)} : ce qui a été fait et les chiffres Trackman à suivre.</p>`));
}
// Résumé de la fiche : la dernière séance en une ligne
function resumeSeancesJoueur(j) {
  if (!seancesCoach) { Promise.resolve().then(() => chargerSeancesCoach()); return ""; }
  if (seancesCoach.erreur) return "";
  const s = seancesDe(j)[0];
  return sectionFiche("seances-resume", "🎯 Dernière séance avec le coach", s ? echapper(dateLisible(s.d)) : "aucune",
    (s ? `<p>${echapper(nomCompartiment(s.comp))}${s.club ? ` · ${echapper(s.club)}` : ""}${s.fait ? ` · ${echapper(s.fait.length > 120 ? s.fait.slice(0, 120) + "…" : s.fait)}` : ""}</p>` : `<p class="petit">Aucune séance notée.</p>`)
    + `<button type="button" class="bouton" data-a="fiche-onglet" data-o="golf">Voir les séances (onglet Golf)</button>`);
}

/* ---------- Joueur : 📈 Moi ---------- */
function blocMesSeancesCoach() {
  const m = moi();
  if (!m || PRENOMS_COACHS.includes(m.prenom)) return "";
  if (!mesSeancesCoach) {
    mesSeancesCoach = lireStockage("seancesCoach", null) ? normaliserSeancesCoach(lireStockage("seancesCoach", null)) : null;
    if (!mesSeancesCoach) { Promise.resolve().then(chargerMesSeancesCoach); return ""; }
  }
  if (!mesSeancesCoach.seances.length) return "";
  return `<section class="bloc pr-bloc"><h2 class="bloc-titre">🎯 Mes séances avec le coach</h2>
    ${listeSeancesCoach(mesSeancesCoach.seances, null)}${blocChiffresSeances(mesSeancesCoach.seances)}</section>`;
}

/* ---------- Actions ---------- */
// Ce qui est tapé reste dans le brouillon (redessiner ne l'efface pas)
document.addEventListener("input", (e) => {
  const b = brouillonSeanceCoach, t = e.target;
  if (!b || !t.classList) return;
  if (t.classList.contains("sc-champ")) b[t.dataset.cle] = t.value;
  if (t.classList.contains("sc-valeur") && b.donnees[Number(t.dataset.i)]) b.donnees[Number(t.dataset.i)].valeur = t.value;
  if (t.classList.contains("sc-libre") && b.donnees[Number(t.dataset.i)]) b.donnees[Number(t.dataset.i)][t.dataset.cle] = t.value;
});
document.addEventListener("click", async (e) => {
  const bt = e.target.closest("[data-a^='sc-']");
  if (!bt) return;
  const a = bt.dataset.a, b = brouillonSeanceCoach;
  const j = bt.dataset.uid ? groupeDonnees.bilans.find((x) => x.uid === bt.dataset.uid) : null;
  if (a === "sc-comp-chiffres") { compChiffres = bt.dataset.v; return afficherVue(); }
  if (a === "sc-nouvelle" && j) {
    messageSeanceCoach = "";
    brouillonSeanceCoach = { uid: j.uid, id: "", d: dateEnTexte(new Date()), comp: "grand-jeu", club: "", fait: "", retenir: "", donnees: [] };
    return afficherVue();
  }
  if (a === "sc-modifier" && j) {
    const s = seancesDe(j).find((x) => x.id === bt.dataset.id);
    if (!s) return;
    messageSeanceCoach = "";
    brouillonSeanceCoach = { uid: j.uid, id: s.id, d: s.d, comp: s.comp, club: s.club, fait: s.fait, retenir: s.retenir,
      donnees: s.donnees.map((x) => ({ id: x.id, nom: x.nom, unite: x.unite, valeur: String(x.v).replace(".", ",") })) };
    return afficherVue();
  }
  if (a === "sc-effacer" && j) {
    const s = seancesDe(j).find((x) => x.id === bt.dataset.id);
    if (!s || !(await demanderConfirmation(`Effacer la séance du ${dateLisible(s.d)} de ${j.prenom} ?`, "Oui, effacer"))) return;
    const err = await ecrireSeancesDe(j, seancesDe(j).filter((x) => x.id !== s.id));
    messageSeanceCoach = err || "Séance effacée.";
    return afficherVue();
  }
  if (!b) return;
  if (a === "sc-fermer") { brouillonSeanceCoach = null; messageSeanceCoach = ""; return afficherVue(); }
  if (a === "sc-comp") { b.comp = bt.dataset.v; return afficherVue(); }
  if (a === "sc-donnee") {
    const i = b.donnees.findIndex((x) => x.id === bt.dataset.id);
    if (i >= 0) b.donnees.splice(i, 1);
    else if (b.donnees.length < MAX_DONNEES_SEANCE) b.donnees.push({ id: bt.dataset.id, nom: "", unite: "", valeur: "" });
    return afficherVue();
  }
  if (a === "sc-libre" && b.donnees.length < MAX_DONNEES_SEANCE) { b.donnees.push({ id: "libre", nom: "", unite: "", valeur: "" }); return afficherVue(); }
  if (a === "sc-retirer") { b.donnees.splice(Number(bt.dataset.i), 1); return afficherVue(); }
  if (a === "sc-memes") {
    const jb = groupeDonnees.bilans.find((x) => x.uid === b.uid);
    const p = jb ? seancesDe(jb).find((x) => x.id === bt.dataset.id) : null;
    if (p) { b.donnees = p.donnees.map((x) => ({ id: x.id, nom: x.id === "libre" ? x.nom : "", unite: x.id === "libre" ? x.unite : "", valeur: "" })); if (!b.club) b.club = p.club; }
    return afficherVue();
  }
  if (a === "sc-enregistrer" && j) {
    const auj = dateEnTexte(new Date());
    let erreur = "";
    if (!jourValide(b.d) || b.d > auj) erreur = "Choisis la date de la séance (pas dans le futur).";
    const donnees = [];
    if (!erreur) for (const x of b.donnees) {
      const t = donneeTrackman(x.id), nom = t ? t[1] : (x.nom || "").trim();
      const v = nombreSeance(x.valeur);
      if (!t && !nom) { erreur = "Donne un nom à chaque chiffre ajouté à la main (ou retire-le avec ✕)."; break; }
      if (v === null) { erreur = `Écris la valeur de « ${nom} » (un nombre, avec une virgule si besoin) ou retire-la avec ✕.`; break; }
      donnees.push(t ? { id: t[0], v } : { id: "libre", nom: nom.slice(0, 40), unite: (x.unite || "").trim().slice(0, 12), v });
    }
    if (!erreur && !b.fait.trim() && !donnees.length) erreur = "Écris ce qui a été fait ou note au moins un chiffre.";
    if (erreur) { messageSeanceCoach = erreur; return afficherVue(); }
    const s = normaliserSeanceCoach({ id: b.id || idSeanceCoach(), d: b.d, comp: b.comp, club: b.club, fait: b.fait, retenir: b.retenir, donnees });
    const err = await ecrireSeancesDe(j, [s, ...seancesDe(j).filter((x) => x.id !== s.id)].sort((x, y) => y.d.localeCompare(x.d)));
    if (err) { messageSeanceCoach = err; return afficherVue(); }
    brouillonSeanceCoach = null;
    messageSeanceCoach = `✅ Séance du ${dateLisible(s.d)} enregistrée.`;
    return afficherVue();
  }
});

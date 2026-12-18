/* =====================================================================
   joueurs.js — Espace coachs : groupes des joueurs et « Ajouter un joueur »
   (18/12/2026, étape 1 de la version 2, maquette validée par le coach)

   - Groupe d'un joueur (Développement, Double pic…) : choisi dans SA fiche,
     CONFIDENTIEL : réservé aux coachs, le joueur ne le voit jamais.
     Rangé dans un document à part, lu et écrit SEULEMENT par les coachs :
       groupes/ALTUS/prive/joueurs
       { maj, groupes: ["Développement", "Double pic"], joueurs: { <prénom en minuscules>: { groupe, nom, arrivee } } }
     (clé = slugPrenom : marche aussi pour un joueur ajouté qui ne s'est pas encore connecté)
     Règle Firestore : bloc « prive » dans outils/regles-firestore.txt (à recoller dans la console).
   - Ajouter un joueur : crée un bilan vide « classeur-<prénom> » (comme un joueur du classeur
     sans score) → son prénom apparaît tout de suite dans la liste de l'accueil ; quand il se
     connecte et choisit ce prénom, il « récupère » ce bilan (mécanisme existant, classeur.js).
     Naissance et sexe vont dans ses mesures (mesures.js), groupe / nom / arrivée ici.
     Rien n'est jamais effacé : on ajoute seulement des documents.
   ===================================================================== */

const GROUPES_DEFAUT = ["Développement", "Double pic"];
const MAX_GROUPES = 6;
let priveCoach = null;              // document « prive/joueurs » (coach) ; { erreur: true } si illisible
let priveCoachChargement = false;
let groupeFiltre = "";              // filtre de la grille Équipe ("" = tous)
let messageJoueurs = "";
// Version 2, étape 2 (18/12/2026) : entrée « Joueurs » = la liste, puis la fiche en onglets
let listeJoueursCoach = true;       // true = la liste ; false = la fiche du joueur choisi (joueurCoach)
let ongletFiche = "resume";         // onglet ouvert dans la fiche (gardé d'un joueur à l'autre)
const ONGLETS_FICHE = [["resume", "Résumé"], ["jour", "Jour par jour"], ["golf", "Golf"], ["forme", "Charge et forme"],
  ["physique", "Physique"], ["notes", "Exos donnés et message"], ["corrections", "Corrections"]];

/* ---------- Version 2, étape 3 (18/12/2026) : seuils réglables par le coach ----------
   Rangés dans le même document réservé aux coachs (prive/joueurs, champ « seuils »). Sans réglage :
   les valeurs conseillées (celles du guide, sources dans forme.js / coach.js). Seuls les coachs les lisent :
   le joueur ne voit jamais de couleur d'alerte. */
const SEUILS_DEFAUT = { hooperOrange: 1, hooperRouge: 2, sommeil: 8, nuitsOrange: 3, moyOrange: 8, nuitsRouge: 5, moyRouge: 7,
  rpeOrange: 5, rpeRouge: 7, rpeEcart: 1.5, hausseCharge: 25, ballesSemaine: null, remplissage: 60 };
// [min, max, libellé, unité, aide] de chaque seuil (formulaire + contrôle des valeurs reçues en ligne)
const CHAMPS_SEUILS = [
  ["hooperOrange", 0.5, 3, "Forme (Hooper) : orange au-dessus de sa moyenne +", "écart-type", "Hooper et Mackinnon, 1995"],
  ["hooperRouge", 1, 4, "Forme (Hooper) : rouge au-dessus de sa moyenne +", "écarts-types", ""],
  ["sommeil", 6, 10, "Sommeil : repère par nuit", "h", "13-18 ans : 8 à 10 h (Paruthi et al., 2016)"],
  ["nuitsOrange", 1, 7, "Sommeil : orange à partir de", "nuits courtes sur 7", ""],
  ["moyOrange", 5, 10, "Sommeil : orange si la moyenne 7 j passe sous", "h", ""],
  ["nuitsRouge", 1, 7, "Sommeil : rouge à partir de", "nuits courtes sur 7", ""],
  ["moyRouge", 4, 10, "Sommeil : rouge si la moyenne 7 j passe sous", "h", ""],
  ["rpeOrange", 1, 10, "RPE : orange à partir de", "/ 10", "Couleur des RPE (joueur et coach)"],
  ["rpeRouge", 1, 10, "RPE : rouge à partir de", "/ 10", ""],
  ["rpeEcart", 0.5, 5, "RPE 7 j : orange au-dessus de sa moyenne de", "point(s)", ""],
  ["hausseCharge", 5, 100, "Charge 7 j : « Hausse » au-delà de", "% de sa norme", "Une information à discuter, pas un risque (Impellizzeri et al., 2020)"],
  ["ballesSemaine", 100, 5000, "Balles sur 7 jours : signaler au-delà de", "balles", "Vide = pas de seuil (le repère individuel marche sans)"],
  ["remplissage", 10, 100, "Remplissage 28 j : en corail sous", "%", ""],
];
function normaliserSeuils(x) {
  const s = {};
  CHAMPS_SEUILS.forEach(([cle, min, max]) => {
    const v = x && typeof x === "object" ? x[cle] : undefined;
    if (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max) s[cle] = Math.round(v * 10) / 10;
  });
  return s;
}
// Les seuils réglés remplacent les valeurs par défaut des calculs (forme.js, coach.js)
function appliquerSeuils(s) {
  const v = { ...SEUILS_DEFAUT, ...(s || {}) };
  HOOPER_ET_ORANGE = v.hooperOrange; HOOPER_ET_ROUGE = v.hooperRouge;
  SEUIL_SOMMEIL = v.sommeil; SOMMEIL_NUITS_ORANGE = v.nuitsOrange; SOMMEIL_MOY_ORANGE = v.moyOrange; SOMMEIL_NUITS_ROUGE = v.nuitsRouge; SOMMEIL_MOY_ROUGE = v.moyRouge;
  SEUILS_RPE.orange = v.rpeOrange; SEUILS_RPE.rouge = v.rpeRouge; SEUIL_RPE_ECART = v.rpeEcart; SEUIL_HAUSSE_CHARGE = v.hausseCharge;
  SEUIL_BALLES_SEMAINE = v.ballesSemaine; SEUIL_REMPLISSAGE = v.remplissage;
}

function normaliserPrive(x) {
  const d = x && typeof x === "object" ? x : {};
  const texte = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  let groupes = (Array.isArray(d.groupes) ? d.groupes : []).map((g) => texte(g, 30)).filter(Boolean).slice(0, MAX_GROUPES);
  if (!groupes.length) groupes = [...GROUPES_DEFAUT];
  const joueurs = {};
  Object.entries(d.joueurs && typeof d.joueurs === "object" ? d.joueurs : {}).slice(0, 300).forEach(([cle, v]) => {
    if (!/^[a-z0-9-]{1,40}$/.test(cle) || !v || typeof v !== "object") return;
    joueurs[cle] = { groupe: texte(v.groupe, 30), nom: texte(v.nom, 40), arrivee: jourValide(v.arrivee) ? v.arrivee : "" };
    const sante = normaliserSuivisSante(v.sante);          // Version 2, étape 5 : suivi santé (coachs seulement)
    if (sante.length) joueurs[cle].sante = sante;
  });
  return { groupes, joueurs, seuils: normaliserSeuils(d.seuils) };
}

async function chargerPriveCoach() {
  if (priveCoachChargement) return;
  priveCoachChargement = true;
  let res = null;
  if (modeDemo()) res = normaliserPrive(baseDemo().prive);
  else if (await demarrerFirebase()) {
    try {
      const doc = await groupeCoach(codeCoach()).collection("prive").doc("joueurs").get();
      res = normaliserPrive(doc.exists ? doc.data() : null);
    } catch (e) { res = { erreur: true }; }
  } else res = { erreur: true };
  priveCoach = res;
  if (!res.erreur) appliquerSeuils(res.seuils);
  priveCoachChargement = false;
  afficherVue();
}

async function ecrirePriveCoach(p) {
  const enLigne = { maj: dateEnTexte(new Date()), groupes: p.groupes, joueurs: p.joueurs, seuils: p.seuils || {} };
  if (modeDemo()) { const db = baseDemo(); db.prive = enLigne; ecrireStockage("demo", db); }
  else {
    try { await groupeCoach(codeCoach()).collection("prive").doc("joueurs").set(enLigne); }
    catch (e) { return "Enregistrement refusé : colle d'abord le bloc « prive » des règles Firestore (outils/regles-firestore.txt) dans la console Firebase."; }
  }
  priveCoach = normaliserPrive(enLigne);
  appliquerSeuils(priveCoach.seuils);
  return "";
}

// Repère après le prénom : 📄 historique importé du classeur, ⏳ joueur ajouté qui ne s'est pas encore connecté
const marqueJoueur = (j) => (j.source !== "classeur" ? "" : Object.keys(j.hist || {}).length ? " 📄" : " ⏳");
const infosPrive = (j) => (priveCoach && !priveCoach.erreur && priveCoach.joueurs[slugPrenom(j.prenom)]) || null;
const groupeDe = (j) => { const i = infosPrive(j); return i && priveCoach.groupes.includes(i.groupe) ? i.groupe : ""; };

// Fiche joueur (coach) : case « Groupe », visible seulement des coachs
function choixGroupeJoueur(j) {
  if (!priveCoach) { Promise.resolve().then(chargerPriveCoach); return ""; }
  if (priveCoach.erreur) return `<p class="petit">Groupe : colle le bloc « prive » des règles Firestore pour l'activer.</p>`;
  const actuel = groupeDe(j);
  return `<div class="choix-groupe">
    <label>Groupe <select data-groupe-joueur="${echapper(j.uid)}">
      <option value="">Sans groupe</option>
      ${priveCoach.groupes.map((g) => `<option${g === actuel ? " selected" : ""}>${echapper(g)}</option>`).join("")}
    </select></label>
    <small>🔒 Visible seulement des coachs</small>
  </div>`;
}

// Grille Équipe : pastilles de filtre par groupe (rien tant qu'aucun joueur n'a de groupe)
function filtreGroupesEquipe(joueurs) {
  if (!priveCoach) { Promise.resolve().then(chargerPriveCoach); return ""; }
  if (priveCoach.erreur || !joueurs.some((j) => groupeDe(j))) return "";
  const n = (g) => joueurs.filter((j) => (g === "-" ? !groupeDe(j) : groupeDe(j) === g)).length;
  const boutons = [["", `Tous · ${joueurs.length}`], ...priveCoach.groupes.map((g) => [g, `${g} · ${n(g)}`]), ...(n("-") ? [["-", `Sans groupe · ${n("-")}`]] : [])];
  return `<div class="filtres" role="group" aria-label="Groupe">${boutons.map(([g, t]) => `<button type="button" class="filtre ${groupeFiltre === g ? "actif" : ""}" data-a="equipe-groupe" data-g="${echapper(g)}">${echapper(t)}</button>`).join("")}</div>`;
}
const dansLeFiltre = (j) => !groupeFiltre || (groupeFiltre === "-" ? !groupeDe(j) : groupeDe(j) === groupeFiltre);

// ➕ Ajouter un joueur (fiche 👤 Joueur, en haut)
function blocAjouterJoueur() {
  if (!priveCoach) Promise.resolve().then(chargerPriveCoach);
  const groupes = priveCoach && !priveCoach.erreur ? priveCoach.groupes : GROUPES_DEFAUT;
  return `<details class="bloc pr-bloc ajout-joueur"${messageJoueurs ? " open" : ""}>
    <summary class="bloc-titre">➕ Ajouter un joueur</summary>
    ${messageJoueurs ? `<p class="${messageJoueurs.startsWith("✅") ? "petit" : "erreur"}">${echapper(messageJoueurs)}</p>` : ""}
    <div class="ajout-joueur-champs">
      <label class="prepa-champ ajout-large"><span>Prénom affiché</span><input id="aj-prenom" type="text" maxlength="30" autocomplete="off">
        <small>Celui qu'il choisira à la connexion. Deux prénoms identiques : ajouter l'initiale (Tom I, Tom L).</small></label>
      <label class="prepa-champ"><span>Nom <small>(facultatif, coachs seulement)</small></span><input id="aj-nom" type="text" maxlength="40" autocomplete="off"></label>
      <label class="prepa-champ"><span>Naissance (mois)</span><input id="aj-naissance" type="month"></label>
      <label class="prepa-champ"><span>Sexe</span><select id="aj-sexe"><option value="">—</option><option value="F">Fille</option><option value="M">Garçon</option></select></label>
      <label class="prepa-champ"><span>Groupe <small>🔒 coachs seulement</small></span><select id="aj-groupe"><option value="">Sans groupe</option>${groupes.map((g) => `<option>${echapper(g)}</option>`).join("")}</select></label>
      <label class="prepa-champ"><span>Arrivée à l'académie</span><input id="aj-arrivee" type="date"></label>
    </div>
    <button type="button" class="bouton principal action-corail" data-a="joueur-ajouter">Ajouter le joueur</button>
    <p class="petit">Ensuite, envoie-lui : « Ouvre altus-golf.github.io, connecte-toi avec ton compte Google et choisis ton prénom dans la liste. » Rien n'est effacé : on ajoute seulement son nom à la liste.</p>
  </details>`;
}

async function ajouterUnJoueur() {
  const val = (id) => (document.getElementById(id) || { value: "" }).value.trim();
  const prenom = val("aj-prenom").replace(/\s+/g, " ").slice(0, 30);
  const slug = slugPrenom(prenom);
  if (!prenom || !slug) return "Écris le prénom du joueur.";
  if (PRENOMS_COACHS.some((p) => slugPrenom(p) === slug)) return "Ce prénom est celui d'un coach : ajoute l'initiale du nom.";
  if (groupeDonnees.bilans.some((b) => slugPrenom(b.prenom) === slug)) return `« ${prenom} » est déjà dans la liste. Pour un homonyme, ajoute l'initiale du nom (ex. ${prenom} L).`;
  const naissance = val("aj-naissance"), sexe = val("aj-sexe"), arrivee = val("aj-arrivee");
  if (naissance && !moisValide(naissance)) return "Naissance : choisis le mois et l'année.";
  if (arrivee && !jourValide(arrivee)) return "Arrivée : choisis une date.";
  // 1) Bilan vide « classeur-<prénom> » : le prénom apparaît dans la liste de l'accueil
  const b = calculerBilanDepuis("classeur-" + slug, prenom, {}, { lundi: lundiDe(), n: 0 }, null, LIMITE_HIST_CLASSEUR);   // scores.js / app.js
  b.source = "classeur";
  const err = await importerBilans([b]);   // base.js
  if (err) return err;
  // 2) Groupe, nom, arrivée (document réservé aux coachs)
  if (!priveCoach || priveCoach.erreur) await chargerPriveCoach();
  let attention = "";
  if (priveCoach && !priveCoach.erreur) {
    const p = normaliserPrive(priveCoach);
    p.joueurs[slug] = { groupe: val("aj-groupe"), nom: val("aj-nom"), arrivee };
    attention = await ecrirePriveCoach(p);
  } else if (val("aj-groupe") || val("aj-nom") || arrivee) attention = "Groupe, nom et arrivée non enregistrés : colle le bloc « prive » des règles Firestore.";
  // 3) Naissance et sexe dans ses mesures (mesures.js)
  if (naissance || sexe) {
    if (!mesuresCoach) await chargerMesuresCoach();
    if (mesuresCoach && !mesuresCoach.erreur) {
      const j = { uid: b.uid, prenom, source: "classeur" };
      const e2 = await ecrireMesuresDe(j, { ...normaliserMesures(null), naissance, sexe: sexe === "F" || sexe === "M" ? sexe : "" });
      if (e2) attention = attention || e2;
    }
  }
  joueurCoach = b.uid; listeJoueursCoach = false; ongletFiche = "resume";
  return `✅ ${prenom} est ajouté. Il peut se connecter et choisir son prénom.${attention ? " ⚠ " + attention : ""}`;
}

// 👤 Joueurs : la liste (groupe, âge, exos de la semaine, dernière saisie, compte) + ➕ Ajouter un joueur
function vueListeJoueurs(joueurs) {
  if (!formesCoach) Promise.resolve().then(chargerFormesCoach);
  if (!mesuresCoach) Promise.resolve().then(chargerMesuresCoach);
  if (!priveCoach) Promise.resolve().then(chargerPriveCoach);
  const lundi = lundiDe(), auj = dateEnTexte(new Date());
  const visibles = joueurs.filter(dansLeFiltre);
  const donnees = scoresDuRapport(visibles, {});   // classeur.js : scores de chacun (30 derniers par exo)
  const numero = (x) => { const memes = joueurs.filter((y) => slugPrenom(y.prenom) === slugPrenom(x.prenom)); return memes.length > 1 ? `<sup>${memes.indexOf(x) + 1}</sup>` : ""; };
  const lignes = donnees.map((x) => {
    const j = x.j;
    const reponses = formesCoach && !formesCoach.erreur ? formeDe(j).reponses : [];
    const der = derniereSaisie(x, reponses);   // coach.js
    const m = mesuresCoach && !mesuresCoach.erreur ? mesuresDe(j) : null;
    const age = m && m.naissance ? Math.floor(ageDecimal(m.naissance, auj)) : null;
    const exos = ITEMS_ALTUS.reduce((n, it) => n + (it.id === "pelz-total" ? 0 : x.scores[it.id].filter(([d]) => d >= lundi).length), 0);
    const compte = j.source !== "classeur" ? `<span class="statut statut-forme-vert">Connecté</span>`
      : Object.keys(j.hist).length ? `<span class="statut statut-attente">Historique importé</span>` : `<span class="statut statut-forme-orange">En attente de connexion</span>`;
    return `<tr>
      <th scope="row"><button type="button" class="lien-bouton lien-joueur" data-a="coach-ouvrir-joueur" data-uid="${echapper(j.uid)}">${echapper(j.prenom)}${numero(j)}</button></th>
      <td data-label="Groupe">${echapper(groupeDe(j)) || "—"}</td>
      <td data-label="Âge">${age === null ? "—" : `${age} ans`}</td>
      <td data-label="Exos sem.">${exos}</td>
      <td data-label="Dernière saisie" class="${der.vieux ? "texte-corail" : ""}">${der.texte}</td>
      <td data-label="Compte">${compte}</td>
    </tr>`;
  });
  return `<div class="liste-joueurs-page">
    <section class="bloc pr-bloc">
      <h2 class="bloc-titre">👤 ${visibles.length} joueur${visibles.length > 1 ? "s" : ""}</h2>
      ${filtreGroupesEquipe(joueurs)}
      <div class="tableau-defile"><table class="tableau-admin liste-joueurs">
        <thead><tr><th>Joueur</th><th>Groupe</th><th>Âge</th><th>Exos sem.</th><th>Dernière saisie</th><th>Compte</th></tr></thead>
        <tbody>${lignes.join("")}</tbody></table></div>
      <p class="petit">Un prénom ouvre sa fiche. Le groupe et l'âge ne sont visibles que des coachs.</p>
    </section>
    ${blocAjouterJoueur()}
  </div>`;
}

// ⚙️ Réglages › Seuils et groupes
let messageSeuils = "";
function vueCoachSeuils() {
  if (!priveCoach) { Promise.resolve().then(chargerPriveCoach); return `<p class="petit">Chargement…</p>`; }
  if (priveCoach.erreur) return `<section class="bloc pr-bloc"><p class="erreur">Réglages illisibles : colle le bloc « prive » des règles Firestore (outils/regles-firestore.txt) dans la console Firebase.</p></section>`;
  const v = { ...SEUILS_DEFAUT, ...priveCoach.seuils };
  const n = (g) => Object.values(priveCoach.joueurs).filter((x) => x.groupe === g).length;
  return `${messageSeuils ? `<p class="${messageSeuils.startsWith("✅") ? "petit" : "erreur"}">${echapper(messageSeuils)}</p>` : ""}
    <section class="bloc pr-bloc">
      <h2 class="bloc-titre">👥 Groupes</h2>
      <p class="petit">🔒 Visibles seulement des coachs. Le groupe de chaque joueur se choisit dans sa fiche. Renommer un groupe le renomme pour tous ses joueurs ; vider un nom retire ce groupe (ses joueurs passent « sans groupe », rien d'autre n'est effacé).</p>
      <div class="seuils-grille">${priveCoach.groupes.map((g, i) => `<label class="prepa-champ"><span>Groupe ${i + 1} <small>(${n(g)} joueur${n(g) > 1 ? "s" : ""})</small></span><input id="grp-${i}" value="${echapper(g)}" maxlength="30"></label>`).join("")}
        ${priveCoach.groupes.length < MAX_GROUPES ? `<label class="prepa-champ"><span>Nouveau groupe</span><input id="grp-nouveau" maxlength="30" placeholder="ex. Pros"></label>` : ""}</div>
    </section>
    <section class="bloc pr-bloc">
      <h2 class="bloc-titre">🎚️ Seuils des couleurs</h2>
      <p class="petit">Chaque joueur est comparé à SA norme. Les couleurs disent « à regarder », jamais « à arrêter » : la décision reste celle du coach.</p>
      <div class="seuils-liste">${CHAMPS_SEUILS.map(([cle, min, max, lib, unite, aide]) => `<label class="seuil-ligne"><span><strong>${lib}</strong>${aide ? `<small>${aide}</small>` : ""}</span>
        <span class="seuil-valeur"><input id="seuil-${cle}" inputmode="decimal" value="${v[cle] === null ? "" : texte1(v[cle])}" aria-label="${echapper(lib)}"><small>${unite}</small></span></label>`).join("")}</div>
    </section>
    <div class="boutons-ligne"><button type="button" class="bouton principal action-corail" data-a="seuils-enregistrer">Enregistrer</button>
      <button type="button" class="bouton" data-a="seuils-defaut">Revenir aux valeurs conseillées</button></div>`;
}
async function enregistrerSeuils(defaut) {
  const p = normaliserPrive(priveCoach);
  // Groupes : renommer / retirer / ajouter
  const anciens = p.groupes, nouveaux = [];
  anciens.forEach((g, i) => {
    const nv = ((document.getElementById(`grp-${i}`) || { value: g }).value || "").trim().slice(0, 30);
    Object.values(p.joueurs).forEach((x) => { if (x.groupe === g) x.groupe = nv; });
    if (nv && !nouveaux.includes(nv)) nouveaux.push(nv);
  });
  const ajout = ((document.getElementById("grp-nouveau") || { value: "" }).value || "").trim().slice(0, 30);
  if (ajout && !nouveaux.includes(ajout) && nouveaux.length < MAX_GROUPES) nouveaux.push(ajout);
  if (!nouveaux.length) return "Garde au moins un groupe.";
  p.groupes = nouveaux;
  // Seuils
  if (defaut) p.seuils = {};
  else {
    const s = {};
    for (const [cle, min, max, lib] of CHAMPS_SEUILS) {
      const t = ((document.getElementById(`seuil-${cle}`) || { value: "" }).value || "").trim();
      if (t === "") { if (cle === "ballesSemaine") continue; return `${lib} : indique une valeur.`; }
      const val = Number(t.replace(",", "."));
      if (!Number.isFinite(val) || val < min || val > max) return `${lib} : entre ${texte1(min)} et ${texte1(max)}.`;
      s[cle] = val;
    }
    if ((s.hooperRouge ?? 2) <= (s.hooperOrange ?? 1) || (s.rpeRouge ?? 7) <= (s.rpeOrange ?? 5)) return "Le seuil rouge doit être plus haut que le seuil orange.";
    p.seuils = s;
  }
  return (await ecrirePriveCoach(p)) || (defaut ? "✅ Valeurs conseillées remises." : "✅ Réglages enregistrés.");
}

document.addEventListener("click", async (e) => {
  const bouton = e.target.closest("[data-a]");
  if (!bouton) return;
  const a = bouton.dataset.a;
  if (a === "equipe-groupe") { groupeFiltre = bouton.dataset.g || ""; afficherVue(); }
  if (a === "seuils-enregistrer" || a === "seuils-defaut") { messageSeuils = await enregistrerSeuils(a === "seuils-defaut"); afficherVue(); window.scrollTo(0, 0); }
  if (a === "joueurs-liste") { listeJoueursCoach = true; afficherVue(); window.scrollTo(0, 0); }
  if (a === "fiche-onglet") { ongletFiche = bouton.dataset.o; afficherVue(); }
  if (a === "coach-joueur") listeJoueursCoach = false;   // ancienne puce d'un joueur : app.js redessine
  if (a === "joueur-ajouter") {
    bouton.disabled = true;
    messageJoueurs = await ajouterUnJoueur();
    if (messageJoueurs.startsWith("✅")) { await chargerGroupe(); }
    afficherVue();
  }
});

document.addEventListener("change", async (e) => {
  const s = e.target.closest("select[data-groupe-joueur]");
  if (!s || !priveCoach || priveCoach.erreur) return;
  const j = groupeDonnees && groupeDonnees.bilans.find((b) => b.uid === s.dataset.groupeJoueur);
  if (!j) return;
  const p = normaliserPrive(priveCoach);
  const cle = slugPrenom(j.prenom);
  p.joueurs[cle] = { ...(p.joueurs[cle] || { nom: "", arrivee: "" }), groupe: s.value };
  messageCoach = (await ecrirePriveCoach(p)) || `✅ ${j.prenom} : ${s.value || "sans groupe"}.`;
  afficherVue();
});

/* ---------- 🩺 Suivi santé (Version 2, étape 5, 18/12/2026) ----------
   Quand un joueur signale une gêne ou un problème dans la Santé de la semaine (OSTRC-H2),
   le coach note ce qui a été fait : statut + note courte. Rangé dans le document coach
   `prive/joueurs` (joueurs.<prénom>.sante), donc JAMAIS visible du joueur ni des autres :
   aucune nouvelle règle Firestore. « À suivre » = gêne ou problème sans suivi noté depuis. */
const STATUTS_SUIVI_SANTE = [
  ["surveiller", "À surveiller"], ["soins", "Pris en charge (kiné, médecin)"],
  ["reprise", "Reprise progressive"], ["regle", "Réglé"],
];
const MAX_SUIVIS_SANTE = 20;
let messageSuiviSante = "";
const nomStatutSuivi = (id) => (STATUTS_SUIVI_SANTE.find(([k]) => k === id) || ["", ""])[1];
function normaliserSuivisSante(l) {
  return (Array.isArray(l) ? l : []).filter((s) => s && jourValide(s.d) && nomStatutSuivi(s.statut))
    .map((s) => ({ d: s.d, statut: s.statut, note: typeof s.note === "string" ? s.note.trim().slice(0, 300) : "" }))
    .sort((a, b) => a.d.localeCompare(b.d)).slice(-MAX_SUIVIS_SANTE);
}
const suivisSanteDe = (j) => { const i = infosPrive(j); return (i && i.sante) || []; };
// sante = statutSante(reponses) (forme.js). Rend { aSuivre, suivi } :
// aSuivre = gêne ou problème sans suivi noté depuis la réponse ; suivi = dernier suivi encore utile
function etatSuiviSante(j, sante) {
  const l = suivisSanteDe(j);
  const dernier = l[l.length - 1] || null;
  if (sante.code === "rouge" || sante.code === "orange") {
    const depuis = l.filter((s) => s.d >= sante.d);
    return { aSuivre: !depuis.length && !!priveCoach && !priveCoach.erreur, suivi: depuis[depuis.length - 1] || null };
  }
  const recent = dernier && dernier.statut !== "regle" && dernier.d >= dateEnTexte(ajouterJours(new Date(), -30));
  return { aSuivre: false, suivi: recent ? dernier : null };
}
// Petite ligne sous la pastille Santé de la grille Équipe
function texteSuiviSante(j, sante) {
  const e = etatSuiviSante(j, sante);
  if (e.aSuivre) return `<small class="sante-a-suivre">🩺 À suivre</small>`;
  return e.suivi ? `<small>Suivi : ${echapper(nomStatutSuivi(e.suivi.statut))}</small>` : "";
}
// Fiche du joueur › Charge et forme : noter le suivi + historique
function blocSuiviSante(j) {
  if (!priveCoach) { Promise.resolve().then(chargerPriveCoach); return ""; }
  if (priveCoach.erreur) return `<p class="petit">Suivi santé : colle le bloc « prive » des règles Firestore pour l'activer.</p>`;
  const l = [...suivisSanteDe(j)].reverse();
  return `<div class="suivi-sante">
    <h3 class="sous-titre-charge">🩺 Suivi santé <small>🔒 coachs seulement</small></h3>
    <div class="suivi-sante-champs">
      <label class="prepa-champ"><span>Où en est-il ?</span><select id="suivi-sante-statut" class="prepa-select">
        ${STATUTS_SUIVI_SANTE.map(([k, n]) => `<option value="${k}">${echapper(n)}</option>`).join("")}</select></label>
      <label class="prepa-champ prepa-champ-large"><span>Note (ce qui a été fait, consigne)</span>
        <textarea id="suivi-sante-note" rows="2" maxlength="300" class="forme-commentaire" placeholder="ex. vu par le kiné, pas de wedge cette semaine"></textarea></label>
    </div>
    ${messageSuiviSante ? `<p class="${messageSuiviSante.startsWith("✅") ? "bloc-info" : "erreur"}">${echapper(messageSuiviSante)}</p>` : ""}
    <button type="button" class="bouton principal" data-a="sante-suivi" data-uid="${echapper(j.uid)}">Noter le suivi d'aujourd'hui</button>
    ${l.length ? `<ul class="liste-commentaires liste-suivis">${l.map((s) => `<li><strong>${echapper(dateLisible(s.d))}</strong><span>${echapper(nomStatutSuivi(s.statut))}${s.note ? ` · ${echapper(s.note)}` : ""}</span></li>`).join("")}</ul>`
      : `<p class="petit">Aucun suivi noté pour l'instant.</p>`}
  </div>`;
}
async function enregistrerSuiviSante(uid) {
  const j = groupeDonnees && groupeDonnees.bilans.find((b) => b.uid === uid);
  if (!j || !priveCoach || priveCoach.erreur) return "Suivi non enregistré : document coach illisible.";
  const statut = (document.getElementById("suivi-sante-statut") || {}).value;
  const note = ((document.getElementById("suivi-sante-note") || {}).value || "").trim().slice(0, 300);
  if (!nomStatutSuivi(statut)) return "Choisis où en est le joueur.";
  const p = normaliserPrive(priveCoach);
  const cle = slugPrenom(j.prenom);
  const x = p.joueurs[cle] || { groupe: "", nom: "", arrivee: "" };
  const auj = dateEnTexte(new Date());
  // Un suivi par jour : noter à nouveau le même jour remplace celui du jour
  x.sante = normaliserSuivisSante([...(x.sante || []).filter((s) => s.d !== auj), { d: auj, statut, note }]);
  p.joueurs[cle] = x;
  return (await ecrirePriveCoach(p)) || `✅ Suivi noté pour ${j.prenom}.`;
}
// Page 👥 Équipe : joueurs avec une gêne ou un problème sans suivi noté depuis
function blocSanteASuivre(lignes) {
  const l = lignes.map((x) => ({ j: x.x.j, s: statutSante(x.f.reponses) }))
    .filter((x) => (x.s.code === "rouge" || x.s.code === "orange") && etatSuiviSante(x.j, x.s).aSuivre)
    .sort((a, b) => (a.s.code === "rouge" ? 0 : 1) - (b.s.code === "rouge" ? 0 : 1));
  if (!l.length) return "";
  return `<section class="bloc pr-bloc bloc-commentaires"><h2 class="bloc-titre">🩺 Santé à suivre</h2>
    <ul class="liste-commentaires">${l.map((x) => `<li><strong>${echapper(x.j.prenom)}</strong><span>${pastilleStatut(x.s.code, x.s.texte)} ${x.s.zone ? echapper(x.s.zone) + " · " : ""}répondu le ${echapper(dateLisible(x.s.d))}
      <button type="button" class="lien-bouton" data-a="coach-ouvrir-joueur" data-uid="${echapper(x.j.uid)}" data-onglet="forme">Noter le suivi</button></span></li>`).join("")}</ul>
    <p class="petit">Gêne ou problème signalé dans la Santé de la semaine (OSTRC-H2), sans suivi noté depuis. Le suivi reste entre coachs.</p></section>`;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-a='sante-suivi']");
  if (!b) return;
  b.disabled = true;
  messageSuiviSante = await enregistrerSuiviSante(b.dataset.uid);
  afficherVue();
});


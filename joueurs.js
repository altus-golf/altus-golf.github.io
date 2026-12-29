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
  ["physique", "Physique"], ["sport", "Sport-études"], ["notes", "Exos donnés et message"], ["corrections", "Corrections"]];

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


/* =========================================================
   🎓 Sport-études (Version 2, étape 7, 29/12/2026)
   Objectifs et observations du coach, assiduité (retards, absences, heures individuelles)
   et BULLETIN MENSUEL aux parents (critères définis avec Maxime, Sourour et Donat).
   COACHS SEULEMENT : groupes/ALTUS/suivi/<prénom> (slugPrenom, comme prive/joueurs)
   { maj, prenom, observations, objectifs, assiduite, heures, bulletins } — nouveau bloc « suivi »
   des règles Firestore. Le joueur ne voit rien de tout ça dans l'appli.
   Bulletin (choix du coach) : pas de résultats ni d'index, pas de moyenne de sommeil, pas d'Acadomia ;
   assiduité = retards et absences seulement ; exercices du mois / 60 attendus (« assez / pas assez ») ;
   nombre de questionnaires de forme remplis, sans appréciation ; commentaires plutôt que des notes ;
   pas de coach référent (« l'équipe ALTUS ») ; phrase de fin « nous nous tenons à votre disposition ».
   ========================================================= */
const DOMAINES_OBS = [["grand-jeu", "Grand jeu"], ["petit-jeu", "Petit jeu"], ["putting", "Putting"], ["physique", "Physique"], ["mental", "Mental"], ["savoir-etre", "Savoir-être"]];
const EXOS_ATTENDUS_MOIS = 60;            // ≈ 15 par semaine (engagement ALTUS)
const HEURES_INDIV_SEMAINE = 2;           // 2 h d'individuel minimum par semaine, en plus des exercices
const MAX_OBSERVATIONS = 300, MAX_ASSIDUITE = 300, MAX_KPI_BULLETIN = 6;
let suiviCoach = null;                    // { slug: doc } ou { erreur: true }
let suiviChargement = false;
let messageSuivi = "";
let moisBulletin = null;                  // « AAAA-MM » affiché dans la fiche
let domaineObs = "grand-jeu";

const nomDomaineObs = (id) => (DOMAINES_OBS.find(([k]) => k === id) || ["", "Autre"])[1];
const moisDe = (d) => d.slice(0, 7);
const nomMoisBulletin = (m) => { const t = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" }); return t.charAt(0).toUpperCase() + t.slice(1); };
const finDuMois = (m) => dateEnTexte(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0));
// Bulletin proposé : le mois dernier jusqu'au 10, ensuite le mois en cours
const moisBulletinParDefaut = () => { const a = new Date(); return a.getDate() <= 10 ? dateEnTexte(new Date(a.getFullYear(), a.getMonth() - 1, 1)).slice(0, 7) : dateEnTexte(a).slice(0, 7); };
const idSuivi = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

function normaliserSuivi(v, prenom) {
  const t = (x, n) => (typeof x === "string" ? x.trim().slice(0, n) : "");
  const l = (x, n) => (Array.isArray(x) ? x : []).filter((e) => e && typeof e === "object").slice(-n);
  const bulletins = {};
  Object.entries(v && v.bulletins && typeof v.bulletins === "object" ? v.bulletins : {}).forEach(([m, b]) => {
    if (!/^\d{4}-\d{2}$/.test(m) || !b || typeof b !== "object") return;
    bulletins[m] = {
      statut: b.statut === "pret" ? "pret" : "brouillon",
      communaute: t(b.communaute, 600), chambre: t(b.chambre, 400), salleCommune: t(b.salleCommune, 400), coucher: t(b.coucher, 400),
      grandJeu: t(b.grandJeu, 600), petitJeu: t(b.petitJeu, 600), putting: t(b.putting, 600), prepa: t(b.prepa, 600),
      objectif: t(b.objectif, 400), travaille: t(b.travaille, 600), progression: t(b.progression, 600),
      continuer: b.continuer === "oui" || b.continuer === "non" ? b.continuer : "",
      kpis: l(b.kpis, MAX_KPI_BULLETIN).map((k) => ({ nom: t(k.nom, 50), avant: t(k.avant, 20), maintenant: t(k.maintenant, 20), objectif: t(k.objectif, 20) })).filter((k) => k.nom),
      maj: jourValide(b.maj) ? b.maj : "",
    };
  });
  const garderMois = Object.keys(bulletins).sort().slice(-24);
  return {
    prenom: t(v && v.prenom, 30) || prenom || "",
    observations: l(v && v.observations, MAX_OBSERVATIONS).filter((o) => jourValide(o.d) && t(o.texte, 600))
      .map((o) => ({ id: t(o.id, 20) || idSuivi(), d: o.d, domaine: DOMAINES_OBS.some(([k]) => k === o.domaine) ? o.domaine : "savoir-etre", texte: t(o.texte, 600) })),
    objectifs: l(v && v.objectifs, 30).filter((o) => jourValide(o.d) && t(o.texte, 400))
      .map((o) => ({ id: t(o.id, 20) || idSuivi(), d: o.d, texte: t(o.texte, 400), cycle: t(o.cycle, 20) })),
    assiduite: l(v && v.assiduite, MAX_ASSIDUITE).filter((a) => jourValide(a.d) && (a.type === "retard" || a.type === "absence"))
      .map((a) => ({ id: t(a.id, 20) || idSuivi(), d: a.d, type: a.type, minutes: Number.isInteger(a.minutes) && a.minutes > 0 && a.minutes <= 600 ? a.minutes : null, motif: t(a.motif, 120) })),
    heures: l(v && v.heures, 60).filter((h) => jourValide(h.lundi) && typeof h.h === "number" && h.h >= 0 && h.h <= 60).map((h) => ({ lundi: h.lundi, h: Math.round(h.h * 4) / 4 })),
    bulletins: Object.fromEntries(garderMois.map((m) => [m, bulletins[m]])),
  };
}
const suiviDe = (j) => (suiviCoach && !suiviCoach.erreur && suiviCoach[slugPrenom(j.prenom)]) || normaliserSuivi(null, j.prenom);

async function chargerSuiviCoach() {
  if (suiviChargement) return;
  suiviChargement = true;
  let res = {};
  if (modeDemo()) {
    const db = baseDemo();
    if (!db.suivi) { db.suivi = suiviDemo(); ecrireStockage("demo", db); }
    Object.entries(db.suivi).forEach(([k, v]) => { res[k] = normaliserSuivi(v); });
  } else if (await demarrerFirebase()) {
    try {
      const snap = await groupeCoach(codeCoach()).collection("suivi").get();
      snap.forEach((doc) => { res[doc.id] = normaliserSuivi(doc.data()); });
    } catch (e) { res = { erreur: true }; }
  } else res = { erreur: true };
  suiviCoach = res;
  suiviChargement = false;
  afficherVue();
}
async function ecrireSuiviDe(j, suivi) {
  const cle = slugPrenom(j.prenom);
  const enLigne = { maj: dateEnTexte(new Date()), ...normaliserSuivi({ ...suivi, prenom: j.prenom }) };
  if (modeDemo()) { const db = baseDemo(); db.suivi = { ...(db.suivi || {}), [cle]: enLigne }; ecrireStockage("demo", db); }
  else {
    try { await groupeCoach(codeCoach()).collection("suivi").doc(cle).set(enLigne); }
    catch (e) { return "Enregistrement refusé : il faut d'abord le bloc « suivi » des règles Firestore (document pour le responsable Firebase)."; }
  }
  suiviCoach = { ...(suiviCoach || {}), [cle]: normaliserSuivi(enLigne) };
  return "";
}
// Démo : quelques observations et retards pour les 2 premiers joueurs
function suiviDemo() {
  const res = {};
  const j = (k) => dateEnTexte(ajouterJours(new Date(), -k));
  const joueurs = Object.values(baseDemo().bilans || {}).filter((b) => b && b.prenom).slice(0, 2);
  joueurs.forEach((b, i) => {
    res[slugPrenom(b.prenom)] = {
      prenom: b.prenom,
      observations: [{ id: "o1", d: j(12), domaine: "putting", texte: "Routine plus stable, garde la tête immobile." }, { id: "o2", d: j(5), domaine: "savoir-etre", texte: i ? "Trop de temps sur le téléphone pendant l'atelier, à discuter." : "Impliqué et attentif, aide les plus jeunes." }],
      objectifs: [{ id: "b1", d: j(20), texte: "Gagner en régularité au chipping (Pelz ≥ 24/40).", cycle: "" }],
      assiduite: i ? [{ id: "a1", d: j(8), type: "retard", minutes: 15, motif: "réveil" }, { id: "a2", d: j(3), type: "absence", minutes: null, motif: "malade" }] : [],
      heures: [{ lundi: lundiDe(texteEnDate(j(7))), h: 2.5 }, { lundi: lundiDe(), h: 1 }],
      bulletins: {},
    };
  });
  return res;
}

// Chiffres du mois calculés par l'appli (repris dans le bulletin)
function chiffresDuMois(j, m) {
  const du = `${m}-01`, auMois = finDuMois(m), auj = dateEnTexte(new Date());
  const au = auMois < auj ? auMois : auj;
  const enCours = auMois >= auj;
  const s = suiviDe(j);
  const ass = s.assiduite.filter((a) => moisDe(a.d) === m);
  // Sauvegarde complète si le joueur en a une (lecture à la demande, app.js) ; sinon ses 30 derniers scores du bilan
  const lue = j.source === "classeur" ? null : sauvegardeFicheCoach(j);
  const sv = lue && Object.values(lue.scores || {}).some((l) => l && l.length) ? lue : null;
  const x = scoresDuRapport([j], sv ? { [j.uid]: sv } : {})[0];   // classeur.js
  const exos = ITEMS_ALTUS.filter((it) => it.id !== "pelz-total").reduce((t, it) => t + x.scores[it.id].filter(([d]) => d >= du && d <= au).length, 0);
  const jours = Math.round((texteEnDate(au) - texteEnDate(du)) / 864e5) + 1, joursMois = Number(auMois.slice(8, 10));
  const attendus = enCours ? Math.round(EXOS_ATTENDUS_MOIS * jours / joursMois) : EXOS_ATTENDUS_MOIS;
  const heures = s.heures.filter((h) => moisDe(h.lundi) === m);
  const formes = formesCoach && !formesCoach.erreur ? formeDe(j).reponses.filter((r) => moisDe(r.d) === m).length : null;   // forme.js
  return {
    retards: ass.filter((a) => a.type === "retard"), absences: ass.filter((a) => a.type === "absence"),
    exos, attendus, assez: exos >= attendus, complet: x.complet, enCours, jours,
    heures: heures.reduce((t, h) => t + h.h, 0), semainesHeures: heures.length, formes,
  };
}

/* ---------- Fiche du joueur › 🎓 Sport-études ---------- */
function sectionSportEtudesJoueur(j) {
  if (!suiviCoach) { Promise.resolve().then(chargerSuiviCoach); return `<p class="petit">⏳ Lecture du suivi…</p>`; }
  if (!formesCoach) Promise.resolve().then(chargerFormesCoach);   // forme.js (questionnaires du mois)
  if (suiviCoach.erreur) return `<p class="erreur">Le suivi sport-études n'a pas pu être lu : il faut d'abord le bloc « suivi » des règles Firestore (document pour le responsable Firebase).</p>`;
  const s = suiviDe(j);
  const msg = messageSuivi ? `<p class="${messageSuivi.startsWith("✅") ? "bloc-info" : "erreur"}">${echapper(messageSuivi)}</p>` : "";
  const auj = dateEnTexte(new Date());
  // 🎯 Objectifs et observations
  const cycle = typeof cycleDuJour === "function" ? cycleDuJour() : null;   // calendrier.js
  const objectif = s.objectifs[s.objectifs.length - 1];
  const obs = [...s.observations].reverse();
  const objectifs = sectionFiche("objectifs", "🎯 Objectifs et observations", `${s.observations.length} observation${s.observations.length > 1 ? "s" : ""}`, `
    <p class="petit"><strong>Objectif du moment</strong>${cycle ? ` (${echapper(cycle.nom)})` : ""}${objectif ? ` · noté le ${echapper(dateLisible(objectif.d))}` : ""}</p>
    <textarea id="suivi-objectif" class="forme-commentaire" rows="2" maxlength="400" placeholder="ex. gagner en régularité au chipping">${echapper(objectif ? objectif.texte : "")}</textarea>
    <button type="button" class="bouton" data-a="suivi-objectif" data-uid="${echapper(j.uid)}">Enregistrer l'objectif</button>
    <p class="petit"><strong>Nouvelle observation</strong> (ce qui a été travaillé, attitude, à continuer / à changer)</p>
    <div class="filtres">${DOMAINES_OBS.map(([k, n]) => `<button type="button" class="filtre ${domaineObs === k ? "actif" : ""}" data-a="suivi-domaine" data-v="${k}">${echapper(n)}</button>`).join("")}</div>
    <textarea id="suivi-obs" class="forme-commentaire" rows="2" maxlength="600" placeholder="ex. impliqué, attentif ; routine de putting plus stable"></textarea>
    <button type="button" class="bouton principal" data-a="suivi-obs" data-uid="${echapper(j.uid)}">Ajouter l'observation du ${echapper(dateLisible(auj))}</button>
    ${obs.length ? `<ul class="liste-commentaires liste-suivis">${obs.slice(0, 30).map((o) => `<li><strong>${echapper(dateLisible(o.d))} · ${echapper(nomDomaineObs(o.domaine))}</strong><span>${echapper(o.texte)}
      <button type="button" class="lien-bouton" data-a="suivi-effacer" data-quoi="observations" data-id="${echapper(o.id)}" data-uid="${echapper(j.uid)}" aria-label="Effacer">✕</button></span></li>`).join("")}</ul>`
      : `<p class="petit">Aucune observation pour l'instant.</p>`}
    ${s.objectifs.length > 1 ? `<details class="corriger-score"><summary>Objectifs précédents (${s.objectifs.length - 1})</summary><ul class="liste-commentaires">${s.objectifs.slice(0, -1).reverse().map((o) => `<li><strong>${echapper(dateLisible(o.d))}</strong><span>${echapper(o.texte)}</span></li>`).join("")}</ul></details>` : ""}`);
  // 📋 Assiduité
  const m = moisDe(auj);
  const c = chiffresDuMois(j, m);
  const lundis = [0, 1, 2, 3].map((k) => dateEnTexte(ajouterJours(texteEnDate(lundiDe()), -7 * k)));
  const heuresDe = (l) => { const h = s.heures.find((x) => x.lundi === l); return h ? String(h.h).replace(".", ",") : ""; };
  const assid = sectionFiche("assiduite", "📋 Assiduité", `ce mois : ${c.retards.length} retard${c.retards.length > 1 ? "s" : ""}, ${c.absences.length} absence${c.absences.length > 1 ? "s" : ""}`, `
    <div class="prepa-saisie cal-saisie">
      <label class="prepa-champ"><span>Jour</span><input id="suivi-ass-date" type="date" value="${auj}" max="${auj}"></label>
      <label class="prepa-champ"><span>Quoi</span><select id="suivi-ass-type" class="prepa-select"><option value="retard">Retard</option><option value="absence">Absence</option></select></label>
      <label class="prepa-champ"><span>Minutes (retard)</span><input id="suivi-ass-min" inputmode="numeric" maxlength="3" placeholder="ex. 15"></label>
      <label class="prepa-champ prepa-champ-large"><span>Motif (facultatif)</span><input id="suivi-ass-motif" maxlength="120"></label>
    </div>
    <button type="button" class="bouton principal" data-a="suivi-ass" data-uid="${echapper(j.uid)}">Noter</button>
    ${s.assiduite.length ? `<ul class="liste-commentaires liste-suivis">${[...s.assiduite].reverse().slice(0, 20).map((a) => `<li><strong>${echapper(dateLisible(a.d))} · ${a.type === "retard" ? `Retard${a.minutes ? ` ${a.minutes} min` : ""}` : "Absence"}</strong><span>${echapper(a.motif || "")}
      <button type="button" class="lien-bouton" data-a="suivi-effacer" data-quoi="assiduite" data-id="${echapper(a.id)}" data-uid="${echapper(j.uid)}" aria-label="Effacer">✕</button></span></li>`).join("")}</ul>` : `<p class="petit">Aucun retard ni absence noté.</p>`}
    <p class="petit"><strong>Heures individuelles</strong> (engagement ALTUS : ${HEURES_INDIV_SEMAINE} h minimum par semaine, en plus des exercices)</p>
    <div class="cycle-semaines">${lundis.map((l) => `<label><span>Sem. du ${echapper(dateLisible(l))}</span><input class="suivi-heures" data-lundi="${l}" inputmode="decimal" maxlength="4" value="${heuresDe(l)}" placeholder="h"></label>`).join("")}</div>
    <button type="button" class="bouton" data-a="suivi-heures" data-uid="${echapper(j.uid)}">Enregistrer les heures</button>`);
  return msg + objectifs + assid + blocBulletinJoueur(j);
}

// 📄 Bulletin du mois (formulaire des coachs)
function blocBulletinJoueur(j) {
  if (!moisBulletin) moisBulletin = moisBulletinParDefaut();
  const s = suiviDe(j), m = moisBulletin;
  const b = s.bulletins[m] || normaliserSuivi({ bulletins: { [m]: {} } }).bulletins[m];
  const c = chiffresDuMois(j, m);
  const mois = [0, 1, 2, 3, 4, 5].map((k) => dateEnTexte(new Date(new Date().getFullYear(), new Date().getMonth() - k, 1)).slice(0, 7));
  const champ = (cle, lab, aide, lignes = 2) => `<label class="prepa-champ prepa-champ-large"><span>${lab}${aide ? ` <small>· ${aide}</small>` : ""}</span>
    <textarea class="forme-commentaire bul-champ" data-cle="${cle}" rows="${lignes}" maxlength="600">${echapper(b[cle])}</textarea></label>`;
  const obsMois = s.observations.filter((o) => moisDe(o.d) === m);
  const kpis = [...b.kpis, ...Array.from({ length: Math.max(0, 3 - b.kpis.length) }, () => ({ nom: "", avant: "", maintenant: "", objectif: "" }))];
  return sectionFiche("bulletin", `📄 Bulletin de ${nomMoisBulletin(m)}`, b.maj ? (b.statut === "pret" ? "✅ prêt" : "brouillon") : "pas commencé", `
    <div class="filtres">${mois.map((x) => `<button type="button" class="filtre ${x === m ? "actif" : ""}" data-a="bul-mois" data-m="${x}">${echapper(nomMoisBulletin(x))}${s.bulletins[x] ? (s.bulletins[x].statut === "pret" ? " ✅" : " ✏️") : ""}</button>`).join("")}</div>
    <div class="kpis">
      <div class="kpi"><span>Retards / absences</span><strong>${c.retards.length} / ${c.absences.length}</strong><small>notés dans Assiduité</small></div>
      <div class="kpi"><span>Exercices du mois</span><strong>${c.exos}</strong><small>${c.attendus} attendus${c.enCours ? " à ce jour" : ""} · ${c.assez ? "assez" : "pas assez"}${c.complet ? "" : " (30 derniers scores)"}</small></div>
      <div class="kpi"><span>Questionnaires de forme</span><strong>${c.formes === null ? "…" : c.formes}</strong><small>remplis sur ${c.jours} jours</small></div>
      <div class="kpi"><span>Heures individuelles</span><strong>${String(c.heures).replace(".", ",")} h</strong><small>${c.semainesHeures} semaine${c.semainesHeures > 1 ? "s" : ""} notée${c.semainesHeures > 1 ? "s" : ""} · ${HEURES_INDIV_SEMAINE} h / semaine attendues</small></div>
    </div>
    <p class="petit">Ces chiffres viennent de l'appli et passent seuls dans le bulletin.</p>
    ${obsMois.length ? `<details class="corriger-score"><summary>Aide-mémoire : observations du mois (${obsMois.length})</summary><ul class="liste-commentaires">${obsMois.map((o) => `<li><strong>${echapper(dateLisible(o.d))} · ${echapper(nomDomaineObs(o.domaine))}</strong><span>${echapper(o.texte)}</span></li>`).join("")}</ul></details>` : ""}
    <h3 class="sous-titre-charge">Savoir-être et vie collective</h3>
    ${champ("communaute", "Vie en communauté", "respect des autres, des infrastructures")}
    ${champ("chambre", "Logement · chambre", "propreté (individuel)")}
    ${champ("salleCommune", "Logement · salle commune", "rangement et propreté (collectif)")}
    ${champ("coucher", "Heures de coucher", "")}
    <h3 class="sous-titre-charge">Technique</h3>
    ${champ("grandJeu", "Grand jeu", "ex. la technique progresse, on passe sur la performance")}
    ${champ("petitJeu", "Petit jeu", "")}
    ${champ("putting", "Putting", "")}
    <h3 class="sous-titre-charge">Préparation physique</h3>
    ${champ("prepa", "Avis du préparateur physique", "")}
    <h3 class="sous-titre-charge">L'encart des coachs</h3>
    ${champ("objectif", "Objectif", "")}
    ${champ("travaille", "Ce qu'on a travaillé", "")}
    ${champ("progression", "Progression", "ex. progrès technique sur le swing")}
    <p class="petit"><strong>Continuer à travailler ce point ?</strong></p>
    <div class="filtres">${[["oui", "Oui"], ["non", "Non"], ["", "Pas dit"]].map(([v, n]) => `<button type="button" class="filtre ${b.continuer === v ? "actif" : ""}" data-a="bul-continuer" data-v="${v}">${n}</button>`).join("")}</div>
    <p class="petit"><strong>Indicateurs suivis</strong> (liés à ce qui est travaillé, ex. vitesse de club)</p>
    <div class="tableau-defilant"><table class="tableau-admin tableau-kpi-bulletin"><thead><tr><th>Indicateur</th><th>Avant</th><th>Maintenant</th><th>Objectif</th></tr></thead>
      <tbody>${kpis.map((k, i) => `<tr>${["nom", "avant", "maintenant", "objectif"].map((f) => `<td><input class="bul-kpi" data-i="${i}" data-f="${f}" maxlength="${f === "nom" ? 50 : 20}" value="${echapper(k[f])}" ${f === "nom" ? 'placeholder="ex. vitesse de club (mph)"' : ""}></td>`).join("")}</tr>`).join("")}</tbody></table></div>
    <div class="cal-actions">
      <button type="button" class="bouton" data-a="bul-enregistrer" data-uid="${echapper(j.uid)}">Enregistrer le brouillon</button>
      <button type="button" class="bouton principal" data-a="bul-pret" data-uid="${echapper(j.uid)}">Marquer prêt</button>
      <button type="button" class="bouton principal action-corail" data-a="bul-apercu" data-uid="${echapper(j.uid)}">Aperçu / PDF pour les parents</button>
    </div>`);
}

/* ---------- Le bulletin imprimé (pour les parents) ---------- */
function corpsBulletin(j, m) {
  const s = suiviDe(j), c = chiffresDuMois(j, m);
  const b = s.bulletins[m] || normaliserSuivi({ bulletins: { [m]: {} } }).bulletins[m];
  const e = echapperRapport;   // rapports.js
  const texte = (v) => (v ? `<p>${e(v).replace(/\n/g, "<br>")}</p>` : `<p class="rapport-vide">—</p>`);
  const ligne = (lab, v) => `<div class="bul-ligne"><strong>${lab}</strong><div>${texte(v)}</div></div>`;
  const motifs = (l) => l.map((a) => `${dateLisible(a.d)}${a.minutes ? ` (${a.minutes} min)` : ""}`).join(", ");
  const tech = [["Grand jeu", b.grandJeu], ["Petit jeu", b.petitJeu], ["Putting", b.putting]].filter(([, v]) => v);
  return `${enteteRapport(`Bulletin mensuel · ${j.prenom}`, `${nomMoisBulletin(m)} · Académie ALTUS`, false)}
    <p class="bul-intro">Chaque mois, ce bulletin vous montre ce que votre enfant a fait à l'académie : la vie collective, le travail en autonomie, la forme, et le regard des coachs sur sa progression.</p>
    <h2>Savoir-être et vie collective</h2>
    <p class="bul-aide">Être à l'heure, respecter les autres et les lieux de vie fait partie de la formation d'un sportif de haut niveau.</p>
    <div class="bul-ligne"><strong>Assiduité</strong><div><p>${c.retards.length} retard${c.retards.length > 1 ? "s" : ""}${c.retards.length ? ` (${e(motifs(c.retards))})` : ""} · ${c.absences.length} absence${c.absences.length > 1 ? "s" : ""}${c.absences.length ? ` (${e(motifs(c.absences))})` : ""}</p></div></div>
    ${ligne("Vie en communauté", b.communaute)}
    ${ligne("Logement · chambre", b.chambre)}
    ${ligne("Logement · salle commune", b.salleCommune)}
    ${b.coucher ? ligne("Heures de coucher", b.coucher) : ""}
    <h2>Golf en autonomie</h2>
    <p class="bul-aide">Les exercices sont donnés dans l'application : votre enfant sait toujours quoi faire. Environ ${EXOS_ATTENDUS_MOIS} par mois sont attendus (15 par semaine), il peut en faire plus. L'engagement ALTUS comprend aussi ${HEURES_INDIV_SEMAINE} h de travail individuel par semaine.</p>
    <div class="bul-ligne"><strong>Exercices du mois</strong><div><p><strong>${c.exos}</strong> sur ${c.attendus} attendus${c.enCours ? " à ce jour" : ""} · <strong>${c.assez ? "assez" : "pas assez"}</strong></p></div></div>
    <div class="bul-ligne"><strong>Heures individuelles</strong><div><p>${c.semainesHeures ? `${String(c.heures).replace(".", ",")} h sur ${c.semainesHeures} semaine${c.semainesHeures > 1 ? "s" : ""} notée${c.semainesHeures > 1 ? "s" : ""}` : "non renseignées"}</p></div></div>
    <h2>Forme</h2>
    <p class="bul-aide">Chaque matin, les joueurs répondent à un court questionnaire (sommeil, fatigue, stress, courbatures, entraînement de la veille). Il aide les coachs à ajuster la charge d'entraînement de chacun.</p>
    <div class="bul-ligne"><strong>Questionnaires remplis</strong><div><p>${c.formes === null ? "—" : `${c.formes} sur ${c.jours} jours`}</p></div></div>
    <h2>Technique</h2>
    ${tech.length ? tech.map(([lab, v]) => ligne(lab, v)).join("") : `<p class="rapport-vide">Pas de commentaire technique ce mois-ci.</p>`}
    <h2>Préparation physique</h2>
    ${ligne("Avis du préparateur", b.prepa)}
    <h2>L'encart des coachs</h2>
    ${ligne("Objectif", b.objectif)}
    ${ligne("Ce qu'on a travaillé", b.travaille)}
    ${ligne("Progression", b.progression)}
    ${b.continuer ? `<div class="bul-ligne"><strong>Continuer à travailler ce point</strong><div><p>${b.continuer === "oui" ? "Oui" : "Non"}</p></div></div>` : ""}
    ${b.kpis.length ? tableRapport(["Indicateur suivi", "Avant", "Maintenant", "Objectif"], b.kpis.map((k) => [e(k.nom), e(k.avant || "—"), e(k.maintenant || "—"), e(k.objectif || "—")])) : ""}
    <p class="bul-fin">Toute l'équipe des coachs suit votre enfant : vous pouvez faire un point avec n'importe quel membre du staff. Nous nous tenons à votre disposition pour échanger.<br><strong>L'équipe ALTUS</strong></p>`;
}
async function ouvrirBulletins(joueurs, m) {
  if (!formesCoach) { chargerFormesCoach(); await attendreRapport(() => formesCoach); }   // forme.js / rapports.js
  // Scores complets pour compter les exercices du mois
  const uids = joueurs.filter((j) => j.source !== "classeur" && !sauvegardesFicheCoach[j.uid]).map((j) => j.uid);
  if (uids.length) {
    const erreurs = [];
    const res = await lireSauvegardesCoach(uids, erreurs).catch(() => ({}));   // base.js
    uids.forEach((u) => { if (res && res[u]) sauvegardesFicheCoach[u] = res[u]; });
  }
  const corps = joueurs.map((j, i) => `${i ? '<div class="rapport-saut"></div>' : ""}${corpsBulletin(j, m)}`).join("");
  ouvrirApercuRapport(joueurs.length === 1 ? `Bulletin ${joueurs[0].prenom} ${nomMoisBulletin(m)}` : `Bulletins ALTUS ${nomMoisBulletin(m)}`, corps);   // rapports.js
}

/* ---------- 📊 Groupe › 🎓 Sport-études : le mois de tout le groupe ---------- */
function vueCoachSportEtudes() {
  if (!suiviCoach) { Promise.resolve().then(chargerSuiviCoach); return `<p class="petit">⏳ Lecture du suivi…</p>`; }
  if (!formesCoach) Promise.resolve().then(chargerFormesCoach);
  if (suiviCoach.erreur) return `<section class="bloc pr-bloc"><h2 class="bloc-titre">🎓 Sport-études</h2><p class="erreur">Le suivi n'a pas pu être lu : il faut d'abord le bloc « suivi » des règles Firestore (document pour le responsable Firebase).</p></section>`;
  if (!moisBulletin) moisBulletin = moisBulletinParDefaut();
  const m = moisBulletin;
  const joueurs = joueursForme();   // forme.js
  const mois = [0, 1, 2, 3, 4, 5].map((k) => dateEnTexte(new Date(new Date().getFullYear(), new Date().getMonth() - k, 1)).slice(0, 7));
  const lignes = joueurs.map((j) => {
    const c = chiffresDuMois(j, m), b = suiviDe(j).bulletins[m];
    return `<tr><td><button type="button" class="lien-joueur" data-a="coach-ouvrir-joueur" data-uid="${echapper(j.uid)}" data-onglet="sport">${echapper(j.prenom)}</button></td>
      <td class="nombre">${c.retards.length}</td><td class="nombre">${c.absences.length}</td>
      <td class="nombre">${c.exos} / ${c.attendus} <small>${c.assez ? "assez" : "pas assez"}</small></td>
      <td class="nombre">${c.formes === null ? "…" : c.formes}</td><td class="nombre">${String(c.heures).replace(".", ",")} h</td>
      <td>${b ? (b.statut === "pret" ? "✅ Prêt" : "✏️ Brouillon") : "Pas commencé"}</td></tr>`;
  }).join("");
  const prets = joueurs.filter((j) => (suiviDe(j).bulletins[m] || {}).statut === "pret");
  return `<section class="bloc pr-bloc">
      <div class="entete-bloc"><h2 class="bloc-titre">🎓 Sport-études · ${echapper(nomMoisBulletin(m))}</h2>
        ${prets.length ? `<button type="button" class="bouton principal action-corail" data-a="bul-tous">${prets.length > 1 ? `Imprimer les ${prets.length} bulletins prêts` : "Imprimer le bulletin prêt"}</button>` : ""}</div>
      <div class="filtres">${mois.map((x) => `<button type="button" class="filtre ${x === m ? "actif" : ""}" data-a="bul-mois" data-m="${x}">${echapper(nomMoisBulletin(x))}</button>`).join("")}</div>
      <div class="tableau-defilant"><table class="tableau-admin tableau-coach">
        <thead><tr><th>Joueur</th><th>Retards</th><th>Absences</th><th>Exercices</th><th>Questionnaires</th><th>Heures indiv.</th><th>Bulletin</th></tr></thead>
        <tbody>${lignes}</tbody></table></div>
      <p class="petit">Toucher un prénom ouvre sa fiche › 🎓 Sport-études (assiduité, observations, bulletin). Exercices attendus : ${EXOS_ATTENDUS_MOIS} par mois (au prorata pour le mois en cours). Réservé aux coachs.</p>
    </section>`;
}

/* ---------- Actions ---------- */
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-a^='suivi-'], [data-a^='bul-']");
  if (!b) return;
  const a = b.dataset.a;
  const j = b.dataset.uid ? groupeDonnees.bilans.find((x) => x.uid === b.dataset.uid) || joueursForme().find((x) => x.uid === b.dataset.uid) : null;
  const val = (id) => ((document.getElementById(id) || {}).value || "").trim();
  if (a === "suivi-domaine") { domaineObs = b.dataset.v; return afficherVue(); }
  if (a === "bul-mois") { moisBulletin = b.dataset.m; messageSuivi = ""; return afficherVue(); }
  if (a === "bul-tous") {
    const prets = joueursForme().filter((x) => (suiviDe(x).bulletins[moisBulletin] || {}).statut === "pret");
    return ouvrirBulletins(prets, moisBulletin);
  }
  if (a === "bul-continuer") return majBoutonsContinuer(b.dataset.v);   // lu à l'enregistrement
  if (!j) return;
  const s = JSON.parse(JSON.stringify(suiviDe(j)));
  const auj = dateEnTexte(new Date());
  let erreur = "", ok = "";
  if (a === "suivi-objectif") {
    const t = val("suivi-objectif").slice(0, 400);
    if (!t) erreur = "Écris l'objectif.";
    else { const cycle = typeof cycleDuJour === "function" ? cycleDuJour() : null; s.objectifs = [...s.objectifs.filter((o) => o.d !== auj), { id: idSuivi(), d: auj, texte: t, cycle: cycle ? cycle.id : "" }]; ok = "✅ Objectif enregistré."; }
  } else if (a === "suivi-obs") {
    const t = val("suivi-obs").slice(0, 600);
    if (!t) erreur = "Écris l'observation.";
    else { s.observations.push({ id: idSuivi(), d: auj, domaine: domaineObs, texte: t }); ok = "✅ Observation ajoutée."; }
  } else if (a === "suivi-ass") {
    const d = val("suivi-ass-date"), type = val("suivi-ass-type"), min = val("suivi-ass-min");
    if (!jourValide(d) || d > auj) erreur = "Choisis un jour (pas dans le futur).";
    else if (min && !(/^\d+$/.test(min) && Number(min) > 0 && Number(min) <= 600)) erreur = "Minutes : un nombre (1 à 600).";
    else { s.assiduite.push({ id: idSuivi(), d, type, minutes: type === "retard" && min ? Number(min) : null, motif: val("suivi-ass-motif").slice(0, 120) }); ok = `✅ ${type === "retard" ? "Retard" : "Absence"} noté${type === "retard" ? "" : "e"}.`; }
  } else if (a === "suivi-heures") {
    const champs = [...document.querySelectorAll(".suivi-heures")];
    for (const c of champs) {
      const v = c.value.trim().replace(",", ".");
      s.heures = s.heures.filter((h) => h.lundi !== c.dataset.lundi);
      if (v === "") continue;
      if (!/^\d+(\.\d+)?$/.test(v) || Number(v) > 60) { erreur = "Heures : un nombre (ex. 2 ou 2,5)."; break; }
      s.heures.push({ lundi: c.dataset.lundi, h: Number(v) });
    }
    if (!erreur) ok = "✅ Heures enregistrées.";
  } else if (a === "suivi-effacer") {
    if (!(await demanderConfirmation("Effacer cette ligne ?"))) return;
    s[b.dataset.quoi] = (s[b.dataset.quoi] || []).filter((x) => x.id !== b.dataset.id); ok = "✅ Effacé.";
  } else if (a === "bul-enregistrer" || a === "bul-pret" || a === "bul-apercu") {
    s.bulletins[moisBulletin] = { ...lireFormulaireBulletin(s.bulletins[moisBulletin]), statut: a === "bul-pret" ? "pret" : (s.bulletins[moisBulletin] || {}).statut || "brouillon", maj: auj };
    ok = a === "bul-pret" ? "✅ Bulletin prêt." : "✅ Brouillon enregistré.";
  } else return;
  if (erreur) { messageSuivi = erreur; return afficherVue(); }
  b.disabled = true;
  const err = await ecrireSuiviDe(j, s);
  messageSuivi = err || ok;
  if (!err && a === "bul-apercu") { messageSuivi = ""; return ouvrirBulletins([j], moisBulletin); }
  afficherVue();
});
// Le formulaire du bulletin tel qu'il est tapé
function lireFormulaireBulletin(avant) {
  const b = { ...(avant || {}), kpis: [] };
  document.querySelectorAll(".bul-champ").forEach((c) => { b[c.dataset.cle] = c.value; });
  const kpis = [];
  document.querySelectorAll(".bul-kpi").forEach((c) => { const i = Number(c.dataset.i); kpis[i] = kpis[i] || {}; kpis[i][c.dataset.f] = c.value; });
  b.kpis = kpis.filter((k) => k && (k.nom || "").trim());
  const actif = document.querySelector("[data-a='bul-continuer'].actif");
  b.continuer = actif ? actif.dataset.v : (avant && avant.continuer) || "";
  return b;
}
function majBoutonsContinuer(v) { document.querySelectorAll("[data-a='bul-continuer']").forEach((x) => x.classList.toggle("actif", x.dataset.v === v)); }
// Résumé de la fiche : où en est le joueur côté sport-études (remplace les emplacements « À construire »)
function resumeSportEtudes(j) {
  if (!suiviCoach) { Promise.resolve().then(chargerSuiviCoach); return ""; }
  if (suiviCoach.erreur) return "";
  const s = suiviDe(j), m = moisDe(dateEnTexte(new Date()));
  const obj = s.objectifs[s.objectifs.length - 1], obs = s.observations[s.observations.length - 1];
  const ass = s.assiduite.filter((a) => moisDe(a.d) === m);
  const bul = s.bulletins[moisBulletinParDefaut()];
  const lignes = [
    ["Objectif", obj ? obj.texte : "pas encore noté"],
    ["Dernière observation", obs ? `${dateLisible(obs.d)} · ${nomDomaineObs(obs.domaine)} : ${obs.texte}` : "aucune"],
    ["Assiduité du mois", `${ass.filter((a) => a.type === "retard").length} retard(s), ${ass.filter((a) => a.type === "absence").length} absence(s)`],
    [`Bulletin de ${nomMoisBulletin(moisBulletinParDefaut())}`, bul ? (bul.statut === "pret" ? "prêt" : "brouillon") : "pas commencé"],
  ];
  return sectionFiche("sport-resume", "🎓 Sport-études", obj ? "objectif noté" : "à compléter",
    `<div class="lignes-cle">${lignes.map(([a, b]) => `<div><strong>${echapper(a)}</strong><span>${echapper(b)}</span></div>`).join("")}</div>
    <button type="button" class="bouton" data-a="fiche-onglet" data-o="sport">Ouvrir Sport-études</button>`);
}


/* ---------- ⛔ Supprimer définitivement un profil (30/12/2026, demande du coach : « même si ça perd l'historique ») ----------
   Efface TOUT ce qui concerne le joueur : bilan (et l'historique du classeur qu'il avait repris), sauvegarde
   complète, consignes, forme et santé, prépa, mesures, séances avec le coach, vidéos (documents à son compte ET
   « classeur-<prénom> »), suivi sport-études et ses infos réservées aux coachs (groupe, nom, suivi santé).
   Les matchs déjà entrés restent : ils comptent aussi pour ses adversaires.
   Compte Google : un marqueur { supprime: heure } est laissé dans ses consignes ; à sa prochaine ouverture, son
   téléphone se vide (appliquerSuppressionCoach, app.js) et il revient à l'accueil : il repart de zéro.
   « Retirer du groupe » (supprimerJoueur, base.js) existe toujours : lui garde la sauvegarde du joueur. */
const COLLECTIONS_PROFIL = ["bilans", "sauvegardes", "forme", "prepa", "mesures", "seances", "videos", "consignes"];
async function supprimerProfilDefinitif(j) {
  const slug = slugPrenom(j.prenom);
  const compte = j.source !== "classeur" ? j.uid : null;
  // Un autre joueur avec le même prénom (ex. deux « Hugo ») : on ne touche pas à ce qui est rangé par prénom
  // (suivi, infos réservées aux coachs, documents « classeur-<prénom> »), qui pourrait être le sien
  const homonyme = groupeDonnees.bilans.some((b) => b.uid !== j.uid && b.uid !== j.repris && slugPrenom(b.prenom) === slug);
  const ids = new Set([j.uid]);
  if (!homonyme) ids.add("classeur-" + slug);
  if (j.repris) ids.add(j.repris);
  const marque = Date.now();
  if (!priveCoach) await chargerPriveCoach();
  if (modeDemo()) {
    const db = baseDemo();
    const tables = { bilans: "bilans", sauvegardes: "sauvegardes", forme: "forme", prepa: "prepa", mesures: "mesures", seances: "seancesCoach", videos: "videos", consignes: "consignes" };
    COLLECTIONS_PROFIL.forEach((c) => { if (db[tables[c]]) ids.forEach((id) => delete db[tables[c]][id]); });
    if (db.suivi && !homonyme) delete db.suivi[slug];
    if (db.prive && db.prive.joueurs && !homonyme) delete db.prive.joueurs[slug];
    if (compte) { db.consignes = db.consignes || {}; db.consignes[compte] = { supprime: marque }; }
    ecrireStockage("demo", db);
  } else {
    const g = groupeCoach(codeCoach());
    try {
      await g.collection("bilans").doc(j.uid).delete();
      if (compte) await g.collection("consignes").doc(compte).set({ supprime: marque });   // avant le reste : son téléphone ne republie plus rien
    } catch (e) { return "Suppression refusée (connexion coach ?). Rien n'a été effacé."; }
    // Le reste : chaque document séparément (un bloc des règles pas encore collé ne bloque pas les autres)
    for (const c of COLLECTIONS_PROFIL) for (const id of ids) {
      if (c === "consignes" && id === compte) continue;
      try { await g.collection(c).doc(id).delete(); } catch (e) { /* document absent ou règles pas encore à jour */ }
    }
    if (!homonyme) { try { await g.collection("suivi").doc(slug).delete(); } catch (e) { /* règles « suivi » pas encore collées */ } }
  }
  // Groupe, nom, arrivée, suivi santé (document « prive », coachs seulement)
  if (!homonyme && priveCoach && !priveCoach.erreur && priveCoach.joueurs[slug]) {
    const joueurs = { ...priveCoach.joueurs };
    delete joueurs[slug];
    await ecrirePriveCoach({ ...priveCoach, joueurs });
  }
  // Tout sera relu
  formesCoach = null; prepasCoach = null; mesuresCoach = null; seancesCoach = null; videosCoach = null; suiviCoach = null;
  return homonyme ? `Un autre joueur s'appelle aussi ${j.prenom} : son suivi sport-études et ses infos de groupe (rangés par prénom) n'ont pas été touchés.` : "";
}
// Fiche › Corrections : le bloc, avec le prénom à retaper pour confirmer
function blocSupprimerDefinitif(j) {
  return `<section class="bloc pr-bloc bloc-suppression">
    <h2 class="bloc-titre">⛔ Supprimer définitivement le profil</h2>
    <p>Efface <strong>tout</strong> ce qui concerne ${echapper(j.prenom)} : scores et historique (même importé du classeur), questionnaires de forme et de santé, prépa, mesures, séances avec le coach, vidéos, suivi sport-études, groupe. <strong>Rien ne pourra être récupéré.</strong></p>
    <p class="petit">Les matchs déjà entrés restent, car ils comptent aussi pour ses adversaires.${j.source !== "classeur" ? ` S'il rouvre l'appli, son téléphone est vidé et il revient à l'accueil : il repart de zéro en choisissant son prénom.` : ""}</p>
    <label class="prepa-champ"><span>Pour confirmer, écris son prénom</span><input type="text" id="confirmer-suppression" autocomplete="off" placeholder="Prénom du joueur"></label>
    <button type="button" class="bouton danger pleine-largeur" data-a="coach-supprimer-definitif">⛔ Supprimer définitivement ${echapper(j.prenom)}</button>
  </section>`;
}

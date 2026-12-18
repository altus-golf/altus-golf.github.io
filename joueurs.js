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

function normaliserPrive(x) {
  const d = x && typeof x === "object" ? x : {};
  const texte = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  let groupes = (Array.isArray(d.groupes) ? d.groupes : []).map((g) => texte(g, 30)).filter(Boolean).slice(0, MAX_GROUPES);
  if (!groupes.length) groupes = [...GROUPES_DEFAUT];
  const joueurs = {};
  Object.entries(d.joueurs && typeof d.joueurs === "object" ? d.joueurs : {}).slice(0, 300).forEach(([cle, v]) => {
    if (!/^[a-z0-9-]{1,40}$/.test(cle) || !v || typeof v !== "object") return;
    joueurs[cle] = { groupe: texte(v.groupe, 30), nom: texte(v.nom, 40), arrivee: jourValide(v.arrivee) ? v.arrivee : "" };
  });
  return { groupes, joueurs };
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
  priveCoachChargement = false;
  afficherVue();
}

async function ecrirePriveCoach(p) {
  const enLigne = { maj: dateEnTexte(new Date()), groupes: p.groupes, joueurs: p.joueurs };
  if (modeDemo()) { const db = baseDemo(); db.prive = enLigne; ecrireStockage("demo", db); }
  else {
    try { await groupeCoach(codeCoach()).collection("prive").doc("joueurs").set(enLigne); }
    catch (e) { return "Enregistrement refusé : colle d'abord le bloc « prive » des règles Firestore (outils/regles-firestore.txt) dans la console Firebase."; }
  }
  priveCoach = normaliserPrive(enLigne);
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

document.addEventListener("click", async (e) => {
  const bouton = e.target.closest("[data-a]");
  if (!bouton) return;
  const a = bouton.dataset.a;
  if (a === "equipe-groupe") { groupeFiltre = bouton.dataset.g || ""; afficherVue(); }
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

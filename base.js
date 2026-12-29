/* =========================================================
   Données du site Altus : mémoire du téléphone + base en ligne

   1. lireStockage / ecrireStockage : tout accès à localStorage passe
      par ici (try/catch : mode privé, mémoire pleine…).
   2. Petites fonctions de dates (jour « AAAA-MM-JJ », lundi de la semaine).
   3. La base partagée par le groupe :
      - CONFIG_FIREBASE = null  -> MODE DÉMO : tout reste sur ce téléphone,
        avec des joueurs fictifs pour voir les classements ;
      - CONFIG_FIREBASE rempli  -> Firestore (règles : outils/regles-firestore.txt).

   Organisation en ligne : un seul groupe, G = CODE_GROUPE (« ALTUS »), sans code
   à taper (choix de l'utilisateur, 19/11/2026) :
     groupes/G                      { nom }  (ouvert par un coach à sa première connexion)
     groupes/G/bilans/<uid>         bilan d'un joueur, écrit par lui seul (voir calculerBilan, app.js)
     groupes/G/reglages/defi        { fiches, fiche, lundi, message, planning }  défis de la semaine (coachs ; « fiche » = le 1er, pour les anciennes versions ; planning = semaines à venir)
     groupes/G/consignes/<uid>      { exos, message, faits }   exos donnés par un coach
   Un bilan par joueur (et pas un document par score) : ouvrir les
   classements ne lit qu'un document par joueur.
   ========================================================= */

"use strict";

/* ---------- 1. Mémoire du téléphone ---------- */

// PREFIXE_ALTUS, lireStockage, ecrireStockage, memoireSecours, stockageBloque : dans stockage.js
// (chargé en premier, dans le <head>, pour appliquer le thème clair / sombre avant l'affichage).


/* ---------- 1 bis. Messages dans la page (à la place de alert / confirm) ----------
   Les navigateurs intégrés aux applis (WhatsApp, Instagram…) bloquent souvent les
   fenêtres alert() / confirm() sans rien dire : le bouton semblait « ne rien faire »
   (20/11/2026). On affiche donc nos propres fenêtres, dans la page. */

// Fenêtre dans la page. boutons = [{ texte, valeur, principal }] ; renvoie une promesse
// qui donne la valeur du bouton appuyé.
function fenetreDansLaPage(texte, boutons) {
  return new Promise((ok) => {
    const fond = document.createElement("div");
    fond.className = "fenetre-fond";
    fond.setAttribute("role", "dialog");
    fond.setAttribute("aria-modal", "true");
    const boite = document.createElement("div");
    boite.className = "fenetre-boite";
    const p = document.createElement("p");
    p.className = "fenetre-texte";
    p.textContent = String(texte);   // textContent : jamais de HTML venu d'ailleurs
    boite.appendChild(p);
    const zone = document.createElement("div");
    zone.className = "fenetre-boutons";
    boutons.forEach((b) => {
      const bouton = document.createElement("button");
      bouton.type = "button";
      bouton.className = "bouton pleine-largeur" + (b.principal ? " principal" : "");
      bouton.textContent = b.texte;
      bouton.addEventListener("click", () => { fond.remove(); ok(b.valeur); });
      zone.appendChild(bouton);
    });
    boite.appendChild(zone);
    fond.appendChild(boite);
    document.body.appendChild(fond);
    const premier = zone.querySelector(".principal") || zone.querySelector("button");
    if (premier) premier.focus();
  });
}
// Message simple (remplace alert, y compris celui des jeux de exos-points.js)
function afficherMessage(texte) { return fenetreDansLaPage(texte, [{ texte: "OK", valeur: true, principal: true }]); }
// Question oui / non (remplace confirm) : await demanderConfirmation("…") → true / false
function demanderConfirmation(texte, oui = "Oui", non = "Annuler") {
  return fenetreDansLaPage(texte, [{ texte: oui, valeur: true, principal: true }, { texte: non, valeur: false }]);
}
window.alert = (texte) => { afficherMessage(texte); };


/* ---------- 2. Dates ---------- */

function dateEnTexte(date) {
  const deux = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${deux(date.getMonth() + 1)}-${deux(date.getDate())}`;
}
function texteEnDate(texte) {
  const [a, m, j] = texte.split("-").map(Number);
  return new Date(a, m - 1, j);
}
function ajouterJours(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}
// Lundi de la semaine d'une date (texte « AAAA-MM-JJ »)
function lundiDe(date = new Date()) {
  const decalage = (date.getDay() + 6) % 7;   // lundi = 0 … dimanche = 6
  return dateEnTexte(ajouterJours(date, -decalage));
}
function dateLisible(texte) {
  return texteEnDate(texte).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}
const jourValide = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);


/* ---------- 3. Base partagée ---------- */

// À remplir quand le projet Firebase d'Altus sera créé (console Firebase >
// Paramètres du projet > Vos applications > Web). null = mode démo.
// (Ces valeurs sont publiques par nature : ce sont les règles Firestore qui protègent les données.)
const CONFIG_FIREBASE = {
  apiKey: "AIzaSyBIxLXEcWrgOwhveDWl6ppPBDVhhV-c3nA",
  authDomain: "altus-golf.firebaseapp.com",
  projectId: "altus-golf",
  storageBucket: "altus-golf.firebasestorage.app",
  messagingSenderId: "1086717822931",
  appId: "1:1086717822931:web:b6c307c16dda24de2cd126",
};
const VERSION_FIREBASE = "10.12.2";

function modeDemo() { return CONFIG_FIREBASE === null; }

// Le seul groupe du site : les joueurs n'ont pas de code à taper
const CODE_GROUPE = "ALTUS";

// Le joueur de ce téléphone : { code, prenom, uid } (null tant qu'il n'a pas donné son prénom)
function moi() {
  const m = lireStockage("moi", null);
  return m && typeof m.prenom === "string" && typeof m.uid === "string" ? { ...m, code: CODE_GROUPE } : null;
}

// --- Firebase (chargé seulement si configuré) ---
let base = null;
let promesseFirebase = null;

function chargerScript(adresse) {
  return new Promise((ok, echec) => {
    const script = document.createElement("script");
    script.src = adresse;
    script.onload = ok;
    script.onerror = echec;
    document.head.appendChild(script);
  });
}

// Prépare Firebase et attend qu'il retrouve la connexion Google déjà faite sur ce
// téléphone (s'il y en a une). Renvoie true si prêt. Tout le monde (joueurs et
// coachs) se connecte avec Google : choix de l'utilisateur, 19/11/2026.
function demarrerFirebase() {
  if (modeDemo()) return Promise.resolve(false);
  if (base) return Promise.resolve(true);
  if (!promesseFirebase) {
    promesseFirebase = (async () => {
      try {
        if (!window.firebase) {
          const racine = `https://www.gstatic.com/firebasejs/${VERSION_FIREBASE}/`;
          await chargerScript(racine + "firebase-app-compat.js");
          await chargerScript(racine + "firebase-auth-compat.js");
          await chargerScript(racine + "firebase-firestore-compat.js");
        }
        if (!firebase.apps.length) firebase.initializeApp(CONFIG_FIREBASE);
        await new Promise((ok) => { const stop = firebase.auth().onAuthStateChanged(() => { stop(); ok(); }); });
        base = firebase.firestore();
        return true;
      } catch (e) {
        return false;
      } finally {
        promesseFirebase = null;
      }
    })();
  }
  return promesseFirebase;
}
function uidFirebase() { return firebase.auth().currentUser.uid; }

// Compte Google connecté sur ce téléphone (null sinon). En démo : un faux compte.
function utilisateurGoogle() {
  if (modeDemo()) return { uid: "demo", displayName: "" };
  try { const u = base && firebase.auth().currentUser; return u && !u.isAnonymous ? u : null; } catch (e) { return null; }
}
function firebasePret() { return modeDemo() || !!base; }

// Prévient l'appli à chaque connexion / déconnexion (et une fois au démarrage)
async function suivreConnexion(rappel) {
  if (modeDemo()) { rappel(); return; }
  if (!(await demarrerFirebase())) { rappel(); return; }
  firebase.auth().onAuthStateChanged((u) => {
    // Autre compte (ou ancienne connexion anonyme) : le prénom est redemandé
    const m = moi();
    if (u && m && m.uid !== u.uid) ecrireStockage("moi", null);
    estCoachConfirme = null;
    rappel();
  });
}
const groupe = (code) => base.collection("groupes").doc(code);


/* ---------- Mode démo : une fausse base dans ce téléphone ---------- */

const PRENOMS_DEMO = ["Lucas", "Emma", "Hugo", "Léa", "Nathan", "Chloé"];

// Joueurs fictifs, créés une seule fois, pour voir les classements
function baseDemo() {
  let db = lireStockage("demo", null);
  if (db && db.version === 1) return db;
  db = { version: 1, bilans: {}, defi: { fiches: ["trefle", "lowry-putt"], lundi: lundiDe(), message: "Meilleure série au Trèfle : qui fera 16 d'affilée ?" }, consignes: {} };
  const fiches = ITEMS_ALTUS.map((it) => it.id).filter((id) => id !== "pelz-total");
  const lundi = lundiDe();
  PRENOMS_DEMO.forEach((prenom, k) => {
    const uid = "demo-" + k;
    const niveau = 0.45 + k * 0.08;                          // chacun son niveau
    const hist = {};
    fiches.forEach((id) => {
      const liste = [];
      for (let i = 0; i < 6 + ((k * 3 + id.length) % 9); i++) {
        const d = dateEnTexte(ajouterJours(new Date(), -((i * 11 + k * 5) % 300)));
        const part = Math.min(1, Math.max(0.1, niveau + (Math.random() - 0.5) * 0.3));
        const it = itemDe(id);
        // Score « moins = mieux » (Ladder) : entre le minimum possible et 2 fois plus de balles
        liste.push([d, it && it.moinsMieux ? Math.round(it.ideal * (2 - part)) : Math.round(scoreMaxi(id) * part)]);
      }
      hist[id] = liste.sort((a, b) => a[0].localeCompare(b[0]));
    });
    // Un Pelz complet il y a 2 semaines
    hist["pelz-total"] = [[dateEnTexte(ajouterJours(new Date(), -14)), Math.round(PELZ_MAX_TOTAL * (niveau - 0.15))]];
    const defi = k % 3 === 2 ? null : { lundi, fiche: "trefle", meilleur: Math.min(15, 8 + k + (k % 2) * 2) };   // 2 joueurs n'ont pas joué le défi
    db.bilans[uid] = calculerBilanDepuis(uid, prenom, hist, { lundi, n: (k * 7) % 12 }, defi);
  });
  ecrireStockage("demo", db);
  return db;
}

// Bilan d'un joueur (le mien, ou un joueur fictif de la démo) à partir de { fiche: [[d, v]] }
// limite = scores gardés par exo dans hist (30 pour un joueur du site, lu par tout le monde ;
// 500 pour un historique importé du classeur, écrit par un coach : tout son historique)
const LIMITE_HIST_CLASSEUR = 500;
function calculerBilanDepuis(uid, prenom, hist, semaine, defi, limite = 30) {
  const annee = String(new Date().getFullYear());
  const exos = {};
  for (const [id, liste] of Object.entries(hist)) {
    const dans = liste.filter(([d]) => d.startsWith(annee));
    if (!dans.length) continue;
    const vals = dans.map(([, v]) => v);
    const record = meilleurScore(id, vals);   // scores.js : le plus bas pour un score « moins = mieux » (Ladder)
    exos[id] = { n: vals.length, moy: Math.round(10 * vals.reduce((t, v) => t + v, 0) / vals.length) / 10, record, recordD: dans.find(([, v]) => v === record)[0] };
  }
  return { uid, prenom, maj: dateEnTexte(new Date()), annee: Number(annee), exos, hist: mapObjet(hist, (l) => l.slice(-limite)), semaine, defi };
}


/* ---------- Ce que l'appli demande à la base ---------- */

// Rejoindre le groupe avec son prénom. Le groupe doit avoir été ouvert par un coach.
// Renvoie un message d'erreur ou "".
// Prénoms déjà dans le groupe (page d'accueil : « choisis qui tu es »).
// Renvoie [{ uid, prenom, source, repris }] ou null si la base ne répond pas.
async function prenomsDuGroupe() {
  if (modeDemo()) return Object.values(baseDemo().bilans).map(normaliserBilan).filter(Boolean);
  if (!(await demarrerFirebase())) return null;
  try {
    const liste = await groupe(CODE_GROUPE).collection("bilans").get();
    return liste.docs.map((d) => normaliserBilan({ ...d.data(), uid: d.id })).filter(Boolean);
  } catch (e) {
    return null;
  }
}

async function rejoindreGroupe(prenom) {
  prenom = prenom.trim().slice(0, 30);
  if (!prenom) return "Écris ton prénom.";
  if (modeDemo()) {
    ecrireStockage("moi", { prenom, uid: lireStockage("uidDemo", null) || "moi-" + Date.now() });
    ecrireStockage("uidDemo", moi().uid);
    return "";
  }
  if (!(await demarrerFirebase())) return "Pas de connexion. Vérifie le réseau et réessaie.";
  try {
    const doc = await groupe(CODE_GROUPE).get();
    if (!doc.exists) return "Le groupe n'est pas encore ouvert : demande à ton coach de se connecter une première fois à l'espace coachs.";
  } catch (e) {
    return "Pas de connexion. Vérifie le réseau et réessaie.";
  }
  ecrireStockage("moi", { prenom, uid: uidFirebase() });
  return "";
}

// Envoie mon bilan (calculé par app.js). Silencieux en cas d'échec : réessayé plus tard.
async function publierBilan(bilan) {
  const m = moi();
  if (!m) return;
  if (modeDemo()) {
    const db = baseDemo();
    db.bilans[m.uid] = bilan;
    ecrireStockage("demo", db);
    return;
  }
  if (!(await demarrerFirebase())) return;
  const doc = groupe(m.code).collection("bilans").doc(m.uid);
  try {
    await doc.set(bilanEnLigne(bilan));
  } catch (e) {
    // Règles Firebase pas encore recollées (champ « dist » refusé) : on envoie sans
    try { const { dist, ...sansDist } = bilan; await doc.set(bilanEnLigne(sansDist)); } catch (e2) { /* plus tard */ }
  }
}

// Scores effacés (20/11/2026, correctif) : chaque effacement est noté « exo|heure » (cleEfface).
// Avant, seule l'heure (t) était notée : or les scores récupérés du classeur ont tous la même
// heure (midi du jour) → effacer UN score effaçait tous ceux du même jour, tous exos confondus.
// Les anciennes notes (nombre seul) ne comptent plus que pour une vraie heure (pas un midi « rond »).
const cleEfface = (id, t) => `${id}|${t}`;
function estEfface(effaces, id, t) {
  if (!t) return false;
  return effaces.has(cleEfface(id, t)) || (effaces.has(t) && t % 1000 !== 0);
}

// Sauvegarde en ligne de TOUS mes scores (20/11/2026) : groupes/ALTUS/sauvegardes/<uid>,
// lisible et modifiable seulement par moi. Sert à tout retrouver sur un nouveau téléphone,
// un autre navigateur, ou si Safari a effacé les données du site.
// { scores: { item: [{ t, d, v }] }, repris, techniques: [{ id, d }], effaces: [t], maj }
async function lireSauvegarde() {
  const m = moi();
  if (!m) return null;
  if (modeDemo()) return normaliserSauvegarde((baseDemo().sauvegardes || {})[m.uid]);
  if (!(await demarrerFirebase())) return null;
  try {
    const doc = await groupe(m.code).collection("sauvegardes").doc(m.uid).get();
    return normaliserSauvegarde(doc.exists ? doc.data() : null);
  } catch (e) {
    return null;   // règles pas encore recollées : on fait sans
  }
}
// Coach (rapport Excel) : les sauvegardes complètes de plusieurs joueurs → { uid: sauvegarde }
// (une sauvegarde illisible ou absente est simplement ignorée)
// erreurs (facultatif) : tableau où l'on ajoute les uid dont la lecture a ÉCHOUÉ
// (à distinguer d'un joueur qui n'a simplement pas encore de sauvegarde)
async function lireSauvegardesCoach(uids, erreurs = []) {
  const res = {};
  if (modeDemo()) {
    const toutes = baseDemo().sauvegardes || {};
    uids.forEach((uid) => { if (toutes[uid]) res[uid] = normaliserSauvegarde(toutes[uid]); });
    return res;
  }
  if (!(await demarrerFirebase())) { erreurs.push(...uids); return res; }
  await Promise.all(uids.map(async (uid) => {
    try {
      const doc = await groupeCoach(codeCoach()).collection("sauvegardes").doc(uid).get();
      if (doc.exists) res[uid] = normaliserSauvegarde(doc.data());
    } catch (e) { erreurs.push(uid); /* règles pas encore recollées : on fait avec le bilan */ }
  }));
  return res;
}

// Coach : réécrire la sauvegarde d'un joueur (effacement d'un score tapé par erreur).
// Renvoie un message d'erreur ou "".
async function ecrireSauvegardeDe(uid, sauvegarde) {
  if (modeDemo()) {
    const db = baseDemo();
    db.sauvegardes = db.sauvegardes || {};
    db.sauvegardes[uid] = sauvegarde;
    ecrireStockage("demo", db);
    return "";
  }
  if (!(await demarrerFirebase())) return "Pas de connexion.";
  try { await groupeCoach(codeCoach()).collection("sauvegardes").doc(uid).set(sauvegarde); return ""; }
  catch (e) { return "refusé"; }
}

async function ecrireSauvegarde(sauvegarde) {
  const m = moi();
  if (!m) return;
  if (modeDemo()) {
    const db = baseDemo();
    db.sauvegardes = db.sauvegardes || {};
    db.sauvegardes[m.uid] = sauvegarde;
    ecrireStockage("demo", db);
    return;
  }
  if (!(await demarrerFirebase())) return;
  try { await groupe(m.code).collection("sauvegardes").doc(m.uid).set(sauvegarde); } catch (e) { /* plus tard */ }
}

// Firestore n'accepte pas les tableaux de tableaux : hist part en [{ d, v }].
// Les champs vides (null / undefined) ne sont pas envoyés.
function bilanEnLigne(bilan) {
  const b = { ...bilan, hist: mapObjet(bilan.hist, (l) => l.map(([d, v]) => ({ d, v }))) };
  Object.keys(b).forEach((k) => { if (b[k] === undefined) delete b[k]; });
  return b;
}

// Import de l'historique du classeur Google (espace coachs, classeur.js) :
// un bilan « classeur-<prénom> » par joueur, écrit par un coach.
// Renvoie un message d'erreur ou "".
async function importerBilans(bilans) {
  if (modeDemo()) {
    const db = baseDemo();
    bilans.forEach((b) => { db.bilans[b.uid] = b; });
    ecrireStockage("demo", db);
    return "";
  }
  if (!(await demarrerFirebase())) return "Pas de connexion.";
  try {
    const paquet = base.batch();
    bilans.forEach((b) => paquet.set(groupe(CODE_GROUPE).collection("bilans").doc(b.uid), bilanEnLigne(b)));
    await paquet.commit();
    return "";
  } catch (e) {
    return `Import refusé par Firebase : recolle les dernières règles (outils/regles-firestore.txt) dans la console. (erreur : ${(e && e.code) || "inconnue"})`;
  }
}

// Tout ce qu'il faut pour afficher le groupe : { bilans: [], defi, consignes (les miennes ou toutes pour un coach) }
// Renvoie null si la base ne répond pas.
async function lireGroupe(commeCoach = false) {
  const m = moi();
  const code = commeCoach ? codeCoach() : m && m.code;
  if (!code) return null;
  if (modeDemo()) {
    const db = baseDemo();
    if (!db.matchs) { db.matchs = matchsDemo(db); ecrireStockage("demo", db); }   // match.js : quelques matchs fictifs
    return {
      bilans: Object.values(db.bilans).map(normaliserBilan).filter(Boolean),
      defi: normaliserDefi(db.defi),
      consignes: commeCoach ? mapObjet(db.consignes, normaliserConsignes) : { [m.uid]: normaliserConsignes(db.consignes[m.uid]) },
      matchs: (db.matchs || []).map(normaliserMatch).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date)),
      calendrier: calendrierDemo(db),   // calendrier.js
    };
  }
  if (!(await demarrerFirebase())) return null;
  try {
    const g = commeCoach ? groupeCoach(code) : groupe(code);
    const [bilans, defi, consignes, matchs, calendrier] = await Promise.all([
      g.collection("bilans").get(),
      g.collection("reglages").doc("defi").get(),
      commeCoach ? g.collection("consignes").get() : g.collection("consignes").doc(m.uid).get(),
      // Matchs (match.js) : si les règles ne sont pas encore recollées, on fait sans
      g.collection("matchs").get().catch(() => null),
      // Calendrier (calendrier.js) : idem, sans les règles « calendrier » on fait sans
      g.collection("calendrier").get().catch(() => null),
    ]);
    const lesConsignes = {};
    if (commeCoach) consignes.docs.forEach((d) => { lesConsignes[d.id] = normaliserConsignes(d.data()); });
    else lesConsignes[m.uid] = normaliserConsignes(consignes.exists ? consignes.data() : null);
    return {
      bilans: bilans.docs.map((d) => normaliserBilan({ ...d.data(), uid: d.id })).filter(Boolean),
      defi: normaliserDefi(defi.exists ? defi.data() : null),
      consignes: lesConsignes,
      matchs: matchs ? matchs.docs.map((d) => normaliserMatch({ ...d.data(), id: d.id })).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date)) : [],
      calendrier: calendrier ? trierEvenements(calendrier.docs.map((d) => normaliserEvenement({ ...d.data(), id: d.id })).filter(Boolean)) : [],
    };
  } catch (e) {
    return null;
  }
}

function mapObjet(objet, f) { return Object.fromEntries(Object.entries(objet || {}).map(([k, v]) => [k, f(v)])); }

// Le joueur note qu'il a fait un exo du coach (il ne peut changer que « faits »)
// Le joueur coche un exo du coach (et, pour une technique, ajoute son ressenti).
// Renvoie un message d'erreur ou "".
async function noterFaitConsigne(faits, ressentis) {
  const m = moi();
  if (!m) return "";
  const champs = ressentis ? { faits, ressentis } : { faits };
  if (modeDemo()) {
    const db = baseDemo();
    db.consignes[m.uid] = { ...normaliserConsignes(db.consignes[m.uid]), ...champs };
    ecrireStockage("demo", db);
    return "";
  }
  if (!(await demarrerFirebase())) return "Pas de connexion.";
  try { await groupe(m.code).collection("consignes").doc(m.uid).update(champs); return ""; }
  catch (e) { return "Ressenti refusé par Firebase : il faut recoller les dernières règles (outils/regles-firestore.txt)."; }
}


/* ---------- Connexion Google et coachs ---------- */

// Un coach = un compte Google dont l'adresse est dans les règles Firestore.
// On le découvre en essayant d'ouvrir le groupe (seul un coach en a le droit).
let estCoachConfirme = null;   // null = pas encore vérifié, true / false
const groupeCoach = (code) => groupe(code);
function codeCoach() { return CODE_GROUPE; }

// Connexion Google (joueurs et coachs). La fenêtre Google doit s'ouvrir TOUT DE
// SUITE après l'appui, sinon le téléphone la bloque : Firebase est chargé dès
// l'ouverture de la page ; s'il ne l'est pas encore, on demande un 2e appui.
async function connecterGoogle() {
  if (modeDemo()) return "";
  if (!window.firebase || !base) {
    if (!(await demarrerFirebase())) return "Pas de connexion. Vérifie le réseau et réessaie.";
    return "C'est prêt : appuie encore une fois sur le bouton de connexion.";
  }
  try {
    await firebase.auth().signInWithPopup(new firebase.auth.GoogleAuthProvider());
    return "";
  } catch (e) {
    // Message clair selon l'erreur de Firebase (le code entre parenthèses aide à dépanner)
    const code = (e && e.code) || "inconnue";
    const messages = {
      "auth/popup-blocked": "La fenêtre de connexion Google a été bloquée : autorise les fenêtres (pop-up) pour ce site, puis réessaie.",
      "auth/popup-closed-by-user": "Fenêtre de connexion fermée avant la fin. Réessaie.",
      "auth/cancelled-popup-request": "Connexion annulée. Réessaie.",
      "auth/unauthorized-domain": "Ce site n'est pas autorisé dans Firebase : Authentication > Paramètres > Domaines autorisés > ajouter altus-golf.github.io.",
      "auth/operation-not-allowed": "La connexion Google n'est pas activée dans Firebase : Authentication > Méthode de connexion > Google.",
      "auth/network-request-failed": "Pas de connexion. Vérifie le réseau et réessaie.",
    };
    return (messages[code] || "Connexion Google impossible.") + ` (erreur : ${code})`;
  }
}

async function deconnecter() {
  ecrireStockage("moi", null);
  estCoachConfirme = null;
  if (modeDemo()) { ecrireStockage("coachDemo", null); return; }
  try { await firebase.auth().signOut(); } catch (e) { /* rien */ }
}

// Coach ? En démo : bouton « Entrer (démo) ». En vrai : vérifié par verifierCoach.
function coachConnecte() {
  if (modeDemo()) return lireStockage("coachDemo", false) === true;
  return !!utilisateurGoogle() && estCoachConfirme === true;
}
function entrerCoachDemo() { ecrireStockage("coachDemo", true); }

// Essaie d'ouvrir le groupe (sans risque s'il l'est déjà) : réussi = ce compte est coach
async function verifierCoach() {
  if (modeDemo() || !utilisateurGoogle()) return;
  try {
    await groupe(CODE_GROUPE).set({ nom: "Altus Performance" }, { merge: true });
    estCoachConfirme = true;
  } catch (e) {
    estCoachConfirme = false;
  }
}

// Défis : changements = { lundi: { fiches, message } } (une ou plusieurs semaines, en UNE écriture).
// On réécrit tout le document : planning + semaine en cours en clair (pour les téléphones restés sur une
// ancienne version). Les semaines de plus de 10 semaines sont oubliées.
async function ecrireDefiSemaines(actuel, changements) {
  const planning = { ...((actuel && actuel.planning) || {}) };
  // L'ancien format (sans planning) : la semaine qu'il contient entre dans le planning
  if (actuel && actuel.lundi && !(actuel.lundi in planning)) planning[actuel.lundi] = { fiches: actuel.fiches, message: actuel.message };
  Object.entries(changements || {}).forEach(([l, sem]) => { planning[l] = { fiches: sem.fiches.slice(0, MAX_DEFIS), message: (sem.message || "").slice(0, 200) }; });
  const limite = dateEnTexte(ajouterJours(texteEnDate(lundiDe()), -70));
  Object.keys(planning).forEach((l) => { if (l < limite) delete planning[l]; });
  const cetteSemaine = planning[lundiDe()] || { fiches: [], message: "" };
  return ecrireDefi({ fiches: cetteSemaine.fiches, lundi: lundiDe(), message: cetteSemaine.message, planning });
}
async function ecrireDefi(defi) {
  defi = { ...defi, fiche: defi.fiches[0] || "" };   // « fiche » : pour les téléphones encore sur l'ancienne version
  if (modeDemo()) { const db = baseDemo(); db.defi = defi; ecrireStockage("demo", db); return ""; }
  try { await groupeCoach(codeCoach()).collection("reglages").doc("defi").set(defi); return ""; } catch (e) { return "Enregistrement refusé (connexion coach ?)."; }
}

// Match play (match.js) : ajouter / effacer un match. Renvoie un message d'erreur ou "".
async function ajouterMatch(match) {
  if (modeDemo()) {
    const db = baseDemo();
    db.matchs = db.matchs || [];
    db.matchs.push({ ...match, id: "m" + Date.now() });
    ecrireStockage("demo", db);
    return "";
  }
  if (!(await demarrerFirebase())) return "Pas de connexion.";
  try {
    await groupe(CODE_GROUPE).collection("matchs").add({ ...match, cree: Date.now() });
    return "";
  } catch (e) {
    return "Match refusé par Firebase : il faut recoller les dernières règles (outils/regles-firestore.txt).";
  }
}
async function effacerMatch(id) {
  if (modeDemo()) {
    const db = baseDemo();
    db.matchs = (db.matchs || []).filter((x) => x.id !== id);
    ecrireStockage("demo", db);
    return "";
  }
  try { await groupe(CODE_GROUPE).collection("matchs").doc(id).delete(); return ""; }
  catch (e) { return "Effacement refusé."; }
}

// Coach : retirer un joueur du groupe (son bilan + ses exos donnés).
// Un joueur qui utilise encore le site réapparaît dès qu'il joue un exo.
async function supprimerJoueur(uid) {
  if (modeDemo()) { const db = baseDemo(); delete db.bilans[uid]; delete db.consignes[uid]; if (db.forme) delete db.forme[uid]; if (db.prepa) delete db.prepa[uid]; if (db.mesures) delete db.mesures[uid]; if (db.seancesCoach) delete db.seancesCoach[uid]; ecrireStockage("demo", db); return ""; }
  try {
    const g = groupeCoach(codeCoach());
    await g.collection("bilans").doc(uid).delete();
    await g.collection("consignes").doc(uid).delete();
    // Forme et prépa (données confidentielles) : effacées aussi ; sans effet si les règles ne sont pas encore recollées
    for (const c of ["forme", "prepa", "mesures", "seances"]) { try { await g.collection(c).doc(uid).delete(); } catch (e) { /* règles pas encore à jour */ } }
    return "";
  } catch (e) {
    return "Suppression refusée (connexion coach ?).";
  }
}

async function ecrireConsignes(uid, c) {
  if (modeDemo()) { const db = baseDemo(); db.consignes[uid] = c; ecrireStockage("demo", db); return ""; }
  try {
    const doc = groupeCoach(codeCoach()).collection("consignes").doc(uid);
    if (!c.exos.length && !c.message && !c.prenom && !c.supprime) await doc.delete(); else await doc.set(c);
    return "";
  } catch (e) {
    return "Enregistrement refusé (connexion coach ?).";
  }
}


/* ---------- Données reçues = non fiables : on vérifie tout ---------- */

const idFicheValide = (id) => typeof id === "string" && /^[a-z0-9-]{1,60}$/.test(id);
const nombreOk = (n, max = 100000) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;

function normaliserBilan(b) {
  if (!b || typeof b !== "object" || typeof b.prenom !== "string" || typeof b.uid !== "string") return null;
  const exos = {};
  for (const [id, e] of Object.entries(b.exos && typeof b.exos === "object" ? b.exos : {})) {
    if (idFicheValide(id) && e && nombreOk(e.n) && nombreOk(e.moy) && nombreOk(e.record) && jourValide(e.recordD)) exos[id] = { n: e.n, moy: e.moy, record: e.record, recordD: e.recordD };
  }
  const hist = {};
  for (const [id, liste] of Object.entries(b.hist && typeof b.hist === "object" ? b.hist : {})) {
    // En ligne : [{ d, v }] ; en démo : [[d, v]]
    if (idFicheValide(id) && Array.isArray(liste)) {
      hist[id] = liste.map((x) => (Array.isArray(x) ? x : x && typeof x === "object" ? [x.d, x.v] : null))
        .filter((x) => x && jourValide(x[0]) && nombreOk(x[1])).slice(b.source === "classeur" ? -LIMITE_HIST_CLASSEUR : -30);
    }
  }
  const s = b.semaine && typeof b.semaine === "object" ? b.semaine : {};
  const defi = b.defi && typeof b.defi === "object" && jourValide(b.defi.lundi) && idFicheValide(b.defi.fiche) && nombreOk(b.defi.meilleur) ? { lundi: b.defi.lundi, fiche: b.defi.fiche, meilleur: b.defi.meilleur } : null;
  return {
    uid: b.uid,
    prenom: b.prenom.slice(0, 30),
    annee: Number.isInteger(b.annee) ? b.annee : 0,
    maj: jourValide(b.maj) ? b.maj : "",
    exos,
    dist: normaliserDist(b.dist),
    hist,
    semaine: { lundi: jourValide(s.lundi) ? s.lundi : "", n: nombreOk(s.n, 10000) ? s.n : 0 },
    defi,
    // Historique importé du classeur (« classeur ») ; historique repris par un joueur (id du bilan importé)
    source: b.source === "classeur" ? "classeur" : "",
    repris: typeof b.repris === "string" && /^classeur-[a-z0-9-]{1,40}$/.test(b.repris) ? b.repris : "",
  };
}

// Plusieurs défis par semaine (choix de l'utilisateur, 19/11/2026) : { fiches: [ids ≤ 5], lundi, message }.
// L'ancien format { fiche } (un seul défi) est encore accepté.
// Réussite par distance des exos interactifs : { exo: { distance: [réussis, tentés] } }
function normaliserDist(dist) {
  const res = {};
  for (const [exo, parD] of Object.entries(dist && typeof dist === "object" ? dist : {})) {
    if (!EXOS_POINTS[exo] || !parD || typeof parD !== "object") continue;
    const ok = {};
    for (const [d, x] of Object.entries(parD)) {
      if (/^\d{1,3}(\.\d{1,2})?$/.test(d) && Array.isArray(x) && Number.isInteger(x[0]) && Number.isInteger(x[1]) && x[0] >= 0 && x[0] <= x[1] && x[1] <= 100000) ok[d] = [x[0], x[1]];
    }
    if (Object.keys(ok).length) res[exo] = ok;
  }
  return res;
}

// Défis : { fiches, lundi, message } = semaine en cours (lu aussi par les anciennes versions du site)
// + planning { "AAAA-MM-JJ" (lundi) : { fiches, message } } = semaines planifiées à l'avance par les coachs
// (22/11/2026). Une semaine présente dans planning passe avant le reste, même vide (défis retirés ou décalés).
function normaliserSemaineDefi(x) {
  if (!x || typeof x !== "object") return null;
  return {
    fiches: [...new Set((Array.isArray(x.fiches) ? x.fiches : []).filter(idFicheValide))].slice(0, MAX_DEFIS),
    message: typeof x.message === "string" ? x.message.slice(0, 200) : "",
  };
}
function normaliserDefi(d) {
  if (!d || typeof d !== "object") return null;
  const planning = {};
  if (d.planning && typeof d.planning === "object") {
    Object.entries(d.planning).forEach(([l, x]) => { const sem = normaliserSemaineDefi(x); if (jourValide(l) && sem) planning[l] = sem; });
  }
  const liste = Array.isArray(d.fiches) ? d.fiches : [d.fiche];
  const actuelle = jourValide(d.lundi) ? normaliserSemaineDefi({ fiches: liste, message: d.message }) : null;
  if (!actuelle && !Object.keys(planning).length) return null;
  return { fiches: actuelle ? actuelle.fiches : [], lundi: jourValide(d.lundi) ? d.lundi : "", message: actuelle ? actuelle.message : "", planning };
}
const MAX_DEFIS = 40;   // pas de vraie limite : le coach peut mettre tous les exos (choix de l’utilisateur, 20/11/2026)

// Lien TPI du joueur (prépa physique, 23/11/2026) : seulement une adresse web http(s), sans espace
function lienTpiValide(u) { return typeof u === "string" && u.length <= 2000 && /^https?:\/\/[^\s<>"']+$/i.test(u); }

function normaliserSauvegarde(x) {
  const d = x && typeof x === "object" ? x : {};
  const scores = {};
  for (const [id, liste] of Object.entries(d.scores && typeof d.scores === "object" ? d.scores : {})) {
    if (!idFicheValide(id) || !Array.isArray(liste)) continue;
    scores[id] = liste.filter((s) => s && jourValide(s.d) && nombreOk(s.v))
      .map((s) => ({ t: nombreOk(s.t, 1e13) ? s.t : 0, d: s.d, v: s.v })).slice(-2000);
  }
  return {
    scores,
    repris: typeof d.repris === "string" && /^classeur-[a-z0-9-]{1,40}$/.test(d.repris) ? d.repris : "",
    techniques: (Array.isArray(d.techniques) ? d.techniques : []).filter((x) => x && idFicheValide(x.id) && jourValide(x.d)).map((x) => ({ id: x.id, d: x.d })).slice(-200),
    effaces: (Array.isArray(d.effaces) ? d.effaces : []).filter((t) => nombreOk(t, 1e13) || (typeof t === "string" && /^[a-z0-9-]{1,40}\|\d{1,14}$/.test(t))).slice(-1000),
    effacesCoach: (Array.isArray(d.effacesCoach) ? d.effacesCoach : []).filter((t) => nombreOk(t, 1e13)).slice(-300),
    tours: normaliserToursSauvegarde(d.tours),
    ladders: normaliserLadders(d.ladders),   // exos-altus.js : historique des Ladders (12/12/2026)
    detailsTC: normaliserDetailsTC(d.detailsTC),   // exos-altus.js : détail par distance des Test Center Fix (17/12/2026)
    tpi: lienTpiValide(d.tpi) ? d.tpi : "",
    tpiMaj: nombreOk(d.tpiMaj, 1e13) ? d.tpiMaj : 0,
  };
}

// Tours des exos interactifs (détail par distance) : { exo: [{ t, d, mode, rentres, total, fini, rates, tentes }] }
function normaliserToursSauvegarde(x) {
  const res = {};
  const parDistance = (o) => {
    const r = {};
    for (const [k, n] of Object.entries(o && typeof o === "object" ? o : {})) if (/^\d{1,3}(\.\d{1,2})?$/.test(k) && Number.isInteger(n) && n >= 0 && n <= 1000) r[k] = n;
    return r;
  };
  for (const [exo, liste] of Object.entries(x && typeof x === "object" ? x : {})) {
    if (!/^[a-z0-9-]{1,40}$/.test(exo) || !Array.isArray(liste)) continue;
    res[exo] = liste.filter((t) => t && nombreOk(t.t, 1e13) && jourValide(t.d))
      .map((t) => ({ t: t.t, d: t.d, mode: typeof t.mode === "string" ? t.mode.slice(0, 40) : "", rentres: nombreOk(t.rentres, 1000) ? t.rentres : 0,
        total: nombreOk(t.total, 1000) ? t.total : 0, fini: t.fini === true, rates: parDistance(t.rates), tentes: parDistance(t.tentes) }))
      .slice(-300);
  }
  return res;
}

function normaliserConsignes(c) {
  const d = c && typeof c === "object" ? c : {};
  const exos = [...new Set((Array.isArray(d.exos) ? d.exos : []).filter(idFicheValide))].slice(0, 10);
  const faits = {};
  for (const [id, j] of Object.entries(d.faits && typeof d.faits === "object" ? d.faits : {})) if (idFicheValide(id) && jourValide(j)) faits[id] = j;
  // Technique : durée (min) ou nombre de balles fixé par le coach
  const reglages = {};
  for (const [id, r] of Object.entries(d.reglages && typeof d.reglages === "object" ? d.reglages : {})) {
    if (!idFicheValide(id) || !r || typeof r !== "object") continue;
    if (Number.isInteger(r.temps) && r.temps > 0 && r.temps <= 600) reglages[id] = { temps: r.temps };
    else if (Number.isInteger(r.balles) && r.balles > 0 && r.balles <= 1000) reglages[id] = { balles: r.balles };
  }
  // Ressentis écrits par le joueur après une technique (les plus récents d'abord)
  const ressentis = (Array.isArray(d.ressentis) ? d.ressentis : [])
    .filter((x) => x && idFicheValide(x.id) && jourValide(x.d) && typeof x.texte === "string")
    .map((x) => ({ id: x.id, d: x.d, texte: x.texte.slice(0, 300) })).slice(0, 30);
  // Scores à effacer demandés par un coach (erreur de saisie) : { id, d, v, cle }
  const aEffacer = (Array.isArray(d.aEffacer) ? d.aEffacer : [])
    .filter((e) => e && idFicheValide(e.id) && jourValide(e.d) && nombreOk(e.v) && nombreOk(e.cle, 1e13))
    .map((e) => ({ id: e.id, d: e.d, v: e.v, cle: e.cle, t: nombreOk(e.t, 1e13) ? e.t : 0 })).slice(-50);
  // Nouveau prénom donné par un coach (06/12/2026, ex. deux « Tom » → « Tom I » / « Tom L ») : appliqué par son téléphone
  const prenom = typeof d.prenom === "string" ? d.prenom.trim().slice(0, 30) : "";
  // Profil supprimé définitivement par un coach (30/12/2026) : heure de la suppression ; son téléphone se vide une fois
  const supprime = nombreOk(d.supprime, 1e13) ? d.supprime : 0;
  return { exos, message: typeof d.message === "string" ? d.message.slice(0, 300) : "", faits, reglages, ressentis, aEffacer, prenom, supprime };
}

/* =========================================================
   🎬 Vidéos (24/11/2026, demande du coach)
   Les coachs donnent des vidéos à un ou plusieurs joueurs (lien Google Drive ou YouTube) ;
   chaque joueur voit SES vidéos dans son onglet 🎬 Vidéos et les regarde DANS l'appli.
   PERSONNEL (choix du coach) : pas de vidéothèque commune, un joueur ne voit que les siennes.
   Rien n'est stocké chez nous : seulement le lien. Le fichier Drive doit être partagé
   « Tous les utilisateurs disposant du lien » (sinon le joueur voit « Accès refusé »).
   En ligne : groupes/ALTUS/videos/<uid> { uid, prenom, maj, videos: [{ id, titre, url, theme, format, note, d }] }
   écrit SEULEMENT par les coachs, lu par le joueur lui-même et les coachs (règles, bloc « videos »).
   Sur le téléphone du joueur : altus-v1:videos (pour les revoir sans réseau) et altus-v1:videosVues
   (vidéos déjà ouvertes → étiquette « Nouveau » et point sur l'onglet).
   Actions « vid-… » (routées par app.js → actionVideos).
   ========================================================= */

const MAX_VIDEOS = 100;
const THEMES_VIDEOS = [["swing", "Grand jeu"], ["petit-jeu", "Petit jeu"], ["putting", "Putting"], ["prepa", "Prépa physique"], ["mental", "Mental"], ["autre", "Autre"]];
// Format de la vidéo : les vidéos filmées au téléphone sont souvent verticales
const FORMATS_VIDEOS = [["v", "Verticale (téléphone)"], ["h", "Horizontale"]];

let videosCoach = null;            // coach : { uid: doc normalisé } (ou { erreur: true })
let videosCoachChargement = false;
let mesVideos = null;              // joueur : son doc (null = pas encore lu)
let mesVideosChargement = false;
let videoOuverte = null;           // vidéo dont le lecteur est ouvert (une à la fois)
let filtreVideos = "toutes";       // joueur : thème affiché
let vidBrouillon = null;           // coach : formulaire « Ajouter une vidéo »
let vidJoueurCoach = null;         // coach : joueur dont on regarde la liste
let messageVideos = "";

/* ---------- Liens acceptés ---------- */
// Reconnaît le lien collé par le coach. Renvoie { type, id } ou null si ce n'est pas un lien web.
//  - drive : un fichier Google Drive (lu dans l'appli, téléchargeable)
//  - dossier : un dossier Google Drive (liste des fichiers dans l'appli)
//  - youtube : une vidéo YouTube (non répertoriée de préférence)
//  - lien : un autre site (ouvert dans un nouvel onglet)
function sourceVideo(texte) {
  if (typeof texte !== "string" || texte.length > 500) return null;
  let u;
  try { u = new URL(texte.trim()); } catch (e) { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const lien = u.href;
  let r = lien.match(/^https?:\/\/(?:drive|docs)\.google\.com\/(?:a\/[^/]+\/)?file\/d\/([\w-]{10,})/);
  if (r) return { type: "drive", id: r[1] };
  r = lien.match(/^https?:\/\/drive\.google\.com\/(?:open|uc)\?(?:.*&)?id=([\w-]{10,})/);
  if (r) return { type: "drive", id: r[1] };
  r = lien.match(/^https?:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]{10,})/);
  if (r) return { type: "dossier", id: r[1] };
  r = lien.match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/);
  if (r) return { type: "youtube", id: r[1] };
  return { type: "lien", id: "" };
}
const NOMS_SOURCES = { drive: "Vidéo Google Drive", dossier: "Dossier Google Drive", youtube: "Vidéo YouTube", lien: "Autre site (ouvert dans un nouvel onglet)" };

// Adresses construites à partir de l'identifiant reconnu (lettres, chiffres, - et _ seulement)
function adressesVideo(v) {
  const s = sourceVideo(v.url);
  if (!s) return null;
  if (s.type === "drive") return { s, lecteur: `https://drive.google.com/file/d/${s.id}/preview`, ouvrir: `https://drive.google.com/file/d/${s.id}/view`, telecharger: `https://drive.google.com/uc?export=download&id=${s.id}` };
  if (s.type === "dossier") return { s, lecteur: `https://drive.google.com/embeddedfolderview?id=${s.id}#grid`, ouvrir: `https://drive.google.com/drive/folders/${s.id}` };
  if (s.type === "youtube") return { s, lecteur: `https://www.youtube-nocookie.com/embed/${s.id}?rel=0`, ouvrir: `https://www.youtube.com/watch?v=${s.id}` };
  return { s, ouvrir: v.url };
}

/* ---------- Données (reçues en ligne = non fiables) ---------- */
function normaliserVideo(v) {
  if (!v || typeof v !== "object") return null;
  if (typeof v.id !== "string" || !/^[a-z0-9]{6,24}$/.test(v.id)) return null;
  if (typeof v.titre !== "string" || !v.titre.trim()) return null;
  if (!sourceVideo(v.url) || !jourValide(v.d)) return null;
  return {
    id: v.id, titre: v.titre.trim().slice(0, 80), url: v.url.trim().slice(0, 500), d: v.d,
    theme: THEMES_VIDEOS.some(([t]) => t === v.theme) ? v.theme : "autre",
    format: v.format === "h" ? "h" : "v",
    note: typeof v.note === "string" ? v.note.slice(0, 500) : "",
  };
}
function normaliserVideos(doc) {
  const d = doc && typeof doc === "object" ? doc : {};
  const vues = new Set();
  const videos = (Array.isArray(d.videos) ? d.videos : []).map(normaliserVideo)
    .filter((v) => v && !vues.has(v.id) && vues.add(v.id))
    .sort((a, b) => b.d.localeCompare(a.d)).slice(0, MAX_VIDEOS);
  return { uid: typeof d.uid === "string" ? d.uid : "", prenom: typeof d.prenom === "string" ? d.prenom.slice(0, 30) : "", maj: jourValide(d.maj) ? d.maj : "", videos };
}
const idVideo = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const nomTheme = (t) => (THEMES_VIDEOS.find(([id]) => id === t) || THEMES_VIDEOS[THEMES_VIDEOS.length - 1])[1];

// Vidéos déjà ouvertes par le joueur (sur SON téléphone seulement)
const videosVues = () => new Set(lireStockage("videosVues", []));
function marquerVideoVue(id) {
  const l = [...videosVues()].filter((x) => x !== id);
  l.push(id);
  ecrireStockage("videosVues", l.slice(-300));
}
// Nombre de vidéos pas encore ouvertes (point sur l'onglet 🎬 Vidéos)
function nouvellesVideos() {
  if (!mesVideos) return 0;
  const vues = videosVues();
  return mesVideos.videos.filter((v) => !vues.has(v.id)).length;
}

/* ---------- Lecture / écriture en ligne ---------- */
// Joueur : lit SES vidéos (appelé à chaque chargerGroupe) ; ne redessine que si quelque chose a changé
async function chargerMesVideos() {
  const m = moi();
  if (!m || mesVideosChargement || PRENOMS_COACHS.includes(m.prenom)) return;
  mesVideosChargement = true;
  let doc = null;
  if (modeDemo()) doc = normaliserVideos(videosDemo(baseDemo())[m.uid]);
  else if (await demarrerFirebase()) {
    try { const d = await groupe(m.code).collection("videos").doc(m.uid).get(); doc = normaliserVideos(d.exists ? d.data() : null); }
    catch (e) { doc = null; }   // pas de réseau, ou règles « videos » pas encore recollées
  }
  if (doc) ecrireStockage("videos", doc);
  const avant = JSON.stringify(mesVideos);
  mesVideos = doc || normaliserVideos(lireStockage("videos", null));
  mesVideosChargement = false;
  if (JSON.stringify(mesVideos) !== avant) afficherVue();
}
// Coach : toutes les vidéos du groupe
async function chargerVideosCoach() {
  if (videosCoachChargement) return;
  videosCoachChargement = true;
  const res = {};
  let erreur = false;
  if (modeDemo()) {
    const db = baseDemo();
    Object.entries(videosDemo(db)).forEach(([uid, f]) => { res[uid] = normaliserVideos(f); });
  } else if (await demarrerFirebase()) {
    try {
      const l = await groupeCoach(codeCoach()).collection("videos").get();
      l.forEach((doc) => { res[doc.id] = normaliserVideos(doc.data()); });
    } catch (e) { erreur = true; }
  } else erreur = true;
  videosCoach = erreur ? { erreur: true } : res;
  videosCoachChargement = false;
  afficherVue();
}
async function ecrireVideosDe(j, videos) {
  const doc = { uid: j.uid, prenom: j.prenom, maj: dateEnTexte(new Date()), videos: videos.slice(0, MAX_VIDEOS) };
  if (modeDemo()) { const db = baseDemo(); db.videos = db.videos || {}; db.videos[j.uid] = doc; ecrireStockage("demo", db); }
  else {
    try { await groupeCoach(codeCoach()).collection("videos").doc(j.uid).set(doc); }
    catch (e) { return `Enregistrement refusé pour ${j.prenom} : vérifie que le bloc « videos » a bien été ajouté aux règles Firestore.`; }
  }
  videosCoach[j.uid] = normaliserVideos(doc);
  return "";
}
// Mode démo : quelques vidéos fictives par joueur (liens inventés : le lecteur affichera une erreur Drive)
function videosDemo(db) {
  db.videos = db.videos || {};
  let change = false;
  Object.values(db.bilans || {}).forEach((b, k) => {
    if (db.videos[b.uid] || b.source === "classeur") return;
    const jour = (n) => dateEnTexte(ajouterJours(new Date(), -n));
    db.videos[b.uid] = { uid: b.uid, prenom: b.prenom, maj: jour(0), videos: [
      { id: "demo1" + k + "aa", titre: "Analyse swing : face au club", url: "https://drive.google.com/file/d/1DEMOabcdefghijklmnop" + k + "/view?usp=sharing", theme: "swing", format: "v", note: "Regarde la position des mains au sommet. On en parle mardi.", d: jour(1) },
      { id: "demo2" + k + "bb", titre: "Routine de putting", url: "https://youtu.be/dQw4w9WgXcQ", theme: "putting", format: "h", note: "", d: jour(6) },
      { id: "demo3" + k + "cc", titre: "Bunker : sortie avec le sand wedge", url: "https://drive.google.com/file/d/1DEMOqrstuvwxyz012345" + k + "/view", theme: "petit-jeu", format: "v", note: "Attention à la vitesse dans le sable.", d: jour(14) },
    ] };
    change = true;
  });
  if (change) ecrireStockage("demo", db);
  return db.videos;
}

/* ---------- Joueur : onglet 🎬 Vidéos ---------- */
function carteVideo(v, vues, pourCoach) {
  const a = adressesVideo(v);
  if (!a) return "";
  const ouverte = videoOuverte === v.id && a.lecteur;
  const nouveau = !pourCoach && !vues.has(v.id);
  const lien = (href, texte) => `<a class="bouton" href="${echapper(href)}" target="_blank" rel="noopener noreferrer">${texte}</a>`;
  return `<article class="carte-video${ouverte ? " ouverte" : ""}">
    <div class="video-tete">
      <h3>${echapper(v.titre)}</h3>
      ${nouveau ? `<span class="statut statut-nouveau">Nouveau</span>` : ""}
    </div>
    <p class="video-infos"><span class="pastille-theme">${echapper(nomTheme(v.theme))}</span> donnée le ${echapper(dateLisible(v.d))}</p>
    ${v.note ? `<p class="video-note">${echapper(v.note)}</p>` : ""}
    ${ouverte ? `<div class="video-cadre ${a.s.type === "dossier" ? "video-dossier" : v.format === "h" ? "video-h" : "video-v"}">
      <iframe src="${echapper(a.lecteur)}" title="${echapper(v.titre)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>` : ""}
    <div class="video-actions">
      ${a.lecteur ? `<button type="button" class="bouton ${ouverte ? "" : "principal"}" data-a="vid-lire" data-id="${echapper(v.id)}">${ouverte ? "Fermer" : a.s.type === "dossier" ? "📂 Voir le dossier" : "▶ Regarder"}</button>` : ""}
      ${a.s.type === "drive" ? lien(a.telecharger, "⬇ Télécharger") : ""}
      ${lien(a.ouvrir, a.s.type === "youtube" ? "Ouvrir sur YouTube" : a.s.type === "lien" ? "Ouvrir le lien" : "Ouvrir dans Drive")}
      ${pourCoach ? `<button type="button" class="bouton danger" data-a="vid-effacer" data-id="${echapper(v.id)}">🗑 Retirer</button>` : ""}
    </div>
  </article>`;
}
function vueVideos() {
  if (!mesVideos) {
    mesVideos = lireStockage("videos", null) ? normaliserVideos(lireStockage("videos", null)) : null;
    if (!mesVideos) { Promise.resolve().then(chargerMesVideos); return `<p class="petit">Chargement de tes vidéos…</p>`; }
  }
  const vues = videosVues();
  const themes = THEMES_VIDEOS.filter(([t]) => mesVideos.videos.some((v) => v.theme === t));
  if (filtreVideos !== "toutes" && !themes.some(([t]) => t === filtreVideos)) filtreVideos = "toutes";
  const liste = mesVideos.videos.filter((v) => filtreVideos === "toutes" || v.theme === filtreVideos);
  return `<section class="bloc pr-bloc bloc-videos">
    <h2 class="bloc-titre">🎬 Mes vidéos</h2>
    ${!mesVideos.videos.length ? `<p class="petit">Pas encore de vidéo. Tes coachs t'en ajouteront ici (analyses de ton swing, consignes…).</p>` : `
      ${themes.length > 1 ? `<div class="filtres">${[["toutes", "Toutes"], ...themes].map(([t, n]) => `<button type="button" class="filtre ${filtreVideos === t ? "actif" : ""}" data-a="vid-filtre" data-t="${t}">${echapper(n)}</button>`).join("")}</div>` : ""}
      <div class="liste-videos">${liste.map((v) => carteVideo(v, vues, false)).join("")}</div>
      <p class="petit">Si une vidéo affiche « Accès refusé », dis-le à ton coach : le fichier n'est pas encore partagé.</p>`}
  </section>`;
}

/* ---------- Coach : onglet 🎬 Vidéos ---------- */
// Joueurs qui peuvent recevoir des vidéos : inscrits sur le site (pas les historiques importés), sans les coachs
const joueursVideos = () => joueursDuRapport().filter((j) => j.source !== "classeur" && !PRENOMS_COACHS.includes(j.prenom));   // classeur.js
const nouveauBrouillonVideo = () => ({ titre: "", lien: "", theme: "swing", format: "v", note: "", joueurs: [] });

function vueCoachVideos() {
  if (!videosCoach) { Promise.resolve().then(chargerVideosCoach); return `<p class="petit">Chargement des vidéos…</p>`; }
  if (videosCoach.erreur) return `<section class="bloc pr-bloc"><h2 class="bloc-titre">🎬 Vidéos</h2>
    <p class="erreur">Impossible de lire les vidéos. Vérifie que le bloc « videos » a bien été ajouté aux règles Firestore (console Firebase).</p>
    <button type="button" class="bouton" data-a="vid-actualiser">↻ Réessayer</button></section>`;
  if (!vidBrouillon) vidBrouillon = nouveauBrouillonVideo();
  const b = vidBrouillon;
  const joueurs = joueursVideos();
  if (!joueurs.some((j) => j.uid === vidJoueurCoach)) vidJoueurCoach = (joueurs[0] || {}).uid || null;
  const s = b.lien.trim() ? sourceVideo(b.lien) : null;
  const option = (v, choisi, texte) => `<option value="${echapper(v)}" ${v === choisi ? "selected" : ""}>${echapper(texte)}</option>`;
  const nb = (uid) => ((videosCoach[uid] || {}).videos || []).length;
  const sel = joueurs.find((j) => j.uid === vidJoueurCoach);
  const listeSel = sel ? ((videosCoach[sel.uid] || {}).videos || []) : [];
  return `<section class="bloc pr-bloc">
      <h2 class="bloc-titre">➕ Donner une vidéo</h2>
      <label class="prepa-champ prepa-champ-large"><span>Lien Google Drive ou YouTube</span><input id="vid-lien" inputmode="url" maxlength="500" value="${echapper(b.lien)}" placeholder="https://drive.google.com/file/d/…"></label>
      ${b.lien.trim() ? `<p class="${s ? "bloc-info" : "erreur"}">${s ? `✅ ${NOMS_SOURCES[s.type]}` : "Ce n'est pas un lien web (il doit commencer par https://)."}</p>` : ""}
      <label class="prepa-champ prepa-champ-large"><span>Titre</span><input id="vid-titre" maxlength="80" value="${echapper(b.titre)}" placeholder="ex. Analyse swing : face au club"></label>
      <div class="prepa-saisie cal-saisie">
        <label class="prepa-champ"><span>Thème</span><select id="vid-theme" class="prepa-select">${THEMES_VIDEOS.map(([t, n]) => option(t, b.theme, n)).join("")}</select></label>
        <label class="prepa-champ"><span>Format</span><select id="vid-format" class="prepa-select">${FORMATS_VIDEOS.map(([f, n]) => option(f, b.format, n)).join("")}</select></label>
      </div>
      <label class="prepa-champ prepa-champ-large"><span>Message au joueur <small>(facultatif)</small></span><textarea id="vid-note" rows="2" maxlength="500" class="forme-commentaire">${echapper(b.note)}</textarea></label>
      <fieldset class="cal-joueurs"><legend>Pour qui ?</legend>
        ${joueurs.length ? joueurs.map((j) => `<label class="cal-case"><input type="checkbox" class="vid-joueur" data-uid="${echapper(j.uid)}" ${b.joueurs.includes(j.uid) ? "checked" : ""}> ${echapper(j.prenom)}</label>`).join("")
          : `<p class="petit">Aucun joueur inscrit sur le site pour l'instant.</p>`}
        ${joueurs.length > 1 ? `<button type="button" class="lien-bouton" data-a="vid-tous">${b.joueurs.length === joueurs.length ? "Tout décocher" : "Tout cocher"}</button>` : ""}
      </fieldset>
      ${messageVideos ? `<p class="${messageVideos.startsWith("✅") ? "bloc-info" : "erreur"}">${echapper(messageVideos)}</p>` : ""}
      <button type="button" class="bouton principal" data-a="vid-ajouter">Donner la vidéo</button>
      <details class="pr-categorie aide-videos"><summary><h3 class="pr-categorie-titre">Comment partager une vidéo Google Drive ?</h3></summary>
        <ol class="petit">
          <li>Dans Google Drive, clic droit sur la vidéo (ou ⋮ sur téléphone) → <strong>Partager</strong>.</li>
          <li>« Accès général » : choisir <strong>Tous les utilisateurs disposant du lien</strong> (rôle : Lecteur).</li>
          <li><strong>Copier le lien</strong> et le coller ici.</li>
        </ol>
        <p class="petit">Le joueur regarde la vidéo dans l'appli et peut la télécharger. Un dossier Drive partagé de la même façon marche aussi (le joueur voit la liste des fichiers). YouTube : mettre la vidéo en « Non répertoriée ».</p>
      </details>
    </section>
    <section class="bloc pr-bloc">
      <h2 class="bloc-titre">🎬 Vidéos par joueur</h2>
      ${joueurs.length ? `<div class="filtres">${joueurs.map((j) => `<button type="button" class="filtre ${j.uid === vidJoueurCoach ? "actif" : ""}" data-a="vid-joueur-coach" data-uid="${echapper(j.uid)}">${echapper(j.prenom)} <small>${nb(j.uid)}</small></button>`).join("")}</div>` : ""}
      ${sel ? (listeSel.length ? `<div class="liste-videos">${listeSel.map((v) => carteVideo(v, new Set(), true)).join("")}</div>` : `<p class="petit">${echapper(sel.prenom)} n'a pas encore de vidéo.</p>`) : ""}
      <p class="petit">🔒 Chaque joueur ne voit que ses propres vidéos, dans son onglet 🎬 Vidéos.</p>
      <button type="button" class="bouton" data-a="vid-actualiser">↻ Actualiser</button>
    </section>`;
}

// Champs du formulaire : on garde ce qui est tapé (le lien redessine pour dire s'il est reconnu)
document.addEventListener("input", (e) => {
  const id = e.target.id || "";
  if (!vidBrouillon || !id.startsWith("vid-")) return;
  const champs = { "vid-titre": "titre", "vid-note": "note", "vid-lien": "lien" };
  if (champs[id]) vidBrouillon[champs[id]] = e.target.value;
});
document.addEventListener("change", (e) => {
  const id = e.target.id || "";
  if (!vidBrouillon) return;
  if (id === "vid-theme") vidBrouillon.theme = e.target.value;
  if (id === "vid-format") vidBrouillon.format = e.target.value;
  if (id === "vid-lien") afficherVue();
  if (e.target.classList && e.target.classList.contains("vid-joueur")) {
    const uid = e.target.dataset.uid;
    vidBrouillon.joueurs = e.target.checked ? [...new Set([...vidBrouillon.joueurs, uid])] : vidBrouillon.joueurs.filter((x) => x !== uid);
    afficherVue();
  }
});

async function actionVideos(a, bouton) {
  // Joueur (et coach : aperçu) : ouvrir / fermer le lecteur
  if (a === "vid-lire") {
    const id = bouton.dataset.id;
    videoOuverte = videoOuverte === id ? null : id;
    if (videoOuverte && vue !== "coach") marquerVideoVue(id);
    return afficherVue();
  }
  if (a === "vid-filtre") { filtreVideos = bouton.dataset.t; videoOuverte = null; return afficherVue(); }
  if (vue !== "coach" || !coachConnecte()) return;
  messageVideos = "";
  if (a === "vid-actualiser") { videosCoach = null; return afficherVue(); }
  if (a === "vid-joueur-coach") { vidJoueurCoach = bouton.dataset.uid; videoOuverte = null; return afficherVue(); }
  if (a === "vid-tous") {
    const tous = joueursVideos().map((j) => j.uid);
    vidBrouillon.joueurs = vidBrouillon.joueurs.length === tous.length ? [] : tous;
    return afficherVue();
  }
  if (a === "vid-ajouter") {
    const b = vidBrouillon;
    const joueurs = joueursVideos().filter((j) => b.joueurs.includes(j.uid));
    if (!sourceVideo(b.lien)) messageVideos = "Colle le lien de la vidéo (Google Drive ou YouTube).";
    else if (!b.titre.trim()) messageVideos = "Donne un titre à la vidéo.";
    else if (!joueurs.length) messageVideos = "Coche au moins un joueur.";
    if (messageVideos) return afficherVue();
    const video = normaliserVideo({ id: idVideo(), titre: b.titre, url: b.lien.trim(), theme: b.theme, format: b.format, note: b.note.trim(), d: dateEnTexte(new Date()) });
    const erreurs = [];
    for (const j of joueurs) {
      const actuelles = (videosCoach[j.uid] || {}).videos || [];
      const err = await ecrireVideosDe(j, [video, ...actuelles]);
      if (err) erreurs.push(err);
    }
    if (erreurs.length) messageVideos = erreurs[0];
    else {
      messageVideos = `✅ Vidéo donnée à ${joueurs.map((j) => j.prenom).join(", ")}.`;
      vidJoueurCoach = joueurs[0].uid;
      vidBrouillon = nouveauBrouillonVideo();
    }
    return afficherVue();
  }
  if (a === "vid-effacer") {
    const j = joueursVideos().find((x) => x.uid === vidJoueurCoach);
    const liste = j ? ((videosCoach[j.uid] || {}).videos || []) : [];
    const v = liste.find((x) => x.id === bouton.dataset.id);
    if (!j || !v || !(await demanderConfirmation(`Retirer la vidéo « ${v.titre} » de ${j.prenom} ?`, "Oui, retirer"))) return;
    const err = await ecrireVideosDe(j, liste.filter((x) => x.id !== v.id));
    messageVideos = err || `✅ Vidéo retirée pour ${j.prenom}.`;
    return afficherVue();
  }
}

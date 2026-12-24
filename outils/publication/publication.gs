/**
 * Conseil comptoir : mise en ligne de la base pour les téléphones des patients.
 *
 * Toutes les 5 minutes, ce script cherche les brouillons Gmail déposés par le bouton
 * « Publier sur les téléphones » de l'appli, vérifie leur contenu, l'écrit dans la
 * base Firebase, puis les supprime.
 * Il ne regarde que les brouillons marqués, jamais les e-mails reçus, et n'envoie rien.
 *
 * Installation : choisir « installerPublication » en haut, puis « Exécuter » (une seule fois).
 */
const BASE_FIREBASE = 'https://ecran-pharma-default-rtdb.europe-west1.firebasedatabase.app';
const MARQUE = '[CONSEIL-PUBLICATION]';
const MARQUE_PHOTOS = '[CONSEIL-PHOTOS]';

function installerPublication() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'publierConseil'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  // Vérifie tout de suite que ce compte Google a le droit d'écrire dans Firebase.
  ecrire_('conseil/installation', new Date().toISOString());
  ScriptApp.newTrigger('publierConseil').timeBased().everyMinutes(5).create();
  console.log('Installation réussie : ce script vérifie maintenant toutes les 5 minutes.');
  publierConseil();
}

function publierConseil() {
  const verrou = LockService.getScriptLock();
  if (!verrou.tryLock(5000)) return;
  try {
    const tous = GmailApp.getDrafts().map(function (d) { return { brouillon: d, message: d.getMessage() }; });
    publierBase_(avecMarque_(tous, MARQUE));
    publierPhotos_(avecMarque_(tous, MARQUE_PHOTOS));
  } finally {
    verrou.releaseLock();
  }
}

/** Les brouillons déposés par l'appli, du plus récent au plus ancien. */
function avecMarque_(tous, marque) {
  return tous
    .filter(function (x) { return x.message.getSubject().indexOf(marque) === 0; })
    .sort(function (a, b) { return b.message.getDate().getTime() - a.message.getDate().getTime(); });
}

function publierBase_(brouillons) {
    if (!brouillons.length) return;
    const base = lireBase_(brouillons[0].message);          // le plus récent seulement
    const texte = JSON.stringify(base);
    const compresse = Utilities.gzip(Utilities.newBlob(texte, 'application/json', 'base.json'));
    ecrire_('conseil', {
      installation: null,
      v: base.cree,
      n: base.produits.length,
      z: Utilities.base64Encode(compresse.getBytes()),       // lu par les téléphones
      j: texte                                               // pour les téléphones anciens
    }, 'patch');                                             // « patch » : les photos déjà en ligne restent
    brouillons.forEach(function (x) { x.brouillon.deleteDraft(); });
    console.log(base.produits.length + ' produits mis en ligne.');
    // Photos qui ne servent plus à aucun produit publié : retirées.
    const utiles = {}, retirer = {};
    base.produits.forEach(function (p) { if (p.ph) utiles[p.ph] = true; });
    Object.keys(lire_('conseil/photos') || {}).forEach(function (k) { if (!utiles[k]) retirer[k] = null; });
    if (Object.keys(retirer).length) ecrire_('conseil/photos', retirer, 'patch');
}

function publierPhotos_(brouillons) {
  let n = 0;
  brouillons.forEach(function (x) {
    const envoi = lirePiece_(x.message, 'conseil-photos.json');
    const cles = envoi && envoi.format === 1 && envoi.photos ? Object.keys(envoi.photos) : [];
    const valide = cles.length > 0 && cles.every(function (k) {
      const v = envoi.photos[k];
      return /^[a-z0-9]{8,40}$/i.test(k) && typeof v === 'string' && v.length < 200000 && v.indexOf('/9j/') === 0;
    });
    if (!valide) { console.log('Un brouillon de photos n’a pas été reconnu : ignoré.'); return; }
    ecrire_('conseil/photos', envoi.photos, 'patch');
    x.brouillon.deleteDraft();
    n += cles.length;
  });
  if (n) console.log(n + ' photos mises en ligne.');
}

function lirePiece_(message, nom) {
  const piece = message.getAttachments().filter(function (p) {
    return p.getName().indexOf(nom) === 0;
  })[0];
  if (!piece) throw new Error('Brouillon sans fichier de base : supprimez-le puis republiez.');
  let blob = piece.copyBlob();
  if (/\.gz$/.test(piece.getName())) blob = Utilities.ungzip(blob.setContentType('application/x-gzip'));
  return JSON.parse(blob.getDataAsString('UTF-8'));
}

function lireBase_(message) {
  const base = lirePiece_(message, 'conseil-publication.json');
  const valide = base && base.format === 1 && typeof base.cree === 'string'
    && Array.isArray(base.produits) && base.produits.length > 0
    && base.produits.every(function (p) {
      return p && typeof p.ean === 'string' && typeof p.nom === 'string' && p.ean.indexOf('34009') !== 0;
    })
    && !(base.reglages && base.reglages.pinHash);
  if (!valide) throw new Error('Fichier de base non reconnu : rien n’a été mis en ligne.');
  return base;
}

/** Seulement la liste des clés (« shallow »), pas leur contenu. */
function lire_(chemin) {
  const reponse = UrlFetchApp.fetch(BASE_FIREBASE + '/' + chemin + '.json?shallow=true', {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  return reponse.getResponseCode() === 200 ? JSON.parse(reponse.getContentText()) : null;
}

function ecrire_(chemin, valeur, methode) {
  const reponse = UrlFetchApp.fetch(BASE_FIREBASE + '/' + chemin + '.json', {
    method: methode || 'put',
    contentType: 'application/json',
    payload: JSON.stringify(valeur),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  if (reponse.getResponseCode() !== 200) {
    throw new Error('Firebase a refusé (' + reponse.getResponseCode() + ') : vérifiez que ce compte Google a accès au projet Firebase de la TV.');
  }
}

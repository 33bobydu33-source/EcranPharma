/**
 * Conseil comptoir : mise en ligne de la base pour les téléphones des patients.
 *
 * Toutes les 5 minutes, ce script cherche le brouillon Gmail déposé par le bouton
 * « Publier sur les téléphones » de l'appli, vérifie son contenu, l'écrit dans la
 * base Firebase, puis supprime le brouillon.
 * Il ne regarde que les brouillons marqués, jamais les e-mails reçus, et n'envoie rien.
 *
 * Installation : choisir « installerPublication » en haut, puis « Exécuter » (une seule fois).
 */
const BASE_FIREBASE = 'https://ecran-pharma-default-rtdb.europe-west1.firebasedatabase.app';
const MARQUE = '[CONSEIL-PUBLICATION]';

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
    const brouillons = GmailApp.getDrafts()
      .map(function (d) { return { brouillon: d, message: d.getMessage() }; })
      .filter(function (x) { return x.message.getSubject().indexOf(MARQUE) === 0; })
      .sort(function (a, b) { return b.message.getDate().getTime() - a.message.getDate().getTime(); });
    if (!brouillons.length) return;
    const base = lireBase_(brouillons[0].message);          // le plus récent seulement
    const texte = JSON.stringify(base);
    const compresse = Utilities.gzip(Utilities.newBlob(texte, 'application/json', 'base.json'));
    ecrire_('conseil', {
      v: base.cree,
      n: base.produits.length,
      z: Utilities.base64Encode(compresse.getBytes()),       // lu par les téléphones
      j: texte                                               // pour les téléphones anciens
    });
    brouillons.forEach(function (x) { x.brouillon.deleteDraft(); });
    console.log(base.produits.length + ' produits mis en ligne.');
  } finally {
    verrou.releaseLock();
  }
}

function lireBase_(message) {
  const piece = message.getAttachments().filter(function (p) {
    return p.getName().indexOf('conseil-publication.json') === 0;
  })[0];
  if (!piece) throw new Error('Brouillon sans fichier de base : supprimez-le puis republiez.');
  let blob = piece.copyBlob();
  if (/\.gz$/.test(piece.getName())) blob = Utilities.ungzip(blob.setContentType('application/x-gzip'));
  const base = JSON.parse(blob.getDataAsString('UTF-8'));
  const valide = base && base.format === 1 && typeof base.cree === 'string'
    && Array.isArray(base.produits) && base.produits.length > 0
    && base.produits.every(function (p) {
      return p && typeof p.ean === 'string' && typeof p.nom === 'string' && p.ean.indexOf('34009') !== 0;
    })
    && !(base.reglages && base.reglages.pinHash);
  if (!valide) throw new Error('Fichier de base non reconnu : rien n’a été mis en ligne.');
  return base;
}

function ecrire_(chemin, valeur) {
  const reponse = UrlFetchApp.fetch(BASE_FIREBASE + '/' + chemin + '.json', {
    method: 'put',
    contentType: 'application/json',
    payload: JSON.stringify(valeur),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  if (reponse.getResponseCode() !== 200) {
    throw new Error('Firebase a refusé (' + reponse.getResponseCode() + ') : vérifiez que ce compte Google a accès au projet Firebase de la TV.');
  }
}

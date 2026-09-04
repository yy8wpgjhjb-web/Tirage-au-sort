# Tirage au sort — installation sur iPad / iPhone

Application 100% autonome (React inclus, rien n'est chargé depuis un site
externe) : une fois déposée en ligne et installée, elle fonctionne sans
connexion internet, et tes données restent uniquement sur l'appareil.

## Étape 1 — Mettre le dossier en ligne (depuis ton Mac), via GitHub Pages

1. Va sur github.com → connecte-toi (ou crée un compte gratuit).
2. Clique sur le **+** en haut à droite → **New repository**.
3. Nom du dépôt, par ex. `tirage` → reste en **Public** → ne coche rien
   d'autre → **Create repository**.

   *Si tu avais déjà créé ce dépôt lors d'une précédente version : pas besoin
   d'en recréer un, passe directement à l'étape 4 et remplace les fichiers.*

4. Sur la page du dépôt, clique **« uploading an existing file »** (ou,
   si le dépôt existe déjà, **Add file → Upload files**).
5. Glisse-dépose **tout le contenu** de ce dossier (`index.html`,
   `app.compiled.js`, `manifest.json`, `service-worker.js`, le dossier
   `vendor`, le dossier `icons`) — pas le dossier lui-même, son contenu.
   S'il te demande de remplacer des fichiers existants, accepte.
6. **Commit changes**.
7. Si c'est la première fois : va dans **Settings** → **Pages** (menu de
   gauche) → Source : **Deploy from a branch** → Branch : **main** →
   dossier **/ (root)** → **Save**. Si Pages était déjà activé, rien à
   refaire ici.
8. Attends 1-2 minutes : la même adresse qu'avant (ou une nouvelle,
   `https://ton-pseudo.github.io/tirage/`) sert désormais la version mise
   à jour.

## Étape 2 — Installer (ou mettre à jour) sur l'iPad / iPhone

**Première installation :**
1. Ouvre l'adresse **dans Safari** (uniquement Safari, pas Chrome).
2. Bouton **Partager** → **Sur l'écran d'accueil** → **Ajouter**.

**Si l'app est déjà installée et que tu déposes une mise à jour :**
- Ouvre simplement l'app une fois **avec une connexion internet active** :
  elle récupère automatiquement la nouvelle version en arrière-plan. Pas
  besoin de la supprimer ni de la réinstaller — et tes données existantes
  sont conservées.

## En cas de souci

Si ça reste bloqué sur « Chargement… », vérifie que tous les
fichiers (y compris les dossiers `vendor` et `icons` avec leur contenu) ont
bien été déposés ensemble, à la racine du dépôt. Au bout de 4 secondes, un
message d'erreur explicite s'affiche si quelque chose manque.

⚠️ Ne supprime jamais les données du site dans Safari (Réglages → Safari →
Effacer historique et données de site web) : ça effacerait aussi les
données de l'app. Pense à exporter une sauvegarde de temps en temps depuis
Réglages → Sauvegarde des données (section "Sauvegarde des données").

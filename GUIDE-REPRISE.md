# Guide de reprise — Afhub (site principal, projet-001)

Ce guide permet à un nouvel agent Manus (ou à un nouveau compte Manus) de reprendre ce projet depuis GitHub, sans dépendre de l'ancien agent ni de son compte. Le code, les modifications et l'architecture sont conservés dans ce dépôt. Seuls les secrets sont à reconfigurer, une seule fois, dans le nouvel environnement.

**Règle absolue : aucune valeur de secret ne doit jamais être écrite dans ce dépôt, dans un commit, ni dans un message ordinaire. Les secrets se saisissent uniquement dans le formulaire sécurisé de l'environnement Manus.**

## 1. Les deux projets et leur lien

Il existe deux applications distinctes, dans deux dépôts GitHub séparés :

| Projet | Dépôt GitHub | Rôle |
|---|---|---|
| **Afhub** (ce projet) | `johandesire14-hash/projet-001` | Site principal public : boutique, offres, communautés, profils clients, messagerie privée, paiements |
| **Mansa Hub — Modération** | `johandesire14-hash/mansamoder1` | Interface interne de modération réservée au personnel Mansa |

Les deux applications partagent **exactement la même base de données Supabase** (projet Supabase `frbxlfqaovyrflqzpqsg`, URL `https://frbxlfqaovyrflqzpqsg.supabase.co`). C'est ce dépôt-ci (Afhub) qui est la source de vérité pour les données clients. L'application de modération lit ces données en lecture seule, depuis son serveur, avec la clé publique Supabase.

Les comptes sont strictement séparés :

- **Clients Afhub** : comptes publics du site principal, gérés par Supabase Auth et la table `profiles`.
- **Personnel Mansa** : registre séparé (table `user_roles` côté Supabase, rôles `admin`, `moderator`, `user`). Un membre du personnel n'est jamais créé comme client, et un client n'obtient jamais de rôle personnel par son inscription publique.

## 2. Étapes pour importer et relancer le projet

1. **Connecter GitHub** dans le nouvel environnement Manus (compte GitHub du propriétaire, avec accès en lecture/écriture aux deux dépôts).
2. **Importer le dépôt** `projet-001` dans une nouvelle tâche Manus (« Importer ce dépôt GitHub »). L'import doit conserver la structure existante : TanStack Start + React + Vite, dossier `src/`, migrations `supabase/migrations/`, `Dockerfile`, `firebase.json`, `firestore.rules`, `storage.rules`.
3. **Installer les dépendances** : `pnpm install` (le projet utilise pnpm, `pnpm-lock.yaml` est à la racine).
4. **Configurer les secrets** (section 3) dans l'environnement Manus, via le formulaire sécurisé. Ne jamais les écrire dans un fichier du dépôt.
5. **Vérifier la compilation** : `pnpm run build` puis lancer le serveur de développement (`pnpm run dev`). Le port de développement historique est 8080.
6. **Contrôler les routes** : le manifeste `public/manus-routes.json` recense les routes applicatives (accueil, connexion, inscription/onboarding, profil, page d'affiliation, CGU, confidentialité, mentions légales, documentation, aperçu affiliés).
7. **Faire les tests** : `pnpm test` (Vitest). Ne pas modifier les tests existants sans raison.
8. **Vérifier la connexion Supabase** en lecture seule (section 4) avant tout test d'écriture.

## 3. Secrets et variables à reconfigurer

Toutes les valeurs sont à ressaisir dans le nouvel environnement. Elles ne sont ni dans GitHub, ni transférées automatiquement d'un compte Manus à l'autre. La colonne « Où la trouver » indique où le propriétaire récupère chaque valeur.

### Côté navigateur (préfixe `VITE_`)

| Variable | Utilité | Où la trouver |
|---|---|---|
| `VITE_SUPABASE_URL` | URL du projet Supabase partagé | Supabase → Settings → API |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Clé publique (publishable) Supabase utilisée par le site | Supabase → Settings → API |
| `VITE_FIREBASE_API_KEY` | Clé API Firebase du projet | Firebase → Paramètres du projet → Vos applications (Web) |
| `VITE_FIREBASE_AUTH_DOMAIN` | Domaine d'authentification Firebase | Idem |
| `VITE_FIREBASE_PROJECT_ID` | Identifiant du projet Firebase | Idem |
| `VITE_FIREBASE_STORAGE_BUCKET` | Bucket de stockage Firebase | Idem |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Expéditeur de messagerie Firebase | Idem |
| `VITE_FIREBASE_APP_ID` | Identifiant de l'application Web Firebase | Idem |
| `VITE_FIREBASE_MEASUREMENT_ID` | Mesure d'audience Firebase Analytics | Idem |
| `VITE_FIREBASE_DATABASE_ID` | Base Firestore utilisée | Idem |
| `VITE_SITE_URL` | URL publique du site Afhub | Décision du propriétaire |

### Côté serveur (jamais exposées au navigateur)

| Variable | Utilité | Où la trouver |
|---|---|---|
| `SUPABASE_URL` | Même URL Supabase, lue côté serveur | Supabase → Settings → API |
| `SUPABASE_PUBLISHABLE_KEY` | Même clé publique, lectures serveur autorisées | Supabase → Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Clé secrète administrateur Supabase. Contourne les règles d'accès : réservée aux opérations internes légitimes (gestion du personnel, modération validée). Ne jamais l'exposer au navigateur, ne jamais la committer | Supabase → Settings → API → `service_role` |
| `MANSA_STAFF_REGISTRY` | Registre du personnel Mansa (séparation stricte personnel / clients) | Configuration interne du projet |
| `MANSA_SECRET_KEY` | Clé de signature interne Mansa | Configuration interne du projet |
| `MANSA_LIVE_API_KEY` | Clé d'API « live » Mansa | Configuration interne du projet |
| `MANSA_APPS` | Liste des applications Mansa autorisées | Configuration interne du projet |
| `AFHUB_INTERNAL_PUBLIC_KEYS` | Clés publiques des applications internes autorisées, indexées par identifiant de clé. Pour la rubrique Utilisateurs de Mansa : `{"mansa-moderation": "<clé publique PEM du serveur Mansa>"}`. La clé publique peut être enregistrée dans la configuration, mais la clé privée correspondante reste uniquement côté serveur Mansa et ne doit jamais figurer ici ni dans GitHub | Générée côté Mansa ; configuration interne du projet Afhub |
| `KPAY_WEBHOOK_SECRET` | Secret de signature des webhooks de paiement KPay | Tableau de bord KPay |
| `DISCORD_BOT_TOKEN` | Jeton du bot Discord Afhub | Portail développeur Discord |
| `DISCORD_GUILD_ID` | Identifiant du serveur Discord | Portail développeur Discord |
| `DISCORD_BOT_INVITE_URL` | Lien d'invitation du bot Discord | Portail développeur Discord |
| `TELEGRAM_BOT_TOKEN` | Jeton du bot Telegram | BotFather (Telegram) |
| `TELEGRAM_CHAT_ID` | Identifiant du salon Telegram destinataire | Telegram |
| `TELEGRAM_CHANNELS` | Canaux Telegram autorisés | Telegram |
| `TELEGRAM_BOT_USERNAME` | Nom d'utilisateur du bot Telegram | BotFather (Telegram) |

Variables fournies automatiquement par l'environnement Manus : `PORT`, `NODE_ENV`, identifiants de session Manus. Ne pas les inventer.

## 4. Reconnecter Supabase et Firebase

### Supabase (base partagée avec Mansa)

1. Dans Supabase → Settings → API, relever l'URL du projet et la clé publique (publishable). Ce sont les mêmes valeurs que celles utilisées par l'application de modération `mansamoder1`.
2. Saisir ces valeurs dans le nouvel environnement Manus (formulaire sécurisé), pour les variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`.
3. Saisir `SUPABASE_SERVICE_ROLE_KEY` uniquement si une opération interne légitime l'exige. Elle reste côté serveur.
4. Vérifier, **en lecture seule**, que les tables suivantes répondent : `offers`, `communities`, `profiles`, `payments`, `private_messages`. Au dernier contrôle : 6 offres et 2 communautés visibles avec la clé publique. Zéro ligne visible sur les autres tables ne prouve pas qu'elles sont vides : les règles d'accès (RLS) peuvent masquer leur contenu à la clé publique.
5. **Table des rôles `user_roles`** : le script `CREER-LISTE-ROLES.sql` à la racine de ce dépôt crée le type `app_role` (`admin`, `moderator`, `user`), la table `user_roles`, ses règles d'accès et la fonction `has_role`. Il a déjà été appliqué dans Supabase SQL Editor (la table existe, vide au départ). Ne le relancer que si la table a disparu. L'inscription d'un administrateur se fait en ajoutant une ligne dans `user_roles` pour l'utilisateur concerné — jamais en créant un compte client.

### Firebase

1. Dans Firebase → Paramètres du projet → Vos applications (Web), relever la configuration de l'application Web existante.
2. Saisir les valeurs dans les variables `VITE_FIREBASE_*` du nouvel environnement.
3. Les règles `firestore.rules` et `storage.rules` sont versionnées dans ce dépôt : les redéployer telles quelles si l'environnement Firebase est recréé.

## 5. Architecture et connexion avec Mansa

- **Afhub (ce projet)** : React + TanStack Start + Vite, rendu côté serveur conservé à l'import. Routes dans `src/routes/` (accueil, login, onboarding, profil public, affiliation, pages légales, documentation, aperçu affiliés). Adaptateurs Supabase dans `src/integrations/supabase/`, Firebase/Firestore conservés tels qu'importés. Migrations Supabase versionnées dans `supabase/migrations/` (messagerie privée, abonnements prépayés SASPay). Schéma Drizzle présent dans `drizzle/` pour l'historique de modélisation.
- **Mansa Hub — Modération (`mansamoder1`)** : application interne séparée (React/Vite/Tailwind, serveur Express/tRPC, sa propre base MySQL pour les comptes opérateurs). Elle lit Afhub **en lecture seule**, uniquement côté serveur, avec la clé publique Supabase, sur une liste fixe de tables autorisées (`offers`, `communities`, `profiles`, `payments`, `private_messages`). Aucune écriture Afhub depuis la modération à ce stade.
- **Canal interne Utilisateurs (lecture seule)** : le serveur Mansa appelle `GET /api/internal/v1/users` sur Afhub avec une signature Ed25519, un horodatage et un nonce anti-rejeu. Afhub vérifie la clé publique enregistrée dans `AFHUB_INTERNAL_PUBLIC_KEYS`, puis exige un opérateur actif dans `MANSA_STAFF_REGISTRY` avec uniquement la permission `users.read` pour cette étape. La réponse contient les vrais profils clients avec recherche et pagination côté serveur. Le navigateur Mansa n'appelle jamais Afhub directement et n'a aucun accès aux bases Afhub. Les routes de suspension/réactivation existent côté Afhub sous la permission séparée `users.manage`, mais Mansa ne les expose pas et ne doit pas les appeler pendant cette étape.
- **Séparation des comptes** : les clients Afhub vivent dans Supabase Auth + `profiles`. Le personnel Mansa vit dans `user_roles` et dans la base propre de l'application de modération. Les deux mondes ne se mélangent jamais : pas de création de client pour un opérateur, pas de rôle personnel pour un client.

## 6. Ce qui fonctionne actuellement

- Site principal Afhub complet et fonctionnel : boutique/offres, communautés, profils, messagerie privée, paiements, pages d'affiliation, onboarding, pages légales.
- Même base Supabase partagée avec la modération, vérifiée en lecture seule des deux côtés.
- Séparation stricte personnel Mansa / clients Afhub en place (registre du personnel séparé).
- Table `user_roles` créée dans Supabase (script versionné : `CREER-LISTE-ROLES.sql`).
- Fusion GitHub réalisée : les adaptations faites dans Manus sont poussées dans ce dépôt (dernier commit de fusion `87ee30e`). Aucune clé réelle n'est commitée.
- Tests Vitest présents (`pnpm test`), compilation Vite fonctionnelle.
- API interne `GET /api/internal/v1/users` présente et testée (`src/server/internalUsersApi.ts`, `src/server/internalUsersApi.test.ts`) : signature Ed25519, anti-rejeu, refus sans permission `users.manage` pour les écritures, lecture seule avec `users.read`. Côté Mansa, la rubrique Utilisateurs est branchée sur cette API en lecture seule (recherche serveur, pagination, détail), sans bouton d'écriture.
- **Canal interne configuré et validé en réel (2026-12-25)** : `AFHUB_INTERNAL_PUBLIC_KEYS` (clé publique Mansa) et `MANSA_STAFF_REGISTRY` (opérateur `mansa-moderation-admin`, rôle `agent`, actif, `users.read` uniquement) sont enregistrés côté Afhub via le formulaire sécurisé. Le test signé réel depuis Mansa a lu 6 vrais profils clients avec pagination et recherche ; refus vérifiés : `401` sans signature, `403` opérateur inconnu, `409` rejeu de nonce. Aucun compte client n'a été modifié, suspendu ni supprimé.

## 7. Ce qui reste à terminer

- Inscrire le compte du propriétaire comme administrateur dans `user_roles` (une ligne à ajouter, sur décision du propriétaire).
- Test complet de bout en bout : créer une fausse offre de test → la traiter via la modération → vérifier sa disparition sur le site principal. Ce pas encore fait.
- Branchement des écrans de modération aux vraies données Afhub : fait côté lecture seule dans `mansamoder1` (voir son guide). Les actions d'écriture de modération (supprimer un contenu, bannir un utilisateur) ne sont **pas** encore branchées et exigeront une décision explicite du propriétaire, avec la clé `service_role` côté serveur uniquement.
- **Reconfiguration du canal interne lors d'une reprise** : ressaisir dans les nouveaux environnements les quatre secrets `AFHUB_INTERNAL_*` côté Mansa, la clé publique dans `AFHUB_INTERNAL_PUBLIC_KEYS` et l'opérateur actif `users.read` uniquement dans `MANSA_STAFF_REGISTRY` côté Afhub. Sans cette configuration, l'API Afhub répond `401` et Mansa affiche « canal non configuré », sans aucune donnée fictive.
- Vérification des pages connectées avec un compte réel (aucune session réelle disponible dans l'environnement de développement).
- Pages « Affiliés » (tableaux de bord entreprise et personnel) : voir `TODO.md` et `TASK_BILANS.md` du dépôt pour le détail des tâches restantes.

## 8. Règles à respecter pour toute reprise

1. Ne jamais écrire une valeur de secret dans le dépôt, un commit, un fichier `.env` versionné ou un message ordinaire.
2. Ne jamais modifier de donnée réelle pendant un test de branchement : lecture seule d'abord, fausses données de test ensuite, avec vérification.
3. Conserver la séparation clients Afhub / personnel Mansa.
4. Ne pas créer la table `user_roles` autrement que par le script versionné, et ne pas inscrire de rôle sans décision du propriétaire.
5. Pousser chaque modification terminée sur GitHub (`main`), pour que le travail survive à tout changement d'agent ou de compte Manus.

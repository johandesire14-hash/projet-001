# Architecture du projet importé

## Architecture technique

Application web React + TanStack Start, servie en développement par Vite sur le port 3000. Le rendu SSR et le routage TanStack sont conservés tels qu’importés. Les dépendances et scripts existants sont conservés ; aucune réécriture de la structure applicative n’est introduite pour l’import.

## Données et intégrations

Le projet conserve ses adaptateurs existants pour Supabase, Firebase/Firestore et les services applicatifs. Les secrets ne sont pas copiés depuis le dépôt source. Les appels côté navigateur restent derrière les clients déjà présents dans l’application.

L’espace Cours & Formations distingue la sélection de produits du prochain cours du périmètre de chargement de la liste. La page de liaison est ainsi réouverte à chaque nouvel ajout sans filtrer les cours existants sur la dernière sélection.

## Design existant

Le design importé est la source de vérité : fond sombre, vert d’action centralisé `#00C805`, typographie lisible, contrôles tactiles et règles de navigation déjà définies dans `AGENTS.md` et les styles Mansa. Les composants et tokens existants sont réutilisés sans nouvelle direction visuelle.

## Aperçu

Le serveur de développement est déclaré dans la configuration Webdev avec la commande `pnpm run dev --host 0.0.0.0 --port 3000` et le manifeste `public/manus-routes.json` recense les routes applicatives existantes.

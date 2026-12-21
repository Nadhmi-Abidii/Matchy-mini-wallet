# Matchy+ Mini Wallet

Portefeuille en millimes et en points réalisé pour le test technique **PFE-TECH-07** de Matchy+. Une seule page permet de recharger le portefeuille, de convertir des millimes et d’acheter des actions. Chaque achat conserve un reçu pour qu’une requête répétée ne débite le solde qu’une fois.

## Démarrage rapide

Avec **Docker et Docker Compose v2**, exécuter à la racine du projet, sur une machine où les ports 3000, 4000 et 27018 sont libres.

```sh
docker compose up --build
```

Ouvrir [le tableau de bord](http://localhost:3000). L’[API](http://localhost:4000/wallet) écoute sur `http://localhost:4000`. [`/health`](http://localhost:4000/health) vérifie que le serveur répond, [`/ready`](http://localhost:4000/ready) que MongoDB accepte les écritures. Compose initialise automatiquement le Replica Set puis l’API crée le portefeuille s’il est absent. Aucun fichier `.env` à préparer pour ce lancement.

Pour arrêter les services depuis un autre terminal à la racine, utiliser `docker compose down`. Les données restent dans le volume nommé `mongo-data`.

## Aperçu et parcours

![Soldes, recharge, conversion et achats sur le tableau de bord Matchy+](docs/screenshots/dashboard-desktop.png)

[Version mobile](docs/screenshots/dashboard-mobile.png) · [Confirmation de BOOST](docs/screenshots/purchase-confirmation.png) · [Historique des six mouvements](docs/screenshots/transaction-history.png)

Pour reproduire les captures avec un portefeuille vide, recharger **10 000** millimes, en convertir **4 000**, puis acheter **BOOST** en millimes. Passer aux points et acheter **UNLOCK**, puis **SUPER_CONNECT** pour `user-123`. Il reste **4 000 millimes et 0 point**. Les cinq opérations produisent six mouvements car la conversion enregistre un débit et un crédit.

L’interface s’adapte au mobile. Elle affiche les soldes, propose un filtre par type de mouvement et indique les erreurs de saisie, les refus de paiement et les interruptions réseau.

## Règles métier

Le paiement est simulé. L’application gère un seul utilisateur fixe (`user-001`), sans authentification. Les montants sont des entiers positifs. Seule la conversion impose un multiple de 1 000, au taux de **1 000 millimes pour 10 points**. Le serveur fixe les tarifs et refuse tout débit qui rendrait un solde négatif.

| Action | Millimes (`cash`) | Points (`points`) | Condition |
| --- | ---: | ---: | --- |
| `BOOST` | 2 000 | 20 | — |
| `UNLOCK` | 3 000 | 30 | — |
| `SUPER_CONNECT` | 1 000 | 10 | `targetId` non vide |

## Technologies et choix techniques

| Partie | Choix et rôle |
| --- | --- |
| Interface | Next.js, React et Tailwind CSS pour les formulaires, la mise à jour des soldes et la mise en page adaptative. |
| API | Node.js et Express pour les cinq routes. TypeScript structure les données côté client et serveur. Zod valide le JSON reçu à l’exécution. |
| Données | MongoDB et Mongoose pour les modèles, les index uniques et les débits conditionnels. Le Replica Set `rs0` à un membre permet les transactions en local. |
| Tests | Le lanceur natif de Node.js et Supertest exercent l’API Express avec une vraie base MongoDB de test. |
| Exécution | Docker construit les deux applications. Docker Compose orchestre les trois services et attend leur disponibilité. |

## Architecture

```mermaid
flowchart LR
    F["Next.js"] -->|Page et scripts| N["Navigateur"]
    N -->|Requêtes HTTP| B["API Express"]
    B -->|Mongoose| M["MongoDB rs0"]
    M -->|Données| V["Volume Docker"]
```

Dans [le frontend](frontend/), `app/` compose la page, `components/` affiche les formulaires et `hooks/useWallet.ts` coordonne les appels à `services/walletApi.ts`. Le navigateur contacte directement le port public de l’API.

Dans [le backend](backend/src/), `routes/` associe chaque URL à un contrôleur. Les contrôleurs valident les entrées avec `validations/` et appellent les services métier. Les services regroupent les écritures des modèles `Wallet`, `Ledger` et `IdempotencyKey` dans une transaction. Les erreurs sont traduites en réponses HTTP par un middleware commun.

## API

Envoyer les corps en `application/json`. Les cinq routes renvoient HTTP 200 en cas de succès.

| Méthode | Chemin | Rôle | Paramètres |
| --- | --- | --- | --- |
| GET | `/wallet` | Lire les deux soldes | Aucun |
| POST | `/wallet/recharge` | Simuler un crédit | `amountMillimes` |
| POST | `/wallet/convert` | Convertir en points | `amountMillimes` |
| POST | `/actions/purchase` | Acheter une action | En-tête `Idempotency-Key`, corps avec `actionCode`, `payWith` et éventuellement `targetId` |
| GET | `/wallet/ledger` | Lire tous les mouvements du plus récent au plus ancien | Aucun |

### Exemples du parcours

**GET `/wallet`** après les achats

```json
{"balanceMillimes":4000,"balancePoints":0}
```

**POST `/wallet/recharge`** depuis zéro, puis **POST `/wallet/convert`**. Les deux corps sont présentés dans cet ordre.

```json
{"amountMillimes":10000}
```

```json
{"amountMillimes":4000}
```

Les deux routes répondent avec les mêmes champs que `GET /wallet`. Les soldes passent de 10 000 millimes et 0 point à 6 000 millimes et 40 points.

**POST `/actions/purchase`** pour le dernier achat, avec une nouvelle clé

```json
{"actionCode":"SUPER_CONNECT","payWith":"points","targetId":"user-123"}
```

Le tableau renvoyé par **GET `/wallet/ledger`** commence par ce mouvement.

```json
[
  {
    "id": "6b28fc126766e6a159621e9a",
    "type": "PURCHASE",
    "amount": -10,
    "currency": "points",
    "balanceAfter": 0,
    "actionCode": "SUPER_CONNECT",
    "targetId": "user-123",
    "createdAt": "2026-12-21T10:14:42.763Z"
  }
]
```

Les montants du journal sont signés. `balanceAfter` indique le solde dans la monnaie du mouvement. Les erreurs métier contiennent un `code` et un `message`.

| HTTP | Principaux codes |
| --- | --- |
| 400 | `invalid_amount`, `invalid_conversion_amount`, `idempotency_key_required`, `invalid_action_code`, `invalid_payment_method`, `target_id_required` |
| 404 | `wallet_not_found` |
| 409 | `insufficient_funds`, `insufficient_points`, `idempotency_key_conflict`, `balance_limit_exceeded` |

## Idempotence et transactions

Si la connexion est coupée après un débit, le navigateur peut ignorer si l’achat a réussi. À la confirmation, il génère une clé et conserve la demande dans l’onglet, avec `sessionStorage` si disponible. **Réessayer le même achat** réutilise cette clé. Pour une recharge ou une conversion incertaine, consulter l’historique avant de recommencer.

Dans [le service d’achat](backend/src/services/action.service.ts), une clé connue avec les mêmes paramètres renvoie le statut et le JSON d’origine, y compris pour un refus de solde. Changer l’action, la monnaie ou la cible avec cette clé déclenche un conflit HTTP 409. Le solde courant reste consultable par `GET /wallet`.

Pour une nouvelle clé, MongoDB vérifie le solde (`$gte`) et le débite (`$inc`) en une opération atomique. La transaction valide ensemble le débit, le mouvement et le reçu. Si l’écriture échoue, elle annule l’ensemble. En cas de requêtes simultanées, le pilote peut reprendre la transaction après un conflit. L’index unique sur `key` empêche deux reçus pour la même clé. En cas de doublon sur cet index, l’API relit le reçu validé.

### Reproduire un double envoi

Exécuter ce bloc PowerShell sur une instance de démonstration **vierge**, avant le parcours illustré. Utiliser une clé neuve pour chaque nouvel achat et garder cette clé pour ses répétitions.

```powershell
$api = "http://localhost:4000"
$initial = Invoke-RestMethod "$api/wallet"
if ($initial.balanceMillimes -ne 0 -or $initial.balancePoints -ne 0 -or (Invoke-RestMethod "$api/wallet/ledger").Count -ne 0) {
    throw "Utiliser un portefeuille de démonstration vierge."
}
Invoke-RestMethod "$api/wallet/recharge" -Method Post -ContentType "application/json" -Body '{"amountMillimes":5000}'
$achat = @{
    Uri = "$api/actions/purchase"
    Method = "Post"
    Headers = @{ "Idempotency-Key" = "KEY-001" }
    ContentType = "application/json"
    Body = '{"actionCode":"BOOST","payWith":"cash"}'
}
Invoke-RestMethod @achat
Invoke-RestMethod @achat
Invoke-RestMethod "$api/wallet"
Invoke-RestMethod "$api/wallet/ledger"
```

Après la recharge de 5 000 millimes, les deux appels BOOST renvoient le même reçu avec **3 000 millimes**. Le journal contient une recharge et un seul achat.

## Tests automatisés

Sur une copie neuve, utiliser Node.js 22 avec npm et Docker Compose. Les commandes PowerShell suivantes partent de la racine et installent les outils de test sur l’hôte. Si `backend/.env` existe déjà, conserver ses valeurs et contrôler l’URI de test avant de lancer la suite.

```powershell
docker compose up -d --wait mongodb
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
npm.cmd --prefix backend ci
npm.cmd --prefix backend test
```

La suite utilise `MONGODB_TEST_URI` de [backend/.env.example](backend/.env.example), sur `127.0.0.1:27018`. Réserver `matchy_wallet_test` aux tests. Ils créent et nettoient leurs propres documents. Le serveur habituel utilise `matchy_wallet_dev`. Les images de production excluent les outils de test.

| Vérification exécutée | Résultat |
| --- | --- |
| API et MongoDB | 85 tests réussis, dont rejeu, concurrence, annulation après erreur, solde insuffisant, conversion invalide et cohérence du journal |
| Compilation TypeScript et Next.js | Réussie pour les deux applications |
| ESLint du frontend | Réussi |

Le [test d’interface](tests/regression_dashboard.py) utilise séparément Python, Playwright et Google Chrome. Avec le frontend actif sur 3000 et son URL d’API par défaut, exécuter `python tests/regression_dashboard.py` dans un environnement Python équipé de Playwright (version testée 1.65.2). L’API est simulée dans le navigateur pour vérifier les réponses tardives, le retour du focus et la confirmation sur mobile.

## Développement local

Pour exécuter les serveurs Node sur l’hôte, libérer les ports 3000 et 4000 si la pile complète tourne. Suivre la préparation des tests ci-dessus pour MongoDB, le fichier backend et les dépendances, puis exécuter à la racine

```powershell
if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
npm.cmd --prefix frontend ci
npm.cmd --prefix backend run build
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend run lint
```

Dans deux terminaux à la racine, lancer respectivement `npm.cmd --prefix backend run dev` et `npm.cmd --prefix frontend run dev`.

- Côté Express, `PORT` vaut 4000 et `FRONTEND_URL` autorise `http://localhost:3000`. `MONGODB_URI` vise le port 27018 avec `directConnection=true` depuis l’hôte.
- Côté Next.js, [`NEXT_PUBLIC_API_URL`](frontend/.env.example) désigne `http://localhost:4000`, accessible depuis le navigateur.
- Avec Compose, [`.env.example`](.env.example) décrit les surcharges facultatives `FRONTEND_PORT`, `BACKEND_PORT`, `MONGO_HOST_PORT` et `MONGO_DB_NAME`. Express joint `mongodb:27017` en interne. Après un changement de port public, relancer `docker compose up --build` pour intégrer l’adresse au JavaScript du navigateur.

## Avec plus de temps

Je commencerais par étendre l’idempotence aux recharges et aux conversions, puis par automatiser davantage de parcours de bout en bout en intégration continue. Pour un usage multi-utilisateur, j’ajouterais l’authentification, l’isolation des portefeuilles et la pagination de l’historique. Une mise en service demanderait aussi un prestataire de paiement réel, une chaîne de déploiement continu, des journaux structurés et une supervision des erreurs.

## Utilisation de l’intelligence artificielle

J’ai utilisé ChatGPT et Codex tout au long du projet pour analyser le sujet, concevoir l’architecture, générer une part importante du code et en expliquer le fonctionnement. Leur assistance a aussi porté sur la création des tests, la recherche et la correction d’erreurs, la configuration Docker et la rédaction de la documentation. Codex a exécuté les vérifications locales, dont les tests automatisés et les parcours dans le navigateur.

## Auteur

Nadhmi Abidi · Test technique PFE-TECH-07 de Matchy+.

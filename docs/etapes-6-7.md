# Étapes 6 et 7 · Vérifier le backend Matchy+

## 6 · Comprendre une réponse de l’API

**Objectif** — Montrer qu’un achat ne peut pas être débité deux fois et que le solde reste explicable à partir du journal.

1. Express lit le JSON. La route `POST /actions/purchase` appelle le contrôleur. Zod vérifie la clé et les champs. Le serveur fixe le prix de BOOST à 2 000 millimes ou 20 points.
2. `purchaseAction` cherche la clé dans la transaction. Si elle existe, `replayPurchase` compare l’action, la monnaie et la cible normalisées. Il rend le statut et le JSON d’origine, ou un conflit 409 si les paramètres ont changé.
3. Pour une nouvelle clé, `debitAndRecord` vérifie le solde avec `$gte` et le réduit avec `$inc` dans la même mise à jour. Le mouvement et le reçu sont écrits avec la même session MongoDB.
4. Si le solde manque, seul le refus 409 est enregistré. Si une écriture échoue, MongoDB annule la transaction. La clé reste utilisable après cette annulation.
5. Si deux insertions se disputent la même clé, MongoDB peut signaler `E11000`. Seul le doublon de l’index exact `{ key: 1 }` pour la valeur attendue autorise une relecture du reçu après annulation.

**بالتونسي** كان الشبكة قصّت بعد الشراء، نعاودو بنفس المفتاح. ناخذو نفس الإجابة وما يتقصّش الثمن مرّتين. كان الرصيد ناقص وتسجّل الرفض، حتّى بعد ما نشحنو، يلزم مفتاح جديد لشراء جديد. كان صارت عَطلة وسط الكتابة، المعاملة تتلغى كاملة.

**Limite pour Next.js** — Seul l’achat exige `Idempotency-Key`. Une recharge ou une conversion répétée peut être exécutée deux fois. Après un achat rejoué, relire `GET /wallet` et `GET /wallet/ledger` pour afficher l’état actuel. Le reçu décrit l’état au moment de l’achat.

### Lire les erreurs

Une **erreur métier** signifie qu’une règle interdit l’opération. Une **erreur technique** signifie qu’une panne empêche de la terminer. Dans `app.ts`, les routes passent avant la réponse 404. Le middleware `errorHandler` choisit un code connu, puis `errorResult` fournit le statut et un message public. Aucune trace interne ne part vers le navigateur.

| HTTP | Exemple |
| --- | --- |
| 200 | Requête réussie ou reçu de succès rejoué |
| 400 | Montant invalide, JSON mal formé ou clé manquante |
| 404 | Portefeuille absent ou route inconnue |
| 409 | Solde insuffisant, plafond atteint ou clé réutilisée pour un autre achat |
| 413 / 415 | Corps trop volumineux ou encodage non pris en charge |
| 500 | Panne imprévue, message générique |
| 503 | `/ready` répond `{"status":"unavailable"}` quand MongoDB est indisponible |

Exemple de refus 409 reçu par Next.js

```json
{"code":"insufficient_funds","message":"Solde insuffisant en millimes."}
```

**بالتونسي** كي الرصيد ما يكفيش، السيرفر يفسّر علاش رفض الطلب. كي تصير مشكلة تقنية، نرجّعو مساج عام. الـ middleware يلمّ الأخطاء في بلاصة وحدة ويخلّي تفاصيل العطب داخل السيرفر.

### Concurrence et preuve par le ledger

Avec 3 000 millimes, BOOST et une conversion de 2 000 arrivent ensemble. Les deux opérations visent le même solde. Une seule passe. Il reste 1 000 millimes et 0 ou 20 points selon le gagnant. `Promise.all` lance les requêtes ensemble. Dans chaque transaction, les écritures restent séquentielles.

Le test de rapprochement part de zéro et relit le journal du plus ancien mouvement au plus récent. On additionne séparément les montants signés et on contrôle chaque `balanceAfter`.

| Opération | Millimes | Points | Lignes ajoutées |
| --- | ---: | ---: | ---: |
| Recharge | +10 000 | 0 | 1 |
| Conversion | −4 000 | +40 | 2 |
| BOOST en millimes | −2 000 | 0 | 1 |
| UNLOCK en points | 0 | −30 | 1 |
| BOOST rejoué et UNLOCK refusé puis rejoué | 0 | 0 | 0 |
| **Total comparé à GET /wallet** | **4 000** | **10** | **5** |

**بالتونسي** زوز طلبات ينجموا يوصلوا في نفس الوقت. نتثبّتوا من النتيجة مهما شكون سبق. نجمعوا الملّيمات وحدهم والنقاط وحدهم، واللي خرج نحسبوه بالسالب. المجموع يلزمو يطابق الرصيد.

## 7 · Refaire les contrôles

Un **test unitaire** isole une fonction, par exemple vérifier `parseAmount` sans serveur ni base. Les suites wallet et achat sont des **tests d’intégration**. Supertest envoie des requêtes à Express sans lancer `npm start`. Les tests relisent les données dans MongoDB. Le fichier `http.test.ts` vérifie aussi les erreurs avant tout accès à la base.

`node:test` exécute les cas et leurs préparations, puis affiche les résultats. `tsx` charge le TypeScript. Les fichiers de tests passent un par un car ils partagent le même utilisateur. Seules les requêtes des scénarios concurrents partent ensemble. Les tests vérifient la cible avant écriture et ne retirent que leurs documents.

**بالتونسي** التست الوحداني يجرّب دالّة وحدها. تست التكامل يجرّب المسار من الطلب حتّى لقاعدة البيانات. باليد إنت تقارن النتيجة، أمّا في التست الآلي الكود يقارنها وحدو كل مرّة.

À la racine, `docker compose ps` doit afficher MongoDB en état `healthy`. Sous Windows, la cible d’écriture des tests est `127.0.0.1:27018/matchy_wallet_test`.

| Commande dans le dossier concerné | Rôle |
| --- | --- |
| `npm.cmd run dev` | Développer avec rechargement automatique |
| `npm.cmd run build` puis `npm.cmd start` | Compiler puis exécuter le résultat compilé |
| `npm.cmd test` ou `npm.cmd run check:all` dans backend | Lancer tous les fichiers de tests automatisés |
| `npm.cmd run check:wallet` ou `npm.cmd run check:purchase` | Isoler une suite métier |
| `npm.cmd run lint` dans frontend | Vérifier les règles ESLint |
| `npm.cmd audit` puis `npm.cmd audit --omit=dev` | Chercher les alertes connues dans toutes les dépendances, puis dans celles de production |

**بالتونسي** وقت نطوّروا نستعملوا `dev`. قبل التشغيل نحضّروا النسخة بـ `build` وبعد نشغّلوها بـ `start`. الـ `audit` يفتّش على مشاكل معروفة في المكتبات. صفر تنبيهات ما يضمنش اللي التطبيق آمن مية بالمية.

**Contrôle manuel en lecture seule** — Avec l’API de développement active, lancer `curl.exe -i http://localhost:4000/ready`, puis `curl.exe -i http://localhost:4000/route-inconnue`. Vérifier le statut 200 de disponibilité et le 404 JSON. Le script `check:db` de l’étape 3 reste un contrôle manuel de persistance avec redémarrage, séparé de `npm test`.

## Audit des étapes 6 et 7 · 20 décembre 2026

| Contrôle | Résultat vérifié |
| --- | --- |
| `GET /wallet` | Deux soldes entiers sûrs et non négatifs pour `user-001`. |
| `POST /wallet/recharge` | Crédit simulé et un mouvement. |
| `POST /wallet/convert` | 1 000 millimes donnent 10 points. Deux mouvements par conversion. |
| `POST /actions/purchase` | Prix côté serveur, cible obligatoire pour SUPER_CONNECT, un seul débit par clé et même réponse au rejeu. |
| `GET /wallet/ledger` | Les cinq mouvements du scénario depuis zéro donnent 4 000 millimes et 10 points. |
| Erreurs | 16 codes vérifiés. Route inconnue en JSON 404, corps trop volumineux en 413, encodage non pris en charge en 415. |
| Transactions | Les scénarios A à E passent. Les pannes simulées annulent les écritures. Le rejeu après `E11000` exige l’index exact et la bonne clé. |
| Tests | 85 réussites sur 85 avec Node.js et Supertest, dont 29 tests wallet, 54 achats et 2 HTTP. Les 77 cas initiaux sont conservés. |
| Compilation et production locale | TypeScript strict, build Next.js et ESLint réussis. Les deux `npm start` ont servi la page sur 3100 et l’API sur 4100. Les quatre GET demandés ont répondu 200. |
| Dépendances | Retrait de `jest`, `ts-jest` et `@types/jest`. Les 18 alertes modérées liées à `glob` et `minimatch` ont disparu. Les quatre audits npm indiquent zéro alerte. |
| Fichiers modifiés dans `backend/` | `package.json`, `package-lock.json`, `src/app.ts`, `src/middlewares/error.middleware.ts`, `src/services/action.service.ts`, `tests/wallet.test.ts`, `tests/purchase.test.ts`. |
| Fichiers créés | `backend/tests/http.test.ts` et cette fiche. |
| Suite du projet | Aucun blocage backend identifié. Le Dashboard, les parcours utilisateur dans le navigateur et le README restent à réaliser. |

## Dix questions d’entretien

1. **Pourquoi des millimes entiers ?** Pour calculer exactement dans la plage des entiers sûrs.
2. **Qui fixe le prix de BOOST ?** Le catalogue du serveur, même si le client envoie un prix.
3. **Pourquoi deux lignes pour une conversion ?** Pour suivre le débit en millimes et le crédit en points séparément.
4. **Pourquoi vérifier le solde pendant la mise à jour ?** Une autre requête peut déjà avoir dépensé l’argent.
5. **Que garantit la transaction ?** Un échec d’écriture annule aussi les écritures précédentes de cette transaction.
6. **Pourquoi un index unique sur la clé ?** Deux demandes simultanées peuvent toutes les deux lire une clé encore absente.
7. **Quand réutiliser la clé ?** Quand on réessaie le même achat après une réponse perdue.
8. **Pourquoi un 409 après une recharge ?** La même clé rejoue le refus initial. Une nouvelle intention exige une nouvelle clé.
9. **Pourquoi conserver Supertest et Node.js ?** Ils vérifient déjà les réponses HTTP et les effets en base avec un seul lanceur.
10. **Quelle différence entre les sondes ?** `/health` vérifie le serveur HTTP. `/ready` vérifie aussi que MongoDB dispose d’un PRIMARY.

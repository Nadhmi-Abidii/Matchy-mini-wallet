# Étape 4 · Consulter, recharger et convertir

À la fin de cette fiche, tu dois pouvoir suivre une requête depuis Postman jusqu’aux écritures MongoDB, puis expliquer pourquoi deux conversions ne peuvent pas dépenser les mêmes millimes.

## 1. Les quatre endpoints

Les URL partent de `http://localhost:4000`. Le portefeuille appartient toujours à `user-001`. Aucun identifiant utilisateur ni taux de conversion ne vient du client.

| Méthode et chemin | Données envoyées | Résultat en cas de succès |
|---|---|---|
| `GET /wallet` | Aucun corps | 200 et les deux soldes actuels |
| `POST /wallet/recharge` | `{"amountMillimes":250}` | 200 et les deux soldes après le crédit simulé |
| `POST /wallet/convert` | `{"amountMillimes":2000}` | 200 et les soldes après le débit de 2 000 millimes et le crédit de 20 points |
| `GET /wallet/ledger` | Aucun corps | 200 et une liste de mouvements, éventuellement `[]` |

**بالتونسي** بالـ GET نقراو الرصيد ولا تاريخ الحركات. بالـ POST نطلبو شحن المحفظة ولا تحويل الملّيمات لنقاط. الشحن تمثيلي، أما الرصيد والحركات يتسجّلو بالحق في MongoDB.

## 2. Quels fichiers ouvrir ?

Les chemins du tableau partent de `backend/`.

| Fichier | Rôle |
|---|---|
| `src/app.ts` | Configure le décodage JSON, rattache le routeur à /wallet et installe le traitement final des erreurs. |
| `src/routes/wallet.routes.ts` | Relie chaque couple méthode + chemin à un contrôleur. |
| `src/controllers/wallet.controller.ts` | Récupère les entrées, appelle le service et envoie le JSON. |
| `src/validations/wallet.validation.ts` | Vérifie la présence et la nature du montant avec Zod. |
| `src/services/wallet.service.ts` | Lit les soldes, applique le taux, exécute les transactions et prépare l’historique. |
| `src/middlewares/error.middleware.ts` | Associe un code métier à un statut et un message public en français. |
| `tests/wallet.test.ts` | Lance de vraies requêtes Supertest, puis relit les documents en base de test. |
| `package.json` | Ajoute la commande `check:wallet`, exécutée avec les dépendances déjà installées. |

Les fichiers de l’étape 3 restent utiles. `src/server.ts` appelle `connectDatabase()` puis `initializeWallet()` une seule fois au démarrage. Les schémas `src/models/wallet.model.ts` et `src/models/ledger.model.ts` définissent les contraintes et les index. Un GET ne réinitialise jamais de solde.

**بالتونسي** كلّ ملف عندو مسؤولية. باش تبدّل نسبة التحويل، شوف الـ service. باش تعرف علاش طلب ترفض بسبب نوع المبلغ، شوف الـ validation. باش تفهم الرسالة اللي ترجع للمتصفّح، شوف الـ middleware.

## 3. Chemin complet d’une requête

Prenons un solde de 5 000 millimes et zéro point.

1. Le client envoie `POST /wallet/convert` avec le type `application/json` et le corps `{"amountMillimes":2000}`.
2. Express passe par CORS, puis `express.json()` décode le texte reçu.
3. `app.use("/wallet", walletRouter)` reconnaît le préfixe. Le routeur trouve `post("/convert", ...)`.
4. Le contrôleur appelle `parseAmount(req.body)` et reçoit le nombre 2000.
5. Le service vérifie le multiple, calcule 20 points et ouvre une transaction.
6. MongoDB vérifie les deux limites et modifie le portefeuille en une seule écriture.
7. Le service enregistre le débit de 2 000 millimes puis le crédit de 20 points dans la même session.
8. Après le commit, le contrôleur répond avec les deux soldes, 3 000 et 20. En cas d’exception, Express transmet l’erreur au middleware.

**بالتونسي** الطلب يدخل لـ Express، يتفكّ الـ JSON، نتثبّتو في المبلغ وبعد نحسبو النقاط. الجواب بالنجاح يخرج بعد ما تتثبّت العملية كاملة في القاعدة.

## 4. Route, contrôleur et service

Dans `wallet.routes.ts`, `walletRouter.post("/recharge", walletController.rechargeWallet)` enregistre une fonction à appeler lorsque le chemin et la méthode correspondent. L’absence de parenthèses après le nom de la fonction évite de l’exécuter au démarrage.

Dans le contrôleur, les trois instructions d’une recharge font chacune un travail distinct.

```typescript
const amount = parseAmount(req.body);
const balances = await walletService.rechargeWallet(amount);
res.json(balances);
```

1. La première ligne vérifie le corps et en extrait un nombre.
2. La deuxième transmet ce nombre au service. Une fonction `async` renvoie une promesse. `await` laisse les autres requêtes avancer pendant que MongoDB travaille.
3. La troisième envoie la réponse. Si la ligne précédente échoue, cette ligne de succès ne s’exécute pas.

Le service ignore les détails HTTP. Il manipule les montants et retourne un résultat ou lève une erreur. Le contrôleur reste court et peut être lu sans connaître les opérateurs MongoDB.

**بالتونسي** الـ route تختار شكون يتكفّل بالطلب. الـ controller يقرى ويجاوب. الـ service يطبّق قواعد المحفظة ويحكي مع القاعدة.

## 5. Que contient req.body ?

`req.body` est la valeur obtenue par Express après lecture du corps HTTP. Le client doit annoncer `Content-Type: application/json`. Les valeurs `5000` et `"5000"` ne sont pas équivalentes. Le premier est un nombre et le second une chaîne. Avec `strict: false`, même un JSON syntaxiquement valide comme `null` arrive à la validation. Un texte JSON mal formé est rejeté avant le contrôleur.

**بالتونسي** الـ body هو المحتوى اللي بعثو المستخدم. 5000 عدد، أما "5000" نصّ. حتى كان ظاهرين كيف كيف، يلزمنا نتثبّتو في النوع.

## 6. Comment fonctionnent findOne() et res.json() ?

Dans `findWallet()`, `Wallet.findOne({ userId: USER_ID })` cherche le document du seul utilisateur. `.session(session ?? null)` réutilise la session si la lecture se déroule dans une transaction. `.lean()` récupère un objet simple, suffisant pour lire. `await` attend le résultat de la requête. S’il vaut `null`, on lève `wallet_not_found`.

`balancesOf()` sélectionne uniquement `balanceMillimes` et `balancePoints`. Le contrôleur appelle `res.json()` pour sérialiser le résultat, annoncer le type de contenu JSON et terminer la réponse. Le statut par défaut est 200. Les dates du ledger deviennent des chaînes ISO et chaque identifiant est exposé sous le nom `id`.

**بالتونسي** نلوجو على user-001. كان ما لقيناهش نرجعو 404. كان موجود، نبعثو للعميل الرصيدين برك، من غير معرّفات القاعدة الداخلية.

## 7. Validation avec Zod

Dans `parseAmount(body: unknown)`, `unknown` nous oblige à contrôler les données qui viennent de l’extérieur.

| Instruction | Vérification |
|---|---|
| `z.object(...)` | Le corps doit contenir le champ demandé. |
| `z.number()` | La valeur est un nombre JSON. Il n’y a aucune conversion automatique depuis une chaîne. |
| `.positive()` | Le montant est strictement supérieur à zéro. |
| `.refine(Number.isSafeInteger)` | Le montant est un entier dans la plage exacte des nombres JavaScript. |
| `safeParse(body)` | On obtient le résultat de validation. Un échec déclenche `AppError("invalid_amount")`. |
| `result.data.amountMillimes` | Seul le nombre vérifié parvient au service. |

Le montant de 250 est valable pour une recharge. Le contrôle du multiple de 1 000 appartient à la conversion. Le placer dans la validation commune empêcherait de petites recharges valides.

**بالتونسي** Zod يتثبّت من الداتا وقت يوصل الطلب. TypeScript وحدو ما ينجمش يضمن شنوة بعث المستخدم. 250 ملّيم تنجم تشحنهم، أما ما تنجمش تحوّلهم لنقاط.

## 8. Lecture de findOneAndUpdate()

Dans le service, la mise à jour d’une recharge suit ce principe.

```typescript
const wallet = await Wallet.findOneAndUpdate(
  { userId: USER_ID, balanceMillimes: { $lte: Number.MAX_SAFE_INTEGER - amountMillimes } },
  { $inc: { balanceMillimes: amountMillimes } },
  { session, returnDocument: "after" },
);
```

1. Le filtre choisit le portefeuille et exige assez de place pour le crédit. On soustrait d’abord le montant au plafond, pour éviter de calculer un total déjà trop grand.
2. MongoDB ajoute le montant à la valeur actuelle. Deux demandes de recharge ne s’écrasent pas avec une ancienne valeur calculée côté JavaScript.
3. La session rattache la modification à la transaction. `returnDocument: "after"` fournit le nouveau solde pour le ledger et la réponse.
4. Si aucun document ne satisfait le filtre, la valeur retournée est `null`. Une lecture dans la même session permet de distinguer une absence de portefeuille d’un dépassement de plafond.

**بالتونسي** نحطّو الشرط والتغيير في نفس الطلب للقاعدة. كي نطلبو "after" نتحصّلو على الرصيد بعد العملية باش نكتبوه في التاريخ.

## 9. Opérateurs MongoDB et limite numérique

| Opérateur | Signification | Exemple |
|---|---|---|
| `$inc` | Ajouter un nombre signé à la valeur courante | Une variation de −2 000 retire 2 000 millimes. |
| `$gte` | Supérieur ou égal | Un solde de 2 000 suffit exactement pour convertir 2 000. |
| `$lte` | Inférieur ou égal | Avant de créditer 20 points, le solde doit être au plus égal au plafond moins 20. |

`Number.MAX_SAFE_INTEGER` vaut 9 007 199 254 740 991. Un montant valide en entrée peut encore produire un solde trop grand. Les tests acceptent la limite exacte et refusent le crédit suivant, en millimes et en points.

**بالتونسي** حتى كان المبلغ وحدو صحيح، المجموع ينجم يفوت الحدّ. على خاطر هكّا نراقبو الرصيد قبل الزيادة داخل نفس التحديث.

## 10. Lire le ledger

`getWalletLedger()` récupère le portefeuille puis filtre les documents avec son `walletId`. La projection `.select(...)` limite la réponse aux champs utiles. `.sort({ createdAt: -1, _id: -1 })` classe les lignes de la plus récente à la plus ancienne et départage les dates identiques. `map` transforme `_id` en `id` texte. Les champs facultatifs `actionCode` et `targetId` apparaissent s’ils sont présents. Un tableau vide donne 200 et `[]`.

L’index `walletId_1_createdAt_-1__id_-1` couvre le filtre et le tri. Le plan MongoDB observé avec `explain()` contient `IXSCAN` sur cet index. Une recharge produit un crédit. Une conversion produit deux lignes parce que chaque monnaie doit conserver son propre solde après l’opération.

**بالتونسي** كلّ حركة تعطيك المبلغ والعملة وقدّاش بقى بعد العملية. التحويل عندو سطر للملّيمات وسطر للنقاط. في العرض نشوفو الأحدث قبل.

## 11. Calculer les points

```typescript
const MILLIMES_PER_UNIT = 1000;
const POINTS_PER_UNIT = 10;
const pointsToAdd = (amountMillimes / MILLIMES_PER_UNIT) * POINTS_PER_UNIT;
```

Le service teste d’abord le reste de la division avec `%`. Si ce reste n’est pas nul, il refuse l’opération. Pour 2 000 millimes, on obtient 2 unités de 10 points. La mise à jour retire 2 000 millimes et ajoute 20 points ensemble. Depuis 5 000 millimes et zéro point, on inscrit ensuite −2 000 avec un solde de 3 000, puis +20 avec un solde de 20.

**بالتونسي** كلّ 1000 ملّيم يعطيو 10 نقاط. 2000 يعطيو 20. 1500 نرفضوها خاطر فيها نصف وحدة وما نحبّوش نقرّبو النتيجة.

## 12. Traitement des erreurs

Express 5 transmet au middleware les exceptions des contrôleurs asynchrones. Le middleware est déclaré après les routes avec quatre paramètres, y compris `next`. Il traduit les erreurs connues et masque les détails internes. Si Express a déjà commencé à envoyer la réponse, il passe la main à `next(error)`.

| HTTP | Code | Quand ? |
|---|---|---|
| 400 | `invalid_amount` | Montant absent, de mauvais type, négatif, nul, fractionnaire ou hors plage. |
| 400 | `invalid_conversion_amount` | Montant valide qui ne représente pas un nombre entier d’unités de conversion. |
| 400 | `invalid_json` | JSON mal formé détecté par Express. |
| 404 | `wallet_not_found` | Aucun document pour user-001. |
| 409 | `insufficient_funds` | Solde en millimes insuffisant. |
| 409 | `balance_limit_exceeded` | Le crédit dépasserait le plafond de la monnaie. |
| 500 | `internal_server_error` | Erreur inattendue, avec un message public générique. |

Quand la mise à jour conditionnelle d’une conversion renvoie `null`, on relit dans la session pour expliquer le refus. L’absence du portefeuille est traitée en premier, puis le manque de millimes et enfin le dépassement des points. Aucune écriture de secours ne suit cette lecture.

**بالتونسي** الكود يحدّد المشكل والرسالة تفسّرو للمستخدم. كان فما مشكل داخلي، ما نبعثوش تفاصيل MongoDB للعميل.

## 13. Transaction et annulation

Dans les deux fonctions d’écriture, `mongoose.connection.transaction(async (session) => ...)` crée le contexte de la transaction. On fournit `session` à la mise à jour du portefeuille, puis à chaque `save`. Les instructions `await` imposent leur ordre. La fonction rend les soldes au pilote, qui valide la transaction avant que le contrôleur puisse répondre.

Si une sauvegarde échoue, la promesse est rejetée et la transaction est annulée. Le test 17 laisse la première écriture du ledger s’exécuter sur MongoDB et fait échouer uniquement le deuxième appel à `save` dans le processus de test. Une relecture hors transaction compare les documents avant et après, dates comprises. Un autre test fait échouer l’écriture d’une recharge. Aucune route publique ne permet de déclencher ces pannes.

**بالتونسي** نفس الـ session تجمع التغييرات. كان فشل تسجيل النقاط، حتى تنقيص الملّيمات والسطر الأوّل يتلغّاو. في التست نقارنو الداتا قبل وبعد باش نتأكّدو.

## 14. Deux conversions simultanées

Deux requêtes veulent chacune convertir 2 000 millimes sur un solde de 3 000. Les deux peuvent arriver ensemble. Une lecture préalable en JavaScript ne réserverait aucune somme.

- Chaque requête a sa propre transaction. Le filtre exige au moins 2 000 millimes au moment de l’écriture.
- Une transaction valide son débit et ses deux mouvements. En cas de conflit d’écriture transitoire, le pilote peut retenter la transaction. Le filtre doit alors être satisfait à nouveau.
- Avec seulement 1 000 millimes restants, l’autre requête est refusée avec HTTP 409 et `insufficient_funds`. L’ordre des gagnants est indifférent.
- Le test lance les deux requêtes avec `Promise.all` côté client. À l’intérieur de chaque session, les écritures restent séquentielles.

Ce mécanisme garantit la disponibilité des fonds. Si deux opérations distinctes sont finançables, elles peuvent toutes deux réussir. La reconnaissance d’une même intention d’achat par clé viendra à l’étape 5.

**بالتونسي** كان عندك 3000 وجاو زوز طلبات كلّ واحد يحبّ يحوّل 2000، واحد برك ينجح. بعد ما يكمّل الأوّل، يبقى 1000. الثاني ما عادش يحقّق شرط الرصيد. النتيجة 1000 ملّيم و20 نقطة.

## Démonstration dans Postman

Les exemples suivants illustrent un même parcours au départ de zéro. Les deux POST sur le port 4000 changent réellement la base de développement. Les rejouer crédite ou convertit à nouveau. Pour expérimenter sans toucher au développement, utilise la suite automatisée plus bas. Pour Postman, choisis **No Auth**, puis **Body → raw → JSON** pour les POST. Utilise **none** pour les GET. Les identifiants et les dates des réponses d’exemple varient à chaque exécution.

### A. Lire le portefeuille

```http
GET http://localhost:4000/wallet
Accept: application/json
```

Réponse 200 au départ de zéro.

```json
{"balanceMillimes":0,"balancePoints":0}
```

### B. Recharger

```http
POST http://localhost:4000/wallet/recharge
Content-Type: application/json
Accept: application/json

{"amountMillimes":5000}
```

Réponse 200 après le crédit.

```json
{"balanceMillimes":5000,"balancePoints":0}
```

### C. Convertir

```http
POST http://localhost:4000/wallet/convert
Content-Type: application/json
Accept: application/json

{"amountMillimes":2000}
```

Réponse 200 après le débit et le crédit de points.

```json
{"balanceMillimes":3000,"balancePoints":20}
```

### D. Consulter les mouvements

```http
GET http://localhost:4000/wallet/ledger
Accept: application/json
```

Exemple de réponse 200 après B et C.

```json
[
  {
    "id": "65f000000000000000000003",
    "type": "CONVERSION",
    "amount": 20,
    "currency": "points",
    "balanceAfter": 20,
    "createdAt": "2026-12-20T12:01:00.001Z"
  },
  {
    "id": "65f000000000000000000002",
    "type": "CONVERSION",
    "amount": -2000,
    "currency": "millimes",
    "balanceAfter": 3000,
    "createdAt": "2026-12-20T12:01:00.000Z"
  },
  {
    "id": "65f000000000000000000001",
    "type": "RECHARGE",
    "amount": 5000,
    "currency": "millimes",
    "balanceAfter": 5000,
    "createdAt": "2026-12-20T12:00:00.000Z"
  }
]
```

### E. Vérifier un refus

Avec les 3 000 millimes restants, renvoie la requête C avec `{"amountMillimes":4000}`. La réponse est HTTP 409. Recharge ensuite l’historique pour constater que les trois lignes sont inchangées.

```json
{"code":"insufficient_funds","message":"Solde insuffisant en millimes."}
```

## Commandes PowerShell

Depuis la racine du projet, avec Docker Desktop actif, démarre les services seulement s’ils sont arrêtés. Lance l’API et la page dans des terminaux séparés.

```powershell
docker compose up -d --wait --wait-timeout 120
npm.cmd --prefix backend run dev
```

```powershell
npm.cmd --prefix frontend run dev
```

Dans un terminal libre, contrôle la disponibilité et lis le portefeuille.

```powershell
$base = 'http://localhost:4000'
Invoke-RestMethod -Method Get -Uri "$base/health"
Invoke-RestMethod -Method Get -Uri "$base/ready"
Invoke-RestMethod -Method Get -Uri "$base/wallet"
Invoke-RestMethod -Method Get -Uri "$base/wallet/ledger" | ConvertTo-Json
```

Exemple manuel facultatif avec écritures persistantes sur le développement. Choisis ce parcours ou celui de Postman si tu souhaites ne l’effectuer qu’une fois.

```powershell
$base = 'http://localhost:4000'
$recharge = @{ amountMillimes = 5000 } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "$base/wallet/recharge" -ContentType 'application/json' -Body $recharge
$conversion = @{ amountMillimes = 2000 } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "$base/wallet/convert" -ContentType 'application/json' -Body $conversion
Invoke-RestMethod -Method Get -Uri "$base/wallet"
Invoke-RestMethod -Method Get -Uri "$base/wallet/ledger" | ConvertTo-Json
```

## Reproduire les contrôles isolés

```powershell
npm.cmd --prefix backend run build
npm.cmd --prefix backend run check:wallet
```

Le premier appel compile les sources. Le second utilise TSX, le lanceur de tests de Node.js et Supertest. Les routes tournent sur l’application Express importée, sans utiliser le serveur de développement sur 4000. Les deux POST écrivent exclusivement dans `matchy_wallet_test`. Chaque scénario crée un portefeuille et mémorise son identifiant. Le nettoyage vérifie le nom de la base et ne vise que cet identifiant. Si un portefeuille de test user-001 existe déjà, l’index unique empêche la création et protège ce document. Évite de lancer l’expérience de l’étape 3 en même temps.

Les 27 tests ont réussi au cours de trois exécutions successives. Les tests vérifient aussi les erreurs de saisie, la limite des nombres, le tri à dates égales et les deux transactions annulées. Le dernier scénario contrôle les résultats intermédiaires suivants.

| Opération | Millimes | Points | Mouvements cumulés |
|---|---:|---:|---:|
| Départ | 0 | 0 | 0 |
| Recharger 10 000 | 10 000 | 0 | 1 |
| Convertir 3 000 | 7 000 | 30 | 3 |
| Recharger 2 000 | 9 000 | 30 | 4 |
| Convertir 5 000 | 4 000 | 80 | 6 |
| Tenter de convertir 6 000 | 4 000 | 80 | 6 |

Les montants et le résultat final du ledger sont vérifiés par assertions. Le dernier appel donne `insufficient_funds` et tous les documents restent identiques.

## Questions d’entretien

1. **Pourquoi valider avec Zod si le projet utilise TypeScript ?** Le typage vérifie le code pendant le développement. Zod examine les valeurs reçues réellement sur le réseau.
2. **Pourquoi accepter 250 pour la recharge et refuser 250 pour la conversion ?** Le taux porte sur des unités entières de 1 000 millimes. La recharge est un crédit libre en millimes.
3. **Pourquoi une transaction si la mise à jour du portefeuille est atomique ?** Le portefeuille tient dans un seul document. Ses mouvements sont dans d’autres documents. La transaction garantit leur validation commune.
4. **Pourquoi deux lignes pour une conversion ?** Chaque ligne exprime un montant signé et un solde dans une seule monnaie. On peut donc retracer chaque solde séparément.
5. **Pourquoi relire le portefeuille quand la conversion échoue ?** Une mise à jour sans résultat peut signaler un portefeuille absent, une insuffisance ou un plafond. La lecture explique le refus. La protection financière est dans le filtre atomique.
6. **Que se passe-t-il si deux conversions partent en même temps ?** Chaque transaction doit satisfaire les limites lors de l’écriture. Avec 3 000 pour deux demandes de 2 000, les tests obtiennent un succès et un refus.
7. **Comment vérifier le rollback sans route de débogage ?** Le test fait échouer temporairement la seconde sauvegarde via le lanceur de tests, puis compare les documents MongoDB à leur état initial.

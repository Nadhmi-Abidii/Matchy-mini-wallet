# Étape 5 · Acheter une action une seule fois

En entretien, montre après une recharge qu’une répétition de l’achat rend encore son reçu d’origine et que le portefeuille garde le nouveau solde.

## 1. Que fait POST /actions/purchase ?

Le client demande une action pour `user-001`, choisit la monnaie et fournit la cible si nécessaire. En cas de succès, le backend retire le prix, inscrit une ligne `PURCHASE`, conserve un reçu et répond 200. L’exemple est un achat simulé dans Mini Wallet. Il n’y a ni paiement bancaire ni appel à un service externe.

**بالتونسي** نختارو الخدمة وباش نخلّصو بالملّيمات ولا بالنقاط. السيرفر يقصّ الثمن مرّة وحدة ويسجّل الحركة والإجابة.

## 2. Les headers HTTP

Un en-tête transmet une information associée à la requête. `Content-Type: application/json` annonce le format du contenu. `Idempotency-Key: KEY-001` identifie une intention d’achat. `req.get("Idempotency-Key")` lit cette valeur. Une chaîne non vide suffit. Une clé absente ou qui ne contient que des espaces donne HTTP 400.

**بالتونسي** الـ header فيه معلومة ترافق الطلب. المفتاح يعرّف عملية الشراء هاذي، وينجم يكون نصّ عادي كيف KEY-001.

## 3. Différence entre header et body

```http
POST /actions/purchase HTTP/1.1
Host: localhost:4000
Content-Type: application/json
Idempotency-Key: KEY-001

{"actionCode":"BOOST","payWith":"cash"}
```

Le corps décrit **ce qu’on achète**. La clé répond à une autre question, **est-ce la même tentative d’achat ?** Deux corps identiques peuvent correspondre à deux achats volontaires. Une clé placée uniquement dans le JSON ne remplace pas l’en-tête.

**بالتونسي** الـ body يقول شنوّة باش نشري وكيفاش نخلّص. المفتاح يقول إذا هذا طلب جديد ولا نعاودو في نفس العملية.

## 4. Le prix appartient au serveur

Le fichier `backend/src/config/actions.ts` est le catalogue de référence.

| Action | cash en millimes | points | Cible |
|---|---:|---:|---|
| BOOST | 2 000 | 20 | Facultative |
| UNLOCK | 3 000 | 30 | Facultative |
| SUPER_CONNECT | 1 000 | 10 | Obligatoire |

`ACTIONS[actionCode][payWith]` sélectionne la ligne puis la monnaie. Les champs supplémentaires comme `price` ou `amount` sont ignorés par le schéma Zod. Une requête BOOST avec `price: 1` coûte toujours 2 000 millimes en cash. Pour ajouter une action, complète le catalogue avec deux prix entiers positifs et la règle de cible. Zod et les deux schémas Mongoose utilisent la liste dérivée des codes. Ajoute ensuite les tests des deux prix et de la cible.

**بالتونسي** حتى كان واحد يبعث ثمن بدينار ولا بملّيم، السيرفر ياخو الثمن من الجدول متاعو. الثمن ما يجيش من المتصفّح.

## 5. L’idempotence

Le serveur garde dans `idempotencyKeys` la clé, la requête normalisée, le statut, le JSON de la réponse et la date. Lors d’une répétition, il vérifie d’abord la clé et les trois paramètres. Si tout correspond, il restitue le reçu avant de regarder le solde. L’ordre des champs JSON n’a pas d’importance.

Les codes d’action et les monnaies sont sensibles à la casse. Les espaces au début et à la fin de la clé et de `targetId` disparaissent. Une cible facultative fournie doit elle aussi être une chaîne non vide et fait partie de la comparaison.

**بالتونسي** كان خلّصت والإنترنت تقصّ قبل ما توصلك الإجابة، عاود بنفس المفتاح ونفس المعلومات. السيرفر يلقى الوصل ويرجّعهولك من غير ما يعاود يقصّلك.

## 6. Même clé ou nouvelle clé ?

| Situation | Résultat | Écriture d’une nouvelle clé |
|---|---|---|
| Achat valide avec nouvelle clé | 200, débit et mouvement | Oui |
| Même clé et mêmes paramètres | Statut et JSON d’origine | Non |
| Même clé et autres paramètres valides | 409 `idempotency_key_conflict` | Non, l’original reste intact |
| Solde insuffisant pour une nouvelle intention | 409 `insufficient_funds` ou `insufficient_points` | Oui, sans débit ni mouvement |
| Corps invalide, clé absente ou portefeuille absent | 400 ou 404 | Non |
| Erreur technique entraînant une annulation | 500 générique | Non |

**Choix de cette étape.** Un refus pour solde insuffisant est définitif pour cette clé. Une recharge ultérieure ne transforme donc pas une ancienne tentative en achat inattendu. Après la recharge, confirmer un nouvel achat avec une nouvelle clé. En cas de réponse réseau perdue, garder la même clé, car le commit a peut-être déjà eu lieu. Le portefeuille unique du test permet un index global. Une application multi-utilisateur devrait isoler les clés par utilisateur.

**بالتونسي** كان رفض الشراء خاطر الرصيد ناقص، الرفض يتسجّل. بعد ما تشحن وتحب تشري من جديد، بدّل المفتاح. كان المشكل في الشبكة وما تعرفش العملية تعدّات ولا لا، استعمل نفس المفتاح.

## 7. L’index unique

Deux demandes peuvent lire une clé absente avant que la première écriture soit validée. `findOne()` seul ne garantit donc pas l’unicité. MongoDB impose l’index unique `key_1`. Le démarrage attend `IdempotencyKey.init()` avant d’ouvrir le port. Aucune expiration automatique ne supprime les reçus.

**بالتونسي** زوز طلبات ينجموا يلقاو المفتاح مازال موش موجود. الـ index unique يسمح لوثيقة وحدة برك تتسجّل بالمفتاح هذا.

## 8. Que signifie E11000 ?

MongoDB refuse une valeur en double sur un index unique. Le code 11000 seul ne dit pas quel index est concerné. Le service vérifie le type de l’erreur MongoDB, son code, le champ `key` et la valeur exacte en conflit. Une collision sur `_id` reste une erreur technique.

La transaction perdante doit d’abord être annulée. Ensuite, le service relit la clé hors de cette session. Si aucun reçu n’existe, il laisse remonter l’erreur. Si le reçu existe, il compare les paramètres avant de répondre. Aucun second débit n’est lancé dans ce bloc.

**بالتونسي** E11000 معناها قيمة مكرّرة. نتثبّتو اللي التكرار على نفس المفتاح بالضبط. بعد إلغاء العملية الخاسرة نعاودو نقراو الوصل اللي تسجّل.

## 9. Transaction et idempotence

Une transaction garantit qu’une tentative enregistre toutes ses écritures ensemble. Deux transactions distinctes peuvent cependant réussir si le solde suffit. La clé d’idempotence fait le lien entre les tentatives d’une même intention. Le filtre sur le solde empêche de dépenser des fonds indisponibles. Les trois protections répondent à des problèmes différents.

**بالتونسي** الـ transaction تضمن يا الكل يتسجّل يا الكل يتلغى. المفتاح يمنع نفس الشراء يتعاود. شرط الرصيد يمنعنا نصرفو أكثر من اللي عندنا.

## 10. Requêtes simultanées

Chaque requête reçoit sa propre session. Après un conflit d’écriture transitoire, le pilote peut rejouer la fonction transactionnelle. La recherche de la clé se trouve en tête de cette fonction pour qu’elle soit répétée à chaque tentative. Le code n’utilise ni boucle de nouvelle tentative manuelle ni verrou en mémoire.

| Départ de 3 000 millimes | Réponses pour deux BOOST | Solde | Achats | Clés |
|---|---|---:|---:|---:|
| Deux clés distinctes | 200 et 409 pour fonds insuffisants | 1 000 | 1 | 2, dont le refus |
| Une seule clé | Deux 200 identiques | 1 000 | 1 | 1 |

Si deux actions différentes partagent une clé et que les fonds suffisent, l’opération qui se valide la première fixe le reçu. L’autre obtient un conflit. On ne suppose aucun ordre d’arrivée dans le test.

**بالتونسي** بنفس المفتاح، الزوز ياخذو نفس الجواب ويصير شراء واحد. بمفتاحين مختلفين، كلّ طلب مستقلّ. كان الفلوس تكفي لواحد برك، الآخر يترفض.

## 11. Le rollback

La même `session` accompagne la lecture, le débit, la sauvegarde du mouvement et celle du reçu. Une exception lors de l’une des sauvegardes empêche le commit. Le test 37 provoque une panne sur le reçu après le débit et le mouvement. La relecture retrouve le solde initial, zéro achat et zéro clé. Le test 38 refait l’achat avec cette même clé et réussit.

**بالتونسي** كان كتابة الوصل تفشل، نلغيو حتى الخصم والحركة. ننجمو نعاودو بنفس المفتاح خاطر ما تثبّت حتى شراء.

## 12. Pourquoi le solde ne devient-il pas négatif ?

`balanceField` désigne uniquement `balanceMillimes` ou `balancePoints`. Le filtre `[balanceField]: { $gte: price }` exige que le solde soit suffisant. Dans la même commande, `$inc: { [balanceField]: -price }` retire le montant. La monnaie non choisie ne change pas. Si aucun document ne correspond, `findWallet(session)` distingue un portefeuille absent d’un manque de fonds. Cette lecture explique le refus et ne déclenche aucun débit.

**بالتونسي** في نفس الأمر للقاعدة نتثبّتو اللي الرصيد يكفي ونقصّو الثمن. كان نخلّصو بالنقاط، الملّيمات ما يتبدّلوش.

## 13. Pourquoi garder la réponse originale ?

Au premier achat, la réponse affiche 3 000 millimes. Une recharge ultérieure fait passer le solde à 13 000. Rejouer l’ancienne clé doit toujours afficher 3 000 dans le reçu. Pour afficher le solde courant, le futur frontend devra actualiser `GET /wallet` et `GET /wallet/ledger`. Le prix enregistré reste aussi celui de l’achat d’origine.

**بالتونسي** الوصل يحكي على وقت الشراء. كان شحنت من بعد، الرصيد الحالي يتبدّل أما الوصل القديم يبقى كيف ما هو.

## 14. Pourquoi désactiver le bouton ne suffit pas ?

Deux onglets, une coupure après le commit ou une nouvelle tentative HTTP peuvent provoquer plusieurs envois. Le futur frontend devra générer une clé par nouvelle intention, la conserver tant que le résultat reste incertain et désactiver le bouton pendant l’envoi. La protection reste valable même avec un appel direct depuis Postman.

**بالتونسي** تعطيل الزرّ يعاون، أما ما يمنعش طلب آخر يجي من نافذة ثانية ولا من Postman. الحماية موجودة زادة في السيرفر والقاعدة.

## 15. Présenter l’architecture au recruteur

> Je valide la requête et la clé avec Zod. Dans la transaction, je cherche d’abord le reçu. S’il existe, je vérifie les paramètres et je restitue la réponse initiale. Sinon, le serveur lit le prix dans son catalogue et débite uniquement si les fonds existent. Le mouvement et le reçu sont enregistrés avec le débit. Je peux démontrer cette garantie en rejouant le même achat après une recharge, puis en envoyant dix demandes simultanées.

**بالتونسي** نبدأ بعرض التجربة متاع نفس المفتاح بعد الشحن. بعد نفسّر كيفاش الفلتر يحمي الرصيد، والـ transaction تحمي الكتابات، والـ index unique يمنع التكرار.

## Lecture guidée du code

Les chemins ci-dessous partent du dossier `backend`.

### Suivre une demande

1. Dans `src/app.ts`, `app.use("/actions", actionRouter)` ajoute le préfixe. Dans `src/routes/action.routes.ts`, `post("/purchase", purchase)` choisit le contrôleur.
2. Dans `src/controllers/action.controller.ts`, `parseKey(req.get(...))` valide l’en-tête, puis `parsePurchase(req.body)` valide le corps. Le terme `await` attend la résolution de la transaction sans bloquer les autres demandes. Une seule instruction `res.status(...).json(...)` envoie le statut et le corps reçus du service.
3. Dans `src/validations/action.validation.ts`, `trim().min(1)` supprime les espaces extérieurs puis refuse un résultat vide. `z.enum(ACTION_CODES)` accepte les codes du catalogue et `z.enum(["cash", "points"])` limite les moyens de paiement.
4. `safeParse` indique le premier champ invalide. Si le résultat est valide, le test de `requiresTarget` s’applique. Le service reçoit ensuite uniquement les paramètres validés.
5. Dans `src/config/actions.ts`, `as const` conserve les valeurs littérales et `keyof typeof ACTIONS` déduit les noms d’actions pour TypeScript. `Object.keys(ACTIONS)` fournit ces mêmes codes à l’exécution.

### Lire src/services/action.service.ts

| Fonction ou instruction | Ce que tu peux dire à voix haute |
|---|---|
| `purchaseAction(key, request)` | Je reçois la clé et les paramètres normalisés. |
| `return await mongoose.connection.transaction(...)` | J’attends la fin de la transaction dans le try pour que le catch puisse traiter une collision après l’annulation. |
| `findOne({ key }).session(session)` | Je regarde d’abord si l’intention a déjà une réponse. |
| `replayPurchase(saved, request)` | Je compare action, paiement et cible. Une différence provoque un conflit. Sinon je renvoie les champs sauvegardés. |
| `debitAndRecord(request, session)` | Le catalogue fournit le prix. Le moyen de paiement détermine le champ à modifier. |
| `findOneAndUpdate(...)` | Je vérifie et débite dans une seule opération. `returnDocument: "after"` fournit le solde après débit. |
| `if (!wallet)` | L’absence du portefeuille provoque une exception. Sinon le refus de solde devient un résultat 409 à sauvegarder. |
| `new Ledger(...)` | Je prépare une ligne avec le portefeuille, la monnaie, le montant négatif, le solde après débit, l’action et la cible éventuelle. |
| `await movement.save({ session })` | J’attends l’écriture du mouvement avant celle du reçu. |
| `...balancesOf(wallet)` | Je recopie les deux soldes publics dans le JSON avec le prix positif. |
| `new IdempotencyKey({ key, request, ...result })` | Je conserve ensemble l’identité de la demande, le statut et le corps de la réponse. |
| `await receipt.save({ session })` | Un refus de solde est mémorisé ici aussi. Lever une exception à la place annulerait la sauvegarde du refus. |
| `catch` puis `findOne({ key })` | Si le doublon concerne la clé attendue, la lecture sans ancienne session retrouve le gagnant. Je réutilise la même comparaison. |

Le service de portefeuille exporte désormais `findWallet` et `balancesOf`. Le middleware partage `errorResult` entre les erreurs envoyées directement et les refus conservés. Les modèles `ledger.model.ts` et `idempotencyKey.model.ts` lisent les codes du catalogue et déclarent explicitement la date de création. La réponse de succès est enregistrée telle quelle, sans identifiant interne.

### Codes à vérifier

| HTTP | Code | Déclencheur |
|---|---|---|
| 400 | `idempotency_key_required` | En-tête absent ou vide |
| 400 | `invalid_action_code` | Code absent ou inconnu |
| 400 | `invalid_payment_method` | Paiement absent ou autre que cash et points |
| 400 | `target_id_required` | Cible obligatoire absente ou cible fournie invalide |
| 400 | `invalid_json` | Corps JSON mal formé |
| 404 | `wallet_not_found` | Portefeuille absent pour une nouvelle intention |
| 409 | `insufficient_funds` | Millimes insuffisants |
| 409 | `insufficient_points` | Points insuffisants |
| 409 | `idempotency_key_conflict` | Même clé pour une autre demande valide |
| 500 | `internal_server_error` | Échec technique sans détails internes |

## Démonstration dans Postman

**Attention aux données.** Le port 4000 utilise la base de développement. Ces commandes créent de vraies écritures locales. Les recharges et conversions ne sont pas idempotentes. Pour une démonstration sans changer le portefeuille de développement, exécute la suite isolée décrite plus bas.

Dans Postman, choisis **No Auth**, **Body → raw → JSON** pour les POST et l’onglet **Headers** pour les en-têtes. Les résultats chiffrés supposent un solde initial nul et des clés inédites. En cas de répétition de toute la démonstration, le solde initial a changé.

**A. Recharger 5 000 millimes.**

```http
POST http://localhost:4000/wallet/recharge
Content-Type: application/json

{"amountMillimes":5000}
```

**B. Acheter BOOST.**

```http
POST http://localhost:4000/actions/purchase
Content-Type: application/json
Idempotency-Key: KEY-001

{"actionCode":"BOOST","payWith":"cash"}
```

Réponse 200 attendue pour B, C et E.

```json
{"actionCode":"BOOST","payWith":"cash","amount":2000,"balanceMillimes":3000,"balancePoints":0}
```

**C.** Renvoie exactement B. Vérifie avec `GET http://localhost:4000/wallet/ledger` qu’une seule ligne PURCHASE existe.

**D.** Reprends A avec `{"amountMillimes":10000}`. Le solde passe à 13 000.

**E.** Renvoie B avec KEY-001. Le reçu indique 3 000. Un appel distinct à `GET http://localhost:4000/wallet` indique toujours 13 000.

**F.** Reprends B avec KEY-002. Le solde passe à 11 000. L’historique contient deux recharges et deux achats. Pour tester le conflit, renvoie B avec KEY-001 et UNLOCK à la place de BOOST. Tu dois recevoir 409 et `idempotency_key_conflict`.

**Autres achats possibles.** Pour essayer les points, convertis d’abord 4 000 millimes via `POST http://localhost:4000/wallet/convert` et le corps `{"amountMillimes":4000}` si les fonds suffisent. Tu gagnes 40 points.

```http
POST http://localhost:4000/actions/purchase
Content-Type: application/json
Idempotency-Key: KEY-003

{"actionCode":"UNLOCK","payWith":"points"}
```

```http
POST http://localhost:4000/actions/purchase
Content-Type: application/json
Idempotency-Key: KEY-004

{"actionCode":"SUPER_CONNECT","payWith":"points","targetId":"user-123"}
```

Les deux derniers achats consomment respectivement 30 et 10 points.

## Reproduire A à F dans PowerShell

Choisis soit Postman soit PowerShell pour ce parcours manuel. Remplace les clés si elles ont déjà servi à une autre intention.

```powershell
$base = 'http://localhost:4000'
$firstKey = @{ 'Idempotency-Key' = 'KEY-001' }
$secondKey = @{ 'Idempotency-Key' = 'KEY-002' }
$boost = @{ actionCode = 'BOOST'; payWith = 'cash' } | ConvertTo-Json
$purchase = @{
    Method = 'Post'
    Uri = "$base/actions/purchase"
    ContentType = 'application/json'
    Body = $boost
}

Invoke-RestMethod "$base/wallet"
Invoke-RestMethod -Method Post -Uri "$base/wallet/recharge" -ContentType 'application/json' -Body '{"amountMillimes":5000}'
Invoke-RestMethod @purchase -Headers $firstKey
Invoke-RestMethod @purchase -Headers $firstKey
Invoke-RestMethod -Method Post -Uri "$base/wallet/recharge" -ContentType 'application/json' -Body '{"amountMillimes":10000}'
Invoke-RestMethod @purchase -Headers $firstKey
Invoke-RestMethod "$base/wallet"
Invoke-RestMethod @purchase -Headers $secondKey
Invoke-RestMethod "$base/wallet/ledger" | ConvertTo-Json -Depth 5
```

## Contrôles automatisés sans toucher au développement

Depuis la racine du projet, avec Docker Desktop démarré et les dépendances installées, exécute les commandes suivantes.

```powershell
docker compose up -d --wait --wait-timeout 120
npm.cmd --prefix backend run build
npm.cmd --prefix backend run check:purchase
npm.cmd --prefix backend run check:all
```

`check:purchase` lance 50 tests avec Supertest, TSX et le lanceur de Node.js. `check:all` exécute ces tests et les 27 tests du portefeuille en série grâce à `--test-concurrency=1`. N’ouvre pas deux lancements simultanés sur la même base. Les seules requêtes parallèles prévues sont celles des scénarios de concurrence.

Pour rejouer uniquement les six tests de concurrence dans le dossier backend, utilise la commande suivante depuis la racine.

```powershell
Push-Location backend
try {
    & .\node_modules\.bin\tsx.cmd --test --test-name-pattern=concurrence tests/purchase.test.ts
} finally {
    Pop-Location
}
```

Le fichier `backend/tests/purchase.test.ts` sélectionne `NODE_ENV=test`, vérifie la base connectée et crée un portefeuille neuf par cas. Il refuse d’écraser une clé d’essai existante. Le nettoyage est limité au portefeuille créé, à ses mouvements et aux clés réservées à la suite dans `matchy_wallet_test`. Les pannes sont injectées dans le processus de test. Pour forcer E11000, deux tests simulent uniquement une première lecture vide puis laissent MongoDB refuser réellement l’insertion du doublon. Aucune route de débogage n’est exposée.

## Dix questions d’entretien

1. **Pourquoi le frontend ne transmet-il pas le prix ?** Le client peut modifier ses requêtes. Le catalogue serveur détermine toujours le coût.
2. **Quand créer une clé ?** À la confirmation d’une nouvelle intention. La conserver lors d’une nouvelle tentative du même achat.
3. **Pourquoi rechercher la clé avant le solde ?** Le premier achat peut avoir épuisé le solde. Le client doit encore pouvoir récupérer son succès.
4. **Que faire si la même clé est utilisée pour une autre cible ?** Comparer les paramètres normalisés et renvoyer 409 sans remplacer le reçu.
5. **Pourquoi enregistrer les refus de solde ?** Pour éviter qu’une répétition automatique après recharge transforme un refus connu en débit inattendu.
6. **Pourquoi un index unique si la clé a déjà été recherchée ?** Les deux recherches peuvent avoir lieu avant la première insertion. L’index arbitre les insertions concurrentes.
7. **Pourquoi relire hors transaction après E11000 ?** La transaction perdante vient d’être annulée. La nouvelle lecture doit retrouver le document validé par l’autre requête.
8. **Que fait le code si l’écriture du reçu échoue ?** Le débit et le mouvement sont annulés avec la transaction. Un nouvel essai reste possible.
9. **Comment protéger un paiement en points ?** Cibler uniquement `balancePoints` dans le filtre et le débit, avec le prix en points du catalogue.
10. **Quelle preuve donner en entretien ?** Montrer deux réponses identiques, relire le portefeuille actuel puis compter les mouvements et les clés dans MongoDB.

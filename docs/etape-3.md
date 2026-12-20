# Étape 3 · MongoDB, transactions et démarrage fiable

L’objectif est de savoir répondre à deux questions. Quand l’API peut-elle accepter une requête ? Comment vérifier qu’un solde et son historique restent cohérents si une opération échoue ?

## Les 17 notions à expliquer en entretien

### 1. MongoDB

MongoDB est le serveur qui enregistre les données sous forme de documents BSON, un format proche du JSON qui accepte aussi des types comme les dates. Dans notre conteneur, `matchy_wallet_dev` conserve les données de développement et `matchy_wallet_test` sert aux expériences.

**بالتونسي** MongoDB هو السيرفر اللي يخزّن الداتا. فرّقنا بين قاعدة التطوير وقاعدة التجارب باش ما نبدّلوش الرصيد الحقيقي متاع المشروع وقت التست.

### 2. Collection

Une collection regroupe des documents dans une base. Ici `wallets` contient l’état des portefeuilles, `ledgers` les mouvements et `idempotencyKeys` les réponses à rejouer. Une collection peut exister tout en étant vide.

**بالتونسي** كلّ collection تجمع وثائق عندها نفس الدور. مثلاً في ledgers نلقاو الحركات الكل.

### 3. Document

Un document est un enregistrement. Au premier démarrage, les trois champs métier du document de notre utilisateur sont les suivants.

```json
{ "userId": "user-001", "balanceMillimes": 0, "balancePoints": 0 }
```

MongoDB et Mongoose ajoutent également `_id`, `createdAt` et `updatedAt`.

**بالتونسي** الوثيقة هاذي تمثّل محفظة وحدة. فيها شكون صاحبها وقدّاش عندو ملّيمات ونقاط.

### 4. Mongoose

Mongoose relie notre code TypeScript à MongoDB. Il permet de déclarer des schémas, valider des documents, créer des index et lancer des requêtes ou des transactions. Express s’occupe du HTTP.

**بالتونسي** Express يستقبل الطلب، وMongoose يخلّينا نحكيو مع قاعدة البيانات من الكود متاع Node.js.

### 5. Schema et Model

Le `Schema` décrit les champs et leurs contraintes. Le `Model` est l’objet créé à partir du schéma pour agir sur la collection. Dans `wallet.model.ts`, `walletSchema` décrit le document et `Wallet.findOneAndUpdate(...)` exécute une requête.

**بالتونسي** الـ Schema يحدّد شكل الداتا والقواعد. بالـ Model ننجمو نفتّشو ونزيدو ونبدّلو وثائق.

### 6. ObjectId

Un ObjectId est un identifiant BSON de 12 octets, affiché généralement sous la forme de 24 caractères hexadécimaux. Ici, `Wallet._id` identifie la **wallet**, tandis que `userId` identifie son propriétaire. Le champ `Ledger.walletId` conserve la valeur de `Wallet._id`. La référence Mongoose facilite la lecture mais ne crée pas de contrainte de clé étrangère.

**بالتونسي** معرّف المحفظة يختلف على معرّف المستخدم. الحركة تسجّل معرّف المحفظة باش نعرفو الرصيد هذا متاع شكون.

### 7. Pourquoi MongoDB pour ce projet ?

Les deux soldes tiennent dans un document. On pourra les mettre à jour ensemble et conditionner un débit au solde disponible. Quand on ajoute le mouvement dans une autre collection, la transaction protège l’ensemble.

**بالتونسي** الرصيدين موجودين في نفس الوثيقة. كي نبدّلو الرصيد ونزيدو حركة في collection أخرى، نربطو الزوز بtransaction وحدة.

### 8. Replica Set

Un Replica Set est un groupe de serveurs MongoDB avec un membre PRIMARY chargé des écritures. Notre groupe `rs0` a un seul membre, `mongodb:27017`. Cette configuration locale permet les transactions multi-documents. Avec un seul membre, une panne interrompt les écritures et aucune seconde copie ne prend le relais.

**بالتونسي** عنا عضو واحد في rs0. يخلّينا نجرّبو الـ transactions، أما كان يطيح ما عناش عضو آخر يشدّ بلاصتو.

### 9. Transaction ACID

| Propriété | Application au test de recharge |
|---|---|
| Atomicité | Le solde et le mouvement sont enregistrés ensemble ou tous deux annulés. |
| Cohérence | Le code et les contraintes maintiennent les règles métier. Le test vérifie que le solde final correspond au mouvement. |
| Isolation | Une autre lecture hors de la transaction ne voit pas les écritures encore non validées. Des écritures concurrentes peuvent entrer en conflit. |
| Durabilité | Les écritures validées selon les garanties configurées sont conservées. Le test D vérifie un redémarrage normal sur le même volume. |

**بالتونسي** العملية تتسجّل كاملة، القواعد تبقى صحيحة، الباقي ما يشوفوش خدمة ناقصة، والداتا اللي تثبّتت تبقى بعد redémarrage عادي.

### 10. Commit et rollback

Dans `mongoose.connection.transaction(...)`, une fonction terminée avec succès entraîne la validation, appelée commit. Si elle lève une erreur, le pilote annule les écritures de la transaction. C’est le rollback. Dans le test B, on ajoute 700 aux 5 000 millimes puis on écrit une seconde ligne avant de provoquer l’erreur. La relecture doit donner 5 000 et une seule ligne. Chaque écriture reçoit la même `session`.

**بالتونسي** الـ commit يثبّت التغييرات. الـ rollback يلغّي التغييرات متاع العملية هاذي برك. الـ 5000 اللي كانوا قبل يبقاو.

### 11. Index unique

L’index sur `wallets.userId` empêche deux portefeuilles pour le même utilisateur. Celui sur `idempotencyKeys.key` empêche deux documents pour la même clé. Deux requêtes peuvent faire `findOne()` au même moment et obtenir toutes les deux une réponse vide. Si elles tentent ensuite chacune une insertion, MongoDB refuse le doublon avec le code 11000. `unique: true` décrit un index et `Model.init()` attend sa création.

**بالتونسي** زوز طلبات ينجموا يلقاو نفس المفتاح مازال موش موجود. الـ index unique يخلّي إدخال واحد برك ينجح حتى لو وصلوا في نفس الوقت.

### 12. Idempotence

Si le réseau coupe après un achat, le navigateur peut renvoyer la même clé. On veut alors retrouver le même statut et le même corps JSON sans débiter une seconde fois. Le modèle prépare `request`, `statusCode` et `response`. La comparaison des paramètres et la transaction achat + mouvement + clé viendront à l’étape 5. Le test C vérifie uniquement le refus de la deuxième insertion.

**بالتونسي** كان خلّصت والإجابة ما وصلتش، نعاودو بنفس المفتاح باش ما تخلّصش مرتين. توا حضّرنا وين نخزّنو الإجابة. منطق الشراء بيدو يجي بعد.

### 13. Docker Compose

À la racine, `docker-compose.yml` décrit uniquement le service `mongodb`. L’image officielle est figée à `mongo:8.0.40`. La commande `mongod --replSet rs0 --bind_ip_all` rend MongoDB accessible sur le réseau du conteneur. Le contrôle de santé passe par `mongosh`.

1. `rs.status()` lit la configuration. Seule l’erreur 94, qui indique l’absence de configuration, justifie `rs.initiate(...)`.
2. L’initialisation attribue le nom `rs0` et déclare le membre Docker. Un redémarrage avec le volume existant conserve cette configuration.
3. `db.hello()` doit répondre avec `setName` égal à `rs0` et `isWritablePrimary` égal à `true`. Seul ce résultat retourne le code 0 au contrôle Docker.
4. `docker compose up -d --wait` attend cet état. L’intervalle entre tentatives ne garantit jamais à lui seul la disponibilité.

**بالتونسي** Compose يقرى الملف ويشغّل الكونتينر. أوّل مرّة يكوّن rs0. المرّات الأخرى يتثبّت اللي MongoDB ولى PRIMARY وينجم يقبل الكتابة.

### 14. Volume Docker

`mongo-data:/data/db` relie les fichiers de données au volume Docker `matchy-mini-wallet_mongo-data`. Réutiliser ce volume conserve la configuration et les documents quand le conteneur redémarre. Un volume ne remplace pas une sauvegarde. Aucun volume n’est à supprimer pendant ces exercices.

**بالتونسي** الـ volume يحافظ على الداتا حتى كي الكونتينر يعاود يخدم. خليه موجود باش تلقى نفس الرصيد.

### 15. Adresses, ports et URI

| Depuis | Adresse à utiliser |
|---|---|
| Windows, API locale et Compass | `127.0.0.1:27018` |
| Réseau Docker de Compose | `mongodb:27017` |
| MongoDB personnel sous Windows | `127.0.0.1:27017` reste hors du projet |

Le mapping `127.0.0.1:27018:27017` publie le port du conteneur uniquement sur la boucle locale Windows. Dans l’URI, le segment après le port indique le nom de la base. `replicaSet=rs0` désigne le groupe attendu. Depuis Windows, `directConnection=true` conserve l’adresse publiée, car le nom interne `mongodb` est résolu dans le réseau Docker. À l’étape 10, le backend en conteneur pourra utiliser `mongodb://mongodb:27017/matchy_wallet_dev?replicaSet=rs0`. Ce service local sans authentification est prévu pour le développement sur cette machine.

**بالتونسي** من Windows نستعملو 27018، وDocker يوصّلنا لـ 27017 داخل الكونتينر. 27017 متاع Windows بيدو فيه MongoDB الشخصي وما نمسّوهش.

### 16. Comment Express attend MongoDB

Dans `backend/src/config/database.ts`, suis les instructions de `connectDatabase()` dans l’ordre.

1. `dotenv/config` charge le fichier local. `NODE_ENV=test` sélectionne `MONGODB_TEST_URI`. Hors test, on lit `MONGODB_URI`. Une variable absente interrompt le démarrage.
2. En test, le contrôle d’adresse accepte uniquement l’instance locale du projet ou le nom du service Docker, avec le chemin exact de la base de test. Le script vérifie aussi `mongoose.connection.name` après connexion et avant toute suppression.
3. `mongoose.connect(uri, ...)` ouvre les connexions. Le délai de sélection limite l’attente si le service est absent. Le message d’échec ne reproduit pas la chaîne de connexion.
4. `isDatabaseReady()` renvoie un booléen. On vérifie d’abord que Mongoose est connecté puis on interroge réellement le serveur avec `hello`. Il doit signaler un PRIMARY de `rs0` qui accepte les écritures.
5. `Promise.all` attend la fin des trois appels à `init()`. Ces opérations indépendantes préparent les collections et les index avant le premier achat.
6. Dans `backend/src/server.ts`, `startServer()` attend ensuite `initializeWallet()`. C’est seulement après ces étapes que `app.listen` ouvre le port 4000. À l’arrêt, `server.close` laisse terminer les requêtes puis `disconnectDatabase()` ferme les connexions Mongoose.

Dans `backend/src/app.ts`, `GET /health` confirme que le serveur HTTP répond. La page de l’étape 2 utilise toujours cette route. `GET /ready` répond 200 avec `{"status":"ready"}` quand le PRIMARY est accessible, ou 503 avec `{"status":"unavailable"}` en cas de panne. Si MongoDB s’arrête après le démarrage de l’API, la pastille peut donc rester verte. Si MongoDB est absent au premier lancement, le serveur HTTP ne commence pas à écouter.

**بالتونسي** وقت نشغّلو السيرفر، نستناو الاتصال والـ index والمحفظة قبل ما نحلّو 4000. بعد، كان MongoDB يطيح، Express ينجم يبقى يجاوب على health. باش تعرف الداتا متوفّرة ولا لا، شوف ready.

### 17. Voir les collections dans MongoDB Compass

1. Ouvre Compass puis crée une nouvelle connexion. Utilise un nom reconnaissable comme « Matchy local 27018 ».
2. Colle `mongodb://127.0.0.1:27018/matchy_wallet_dev?replicaSet=rs0&directConnection=true` et clique sur **Connect**.
3. Dans `matchy_wallet_dev`, ouvre `wallets` puis **Documents**. Filtre avec `{ "userId": "user-001" }`. Tu dois voir un seul portefeuille. Pour l’étape 3, les soldes démarrent à zéro.
4. Dans **Indexes**, cherche `userId_1` avec la propriété unique. Sur `idempotencyKeys`, cherche `key_1`. Sur `ledgers`, repère `walletId_1_createdAt_-1__id_-1`.
5. Ouvre `matchy_wallet_test` dans la liste et rafraîchis-la après chaque phase du script. Les documents de démonstration disparaissent après la vérification finale. Tu peux consulter les deux bases sans écrire de données.

**بالتونسي** في Compass ركّز على 27018. افتح wallets وشوف user-001، وبعد امشي لـ Indexes. ما تبدّل حتى رصيد بيدك. التجربة الكل تصير في قاعدة التست.

## Lire les modèles et les opérations

### Portefeuille et initialisation

Dans `backend/src/models/wallet.model.ts`, les deux soldes utilisent les mêmes options. `required` exige une valeur, `default: 0` donne le solde initial, `min: 0` refuse les soldes négatifs lors de la validation et `Number.isSafeInteger` exclut les fractions et les entiers hors de la plage sûre. Pour ces soldes, le maximum exact accepté est 9 007 199 254 740 991. `trim` enlève les espaces aux extrémités de l’identifiant. `timestamps: true` gère les deux dates. `versionKey: false` évite le champ technique `__v`.

Dans `backend/src/services/wallet.service.ts`, `initializeWallet()` ne demande aucun paramètre. Elle retourne le document pour `USER_ID`, fixé à `user-001`.

| Instruction | Effet |
|---|---|
| `findOneAndUpdate` | Cherche le document et applique la modification dans une opération atomique. L’index unique protège aussi le cas de créations concurrentes. |
| `{ userId: USER_ID }` | Identifie le document. En cas d’insertion, MongoDB reprend cette égalité dans le nouveau document. |
| `upsert: true` | Permet de créer si la recherche n’a rien trouvé. |
| `$setOnInsert` | Définit les deux zéros et les dates uniquement en cas de création. Un portefeuille de 5 000 millimes reste à 5 000. |
| `timestamps: false` | Désactive la mise à jour automatique de la date pour cet appel seulement. Les dates initiales sont fournies dans `$setOnInsert`. |
| `returnDocument: "after"` | Renvoie le document existant ou celui qui vient d’être créé. |

Deux opérateurs complètent l’explication pour les étapes suivantes. `$inc` ajoute une valeur au nombre actuel, y compris une valeur négative. `$gte` signifie « supérieur ou égal ». Pour un futur débit de 2 000, le filtre contiendra `balanceMillimes: { $gte: 2000 }` et la modification `$inc: { balanceMillimes: -2000 }`. Avec 3 000 au départ, le premier débit laisse 1 000. Le second ne satisfait plus le filtre. Ce scénario d’achat reste à implémenter et à tester. Les validateurs Mongoose seuls ne contrôlent pas tous les `$inc`. Il faudra aussi protéger le plafond des crédits.

**بالتونسي** `upsert` معناها كان ما لقيناش المحفظة نعملوها. `$setOnInsert` يحطّ الصفر أوّل مرّة برك. `$gte` يتثبّت اللي الفلوس تكفي و`$inc` يزيد ولا ينقص. الشرط والتغيير يلزم يصيروا مع بعضهم في القاعدة.

### Historique

Dans `backend/src/models/ledger.model.ts`, `type` limite les mouvements à RECHARGE, CONVERSION et PURCHASE. `amount` exige un entier sûr non nul et signé. `currency` vaut millimes ou points et `balanceAfter` décrit le solde dans cette même monnaie. Une conversion de 2 000 millimes produit deux mouvements, −2 000 et +20. `actionCode` et `targetId` précisent un éventuel achat. L’index regroupe d’abord les lignes du portefeuille, puis trie les dates par ordre décroissant. `_id` stabilise l’ordre en cas d’égalité. Seule la date de création est générée.

### Clé d’idempotence

Dans `backend/src/models/idempotencyKey.model.ts`, `request` est un sous-document sans identifiant propre. Les listes `enum` limitent les codes d’action et les modes de paiement. Mongoose appelle `required()` avec le sous-document comme `this` pour tester la présence de la cible pour SUPER_CONNECT. `response` accepte des structures JSON différentes selon le résultat. `statusCode` conserve le code HTTP entier. Aucun index TTL n’efface l’historique ou les clés.

**بالتونسي** الـ ledger يحفظ كل حركة والرصيد بعدها. مفتاح الشراء يحفظ شنوّة طلبنا وشنوّة كانت الإجابة باش نرجعوها كيف ما هي.

## Reproduire les contrôles dans PowerShell

Depuis la racine, sur une nouvelle copie, crée le fichier local seulement s’il manque. Les commandes supposent les dépendances npm de l’étape 2 installées.

```powershell
if (-not (Test-Path backend/.env)) {
    Copy-Item backend/.env.example backend/.env
}
docker compose config
docker compose up -d --wait --wait-timeout 120
docker compose ps
docker compose exec -T mongodb mongosh --quiet --eval 'rs.status().members.map(m => [m.name,m.stateStr])'
docker compose exec -T mongodb mongosh --quiet --eval 'db.hello().isWritablePrimary'
npm.cmd --prefix backend run build
```

Si l’API n’est pas déjà lancée, exécute `npm.cmd --prefix backend run dev` dans son terminal. Pour la page, utilise `npm.cmd --prefix frontend run dev` dans un autre terminal. Dans un terminal libre à la racine, vérifie les réponses.

```powershell
Invoke-RestMethod http://localhost:4000/health
Invoke-RestMethod http://localhost:4000/ready
(Invoke-WebRequest -UseBasicParsing http://localhost:3000).StatusCode
docker compose exec -T mongodb mongosh matchy_wallet_dev --quiet --eval 'db.getCollectionNames()'
docker compose exec -T mongodb mongosh matchy_wallet_dev --quiet --eval 'db.wallets.find().toArray()'
docker compose exec -T mongodb mongosh matchy_wallet_dev --quiet --eval 'db.wallets.getIndexes()'
docker compose exec -T mongodb mongosh matchy_wallet_dev --quiet --eval 'db.ledgers.getIndexes()'
docker compose exec -T mongodb mongosh matchy_wallet_dev --quiet --eval 'db.idempotencyKeys.getIndexes()'
```

### Expérience A à E

`backend/package.json` expose la commande `check:db`. Elle utilise TSX et les assertions de Node dans `backend/tests/database.check.ts`. Ce script est indépendant de la future suite Jest. Il refuse la préparation si un portefeuille de test `user-001` existe déjà. Ne lance pas deux préparations en parallèle.

```powershell
npm.cmd --prefix backend run check:db -- prepare
```

Conserve l’identifiant de 24 caractères affiché. Si la préparation a réussi, poursuis depuis la même racine. Le redémarrage touche uniquement le MongoDB de Matchy+ et rend brièvement les deux bases du projet indisponibles.

```powershell
$testId = Read-Host 'Identifiant affiché par prepare'
docker compose restart mongodb
docker compose up -d --wait --wait-timeout 120 mongodb
npm.cmd --prefix backend run check:db -- verify $testId
```

En cas d’interruption entre les phases, conserve l’identifiant et reprends la vérification avec celui-ci. La commande `verify` exige le bon portefeuille, son solde, son mouvement et sa clé avant le nettoyage. Dans une transaction séparée, trois suppressions ciblées utilisent cet identifiant ou la clé dérivée de celui-ci. Le script vérifie ensuite leur absence et ferme Mongoose dans `finally`.

| Test | Observation lors de l’étape 3 |
|---|---|
| A · Commit | 5 000 millimes et une ligne de +5 000 après relecture. |
| B · Rollback | L’erreur après la seconde écriture annule les +700 et leur mouvement. Toujours 5 000 et une seule ligne. |
| C · Unicité | Refus de la seconde clé avec le code 11000. |
| E · Initialisation | Trois appels supplémentaires ont gardé le même identifiant et 5 000 millimes. |
| D · Persistance | Après deux redémarrages, le solde, la ligne, le statut et la réponse sont présents. Après nettoyage, les trois collections de test sont vides. |

Pour voir la différence entre disponibilité HTTP et disponibilité MongoDB, avec l’API déjà en marche, exécute le bloc suivant. La clause `finally` assure la relance même si un contrôle échoue.

```powershell
docker compose stop mongodb
try {
    curl.exe -i http://localhost:4000/health
    curl.exe -i http://localhost:4000/ready
} finally {
    docker compose up -d --wait --wait-timeout 120 mongodb
}
Invoke-RestMethod http://localhost:4000/ready
```

Pendant l’arrêt contrôlé, le résultat observé était 200 pour health et 503 pour ready. Après reconnexion du pilote, ready est revenu à 200. Si le pilote n’a pas encore redécouvert le PRIMARY, répète le dernier contrôle.

## Cinq questions d’entretien

1. **Pourquoi un Replica Set à un seul membre ?** Il permet les transactions entre collections en développement. La haute disponibilité nécessiterait d’autres membres.
2. **Pourquoi attendre les index avant de démarrer Express ?** Les requêtes ne doivent jamais arriver avant que MongoDB puisse refuser les doublons.
3. **Que se passe-t-il si l’enregistrement du mouvement échoue ?** Si les deux écritures utilisent la même session et que l’erreur remonte, la transaction annule aussi la modification du solde.
4. **Pourquoi la vérification du solde en JavaScript est-elle insuffisante ?** Une autre requête peut le dépenser entre lecture et débit. Le filtre conditionnel doit faire partie de la mise à jour MongoDB.
5. **Comment sais-tu que les données survivent à un redémarrage ?** J’ai relu le portefeuille de test avec le même identifiant, son solde non nul, son mouvement et sa clé après deux redémarrages du conteneur.

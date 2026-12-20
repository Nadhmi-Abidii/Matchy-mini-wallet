# Étape 2 · Comprendre le démarrage de Mini Wallet

Le but est de pouvoir expliquer comment une page affichée sur le port 3000 sait si un autre programme répond sur le port 4000. À cette étape, la route technique ne consulte aucune base de données.

## 1. Lire l’arborescence

Les mentions entre parenthèses décrivent le rôle de chaque élément. Les répertoires générés sont résumés. Les dossiers métier sont encore vides et Git ne les conserve pas tant qu’ils le restent.

```text
matchy-mini-wallet/
├── .git/                         (dépôt local indépendant)
├── .gitignore                    (exclusions communes)
├── docs/
│   └── etape-2.md                (cette fiche)
├── backend/
│   ├── .env.example              (port et origine autorisée)
│   ├── package.json              (scripts et dépendances de l’API)
│   ├── package-lock.json         (versions résolues par npm)
│   ├── tsconfig.json             (compilation des sources vers dist)
│   ├── src/
│   │   ├── app.ts                (Express, CORS, JSON et route technique)
│   │   ├── server.ts             (ouverture du port HTTP)
│   │   ├── config/               (future connexion MongoDB)
│   │   ├── controllers/          (futures requêtes et réponses HTTP)
│   │   ├── models/               (futurs schémas Mongoose)
│   │   ├── routes/               (futures URL métier)
│   │   ├── services/             (futures règles du portefeuille)
│   │   ├── middlewares/          (futur traitement commun des erreurs)
│   │   └── validations/          (futures règles de validation Zod)
│   ├── tests/                    (futurs scénarios Jest et Supertest)
│   ├── node_modules/             (paquets installés localement)
│   └── dist/                     (app.js et server.js générés par tsc)
└── frontend/
    ├── .env.example              (adresse publique de l’API)
    ├── package.json              (scripts et dépendances de la page)
    ├── package-lock.json         (versions résolues par npm)
    ├── tsconfig.json             (vérification du typage React et Next.js)
    ├── next.config.ts            (options de Next.js)
    ├── eslint.config.mjs         (règles de qualité du code)
    ├── postcss.config.mjs        (activation de Tailwind via PostCSS)
    ├── app/
    │   ├── layout.tsx            (langue, titre et structure HTML)
    │   ├── globals.css           (Tailwind, typographie et fond)
    │   └── page.tsx              (route / et vérification de l’API)
    ├── public/
    │   └── wallet.svg            (illustration locale, accessible sur /wallet.svg)
    ├── next-env.d.ts             (types générés par Next.js)
    ├── node_modules/             (paquets du frontend)
    └── .next/                    (compilation et cache de Next.js)
```

**بالتونسي** كلّ dossier عندو خدمة. في `backend` نلقاو السيرفر وفي `frontend` نلقاو الصفحة. كلّ واحد عندو المكتبات والأوامر متاعو. قبل ما تكتب أمر npm، شوف إنت في أنهي dossier.

## 2. Comprendre npm et TypeScript

Dans chaque application, `package.json` déclare les commandes dans `scripts`, les bibliothèques utilisées par l’application dans `dependencies` et les outils de développement dans `devDependencies`. La propriété `private` évite une publication accidentelle sur npm.

`package-lock.json` mémorise les versions précises des paquets directs et indirects. Sur une nouvelle machine, `npm.cmd ci` utilise ce fichier pour refaire l’installation dans chaque dossier. Il remplace le contenu de `node_modules` du dossier courant. Conserve les deux fichiers de verrouillage.

**بالتونسي** في `package.json` نحطّو شنوة يلزمنا، وفي `package-lock.json` نلقاو بالضبط أنهي نسخ تركّبت. هكّا اللي يجرّب المشروع ينجم يركّب نفس النسخ.

### Dépendances directes du backend

| Paquet | Utilité |
|---|---|
| `express` | Relie méthode HTTP, chemin et fonction de réponse. |
| `cors` | Ajoute les en-têtes qui indiquent au navigateur quelle origine peut lire la réponse. |
| `dotenv` | Charge un éventuel fichier local `.env` dans `process.env`. |
| `mongoose` | Servira à décrire les documents et à interroger MongoDB. |
| `zod` | Vérifiera les valeurs reçues à l’exécution. TypeScript seul ne contrôle pas le JSON reçu. |
| `tsx` | Exécute le TypeScript et redémarre le serveur après modification en mode watch. |
| `typescript` | Fournit le compilateur `tsc` qui vérifie les types et crée le JavaScript. |
| `jest` | Organisera et exécutera les scénarios de test. |
| `supertest` | Enverra des requêtes HTTP à l’application Express importée. |
| `ts-jest` | Transformera les tests TypeScript pour Jest. |
| `@types/node`, `@types/express`, `@types/cors` | Décrivent pour TypeScript les API de Node.js, Express et CORS. |
| `@types/jest`, `@types/supertest` | Décrivent les fonctions d’assertion de Jest et les requêtes de Supertest. |

### Dépendances directes du frontend

| Paquet | Utilité |
|---|---|
| `next` | Gère les routes par fichiers, le rendu initial et la compilation. |
| `react` | Fournit les composants, leur état et les effets. |
| `react-dom` | Relie React aux éléments HTML du navigateur. |
| `tailwindcss` | Fournit des classes comme `text-center` et `bg-white`. |
| `@tailwindcss/postcss` | Permet à PostCSS de générer les styles Tailwind pendant le build. |
| `eslint` | Analyse le code sans exécuter la page. |
| `eslint-config-next` | Ajoute les règles Next.js, React et TypeScript. |
| `typescript` | Vérifie notamment les paramètres des composants et les valeurs possibles de l’état. |
| `@types/node`, `@types/react`, `@types/react-dom` | Décrivent l’environnement Node, les composants et leur rendu HTML. |

`fetch`, `AbortSignal` et les minuteries existent dans les navigateurs modernes. Aucun paquet supplémentaire à installer pour ces fonctions.

### Pourquoi deux tsconfig.json ?

Côté API, `rootDir` désigne les sources dans `src`, `outDir` place le JavaScript dans `dist`. `target` précise le niveau de JavaScript produit. `module: Node16` choisit les règles de résolution des modules de Node. Le nom de cette option ne fixe pas la version installée de Node.js. `esModuleInterop` facilite les imports de bibliothèques CommonJS.

Côté page, `noEmit` laisse Next.js créer les fichiers exécutables. `jsx` permet le balisage React dans les fichiers TSX, `dom` fournit les types du navigateur et `moduleResolution: bundler` adapte les imports à l’outil de compilation. Les deux projets activent `strict` pour détecter davantage d’erreurs dans notre code et `skipLibCheck` pour éviter de revérifier les déclarations des bibliothèques.

## 3. Suivre le backend instruction par instruction

Lis d’abord `backend/src/app.ts`.

1. `import "dotenv/config"` charge les valeurs locales avant la lecture des variables. Les valeurs par défaut permettent un premier lancement sans copier les exemples.
2. `import express` et `import cors` rendent les fonctions des deux bibliothèques disponibles.
3. `express()` construit l’application. Elle connaît ses routes et ses middlewares.
4. `process.env.FRONTEND_URL || ...` choisit l’origine autorisée. Une origine est la combinaison du protocole, du nom d’hôte et du port.
5. `app.use(cors(...))` place le middleware CORS avant la route. Un middleware peut examiner la requête, préparer la réponse puis appeler le prochain traitement.
6. `app.use(express.json())` décode le corps des requêtes JSON. Notre GET n’a pas de corps. Ce middleware servira aux futurs POST.
7. `app.get("/health", ...)` sélectionne les requêtes GET sur ce chemin. Express fournit `_req` et `res`. Le préfixe souligné indique que le premier paramètre est inutilisé.
8. `res.json(...)` sérialise l’objet, fixe le type de contenu JSON et envoie la réponse avec le statut HTTP 200 par défaut.
9. `export default app` permet au serveur et aux futurs tests de réutiliser l’application.

Puis ouvre `backend/src/server.ts`.

1. L’import de `app` exécute sa configuration.
2. `Number(process.env.PORT || 4000)` convertit en nombre la valeur texte du port.
3. `app.listen(port, ...)` demande à Node d’écouter les connexions. Sa fonction de rappel affiche le message quand le port est ouvert.

**بالتونسي** في `app.ts` نحدّدو كيفاش السيرفر يجاوب كلّ طلب. في `server.ts` نحلّو الـ port باش الطلبات توصل. في التست ننجمو نستعملو `app` وحدها من غير ما نحجزو 4000.

## 4. Suivre la requête depuis le navigateur

`app/layout.tsx` fournit le document HTML en français. `children` reçoit la page correspondant à l’URL. L’App Router associe `app/page.tsx` à `/`. Next.js peut préparer le HTML initial, puis React le rend interactif dans le navigateur.

Lis `frontend/app/page.tsx` dans cet ordre.

1. `"use client"` autorise l’état du composant et les effets dans le navigateur.
2. `apiUrl` lit `NEXT_PUBLIC_API_URL`. Cette valeur est visible dans le code envoyé au navigateur. N’y place jamais de secret. Si elle change, redémarre le serveur de développement ou refais le build de production.
3. `Home()` retourne le JSX qui décrit la page.
4. `useState<boolean | null>(null)` donne la valeur courante et la fonction `setIsConnected` qui demande un nouvel affichage. `null` signifie « en attente », `true` signifie « réponse conforme », `false` signifie « vérification échouée ».
5. `useEffect(..., [])` lance la surveillance après l’affichage initial. En développement, React peut monter, nettoyer puis relancer l’effet pour contrôler son nettoyage.
6. `active` empêche une réponse tardive de mettre à jour une page déjà quittée.
7. `checkHealth()` est une fonction asynchrone sans paramètre. Elle actualise l’état. Elle ne renvoie aucune donnée métier.
8. `await fetch(...)` lance le GET vers le port 4000. `no-store` évite une ancienne réponse en cache. `AbortSignal.timeout(5000)` limite l’attente à cinq secondes.
9. `!response.ok` repère les statuts HTTP hors de la plage 200–299. L’instruction `throw` rejoint le traitement commun des erreurs.
10. `await response.json()` décode la réponse. Le test des deux champs vérifie qu’il s’agit bien de la réponse attendue.
11. `catch` bascule l’indicateur au rouge en cas d’échec. Le rouge peut aussi signaler une réponse inattendue ou un problème CORS.
12. Le premier appel est immédiat. `setInterval` répète la vérification toutes les dix secondes. Le nettoyage de l’effet arrête le minuteur et ignore les résultats tardifs.
13. Le JSX affiche une attente, une pastille verte ou une pastille rouge. Le texte donne la même information que la couleur. `role="status"` signale les changements aux technologies d’assistance.

**بالتونسي** `useState` يخلّي الصفحة تتفكّر حالة الاتصال. `useEffect` يبدأ المراقبة كي الصفحة تظهر. `fetch` يبعث الطلب، ووقت توصل الإجابة React يبدّل المؤشّر وحدو من غير ما تعاود تحلّ الصفحة.

### Où intervient CORS ?

Le navigateur charge la page depuis `http://localhost:3000`. Il envoie à l’API l’en-tête `Origin: http://localhost:3000`. Express répond avec `Access-Control-Allow-Origin: http://localhost:3000`. Le navigateur compare ces origines avant de laisser le JavaScript lire la réponse. Ce GET simple ne demande généralement pas de requête OPTIONS préalable.

`http://127.0.0.1:3000` est une autre origine. Utilise bien `localhost` dans le navigateur avec les valeurs actuelles. CORS ne remplace pas l’authentification et ne bloque pas un appel direct depuis PowerShell.

**بالتونسي** حتى لو الزوز يخدمو على نفس الحاسوب، 3000 و4000 يعطيو أصلين مختلفين. المتصفّح يتثبّت في الإجابة إذا عند الصفحة الحق تقراها. على خاطر هكّا طلب ينجم ينجح في PowerShell وتتمنع قرايتو في المتصفّح.

## 5. Commandes utilisées et leur rôle

Les commandes s’exécutent dans PowerShell. `npm.cmd` appelle npm via son lanceur Windows. Le terminal n’a pas besoin d’exécuter le script `npm.ps1`.

| Commande ou groupe de commandes | Rôle pendant l’étape |
|---|---|
| `Get-Location`, `Get-ChildItem -Force`, `Test-Path` | Vérifier le chemin exact, les fichiers cachés et la présence éventuelle d’un dépôt. |
| `node --version`, `npm.cmd --version` | Identifier les outils utilisés. |
| `git init --initial-branch=main .` | Créer le dépôt dans le dossier courant après vérification. Cette action se fait une seule fois. |
| `git rev-parse --show-toplevel`, `git -C frontend rev-parse --show-toplevel` et la variante pour backend | Vérifier que les trois dossiers partagent la même racine. |
| `git status --short --branch --untracked-files=all`, `git diff --cached --stat`, `git check-ignore` | Voir les fichiers, contrôler que rien n’est préparé pour un commit et tester les exclusions. |
| `docker desktop status`, `docker version` | Vérifier que Docker Desktop et son moteur Linux répondent. |
| `Get-NetTCPConnection`, `netstat -ano -p TCP` | Identifier les ports en écoute et leurs processus. |
| `New-Item -ItemType Directory` | Créer les dossiers qui recevront le code métier et les tests. |
| `npm.cmd install --no-fund` | Installer les paquets de chaque manifeste et créer les deux fichiers de verrouillage. Le paramètre masque les demandes de financement. |
| `npm.cmd config get cache`, `Get-Content -Tail`, `Select-String` | Repérer les journaux npm, suivre les téléchargements et examiner les avertissements. |
| `npm.cmd ls --depth=0` | Lister les versions installées au premier niveau. |
| `npm.cmd audit`, `npm.cmd audit --omit=dev` | Comparer le rapport complet et celui des dépendances de production. |
| `npm.cmd audit fix --no-fund` | Tenter les corrections compatibles côté backend, sans forcer de changement majeur. |
| `npm.cmd run build` | Compiler l’API avec `tsc`, ou préparer la page de production avec `next build`, selon le dossier courant. |
| `npm.cmd run lint` | Exécuter ESLint dans le frontend. |
| `node -e` | Exécuter des contrôles ponctuels, dont un appel Supertest à `app` pour vérifier le JSON, le statut et CORS. |
| `Start-Process` avec `npm.cmd run dev` | Laisser les serveurs de développement actifs en arrière-plan. Dans chaque application, `dev.log` reçoit la sortie et `dev-error.log` les avertissements et erreurs. Git ignore ces fichiers. |
| `Invoke-WebRequest -UseBasicParsing` | Lire le statut, les en-têtes et le contenu d’une réponse HTTP. |

Les fichiers ont été écrits directement pour éviter les exemples de démonstration et tout dépôt Git imbriqué. Next.js a généré `frontend/AGENTS.md` pour ses indications aux assistants de code et ajouté `allowJs` dans la configuration du frontend. Les composants du projet restent écrits en TypeScript. Le serveur de développement utilise `.next/dev` et les fichiers de production se trouvent dans `.next`.

**بالتونسي** `install` يركّب المكتبات، `build` يحضّر نسخة تنجم تخدمها، و`dev` يخلّي السيرفر يتبع التغييرات في الكود. `lint` يراجع الكود وينبّهك إذا فما مشاكل.

## 6. Refaire la démonstration

Si les serveurs tournent déjà, ouvre directement [Mini Wallet](http://localhost:3000) et [le diagnostic de l’API](http://localhost:4000/health). Pour les relancer après un arrêt, ouvre deux terminaux dans le dossier racine du projet.

Dans le premier terminal, démarre l’API.

```powershell
Set-Location .\backend
npm.cmd run dev
```

Dans le second, démarre Next.js.

```powershell
Set-Location .\frontend
npm.cmd run dev
```

La configuration par défaut suffit. Pour la personnaliser, copie manuellement `backend/.env.example` vers `backend/.env` et `frontend/.env.example` vers `frontend/.env.local` uniquement si ces fichiers n’existent pas déjà. Garde les adresses cohérentes et redémarre les processus après modification.

Pour vérifier la réponse depuis un autre terminal, exécute cette commande.

```powershell
Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:4000/health' -Headers @{ Origin = 'http://localhost:3000' }
```

Dans Chrome, ouvre les outils de développement avec F12 puis l’onglet Réseau. Filtre sur `health` et observe le statut 200. Si tu as lancé les deux serveurs dans tes terminaux, arrête seulement le backend avec Ctrl+C. La pastille doit passer au rouge lors de la prochaine vérification. Relance le backend et attends le retour du vert.

Pour le mode production local, après arrêt du serveur de développement correspondant, exécute `npm.cmd run build` puis `npm.cmd start` dans chaque application. Le backend exécute `node dist/server.js` et le frontend utilise `next start -p 3000`. Le contrôle visuel de cette étape a été effectué en mode développement.

**بالتونسي** افتح زوز terminaux من أصل المشروع، واحد للـ backend وواحد للـ frontend. كانهم يخدمو déjà، حلّ الصفحة برك. كي توقّف الـ backend وحدو، الصفحة تبقى محلولة والمؤشّر يولي أحمر. كي تعاود تشغّلو، يرجع أخضر وحدو.

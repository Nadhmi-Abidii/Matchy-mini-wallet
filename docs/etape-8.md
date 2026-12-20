# Étape 8 · Le tableau de bord Mini Wallet

**But** — Permettre à une personne de consulter ses soldes, de recharger le portefeuille simulé, de convertir des millimes et d’acheter des avantages. Les montants et le journal viennent de l’API.

[Capture sur ordinateur](dashboard-1366.png) · [Capture sur mobile](dashboard-375.png)

Les captures montrent des opérations temporaires effectuées sur une instance de test. Le portefeuille de développement garde ses propres soldes.

## 1. Lire le projet dans le bon ordre

**React** construit l’interface à partir de composants. Un composant est une fonction qui décrit une partie de l’écran en JSX. Quand son état change, React calcule le nouvel affichage.

**Next.js** organise l’application React, prépare le HTML, compile le projet et associe des fichiers aux adresses du site. Son **App Router** utilise le dossier `app`. Ici, `app/page.tsx` correspond à `/`. Le fichier `app/layout.tsx` entoure la page, définit la langue française et charge `globals.css`.

Le tableau de bord a besoin des événements de clic, du stockage de l’onglet et des états React. La directive `"use client"` au début de `page.tsx` délimite cette partie interactive. Ses composants importés partagent cette limite. Next.js peut déjà produire le HTML de chargement. React attache ensuite les événements dans le navigateur. C’est l’hydratation.

| Fichier sous `frontend/` | Responsabilité |
| --- | --- |
| `app/page.tsx` | Assemble la page et propose les boutons d’actualisation et de reprise. |
| `components/Header.tsx` | Affiche Matchy+, l’utilisateur et l’état du service. |
| `components/WalletSummary.tsx` | Affiche les deux soldes et l’équivalent en dinars. Les formes de chargement remplacent les chiffres pendant la première lecture. |
| `components/AmountForm.tsx` | Produit les deux formulaires. La propriété `kind` distingue recharge et conversion. Chaque instance a sa propre saisie. |
| `components/PurchaseSection.tsx` | Gère la monnaie, les tarifs affichés, le récapitulatif et la confirmation. |
| `components/ActionCard.tsx` | Présente un avantage et collecte la cible de SUPER CONNECT. |
| `components/TransactionHistory.tsx` | Filtre les mouvements et conserve l’ordre fourni par le serveur. |
| `components/Notification.tsx` | Annonce les résultats et permet de fermer le message. |
| `hooks/useWallet.ts` | Coordonne les lectures, les écritures et l’état des opérations. |
| `services/walletApi.ts` | Centralise les appels Fetch et la traduction des refus. |
| `services/pendingPurchase.ts` | Enregistre et relit une intention d’achat non résolue dans l’onglet. |
| `types/wallet.ts` | Décrit le portefeuille, les mouvements, les demandes, les reçus et les messages. |
| `utils/formatters.ts` | Formate les nombres, les dates, les dinars et les noms des actions. |
| `public/points.svg` | Illustration décorative des points. La valeur affichée reste du texte lisible. |

## 2. Suivre les données avec React

Les **props** sont les paramètres passés par le composant parent à un enfant. Par exemple, la page donne à `WalletSummary` un portefeuille et un indicateur de chargement. Elle donne aussi à `AmountForm` la fonction `submit`. L’enfant peut ainsi demander une opération au parent.

### Les trois outils React du projet

- `useState` conserve une valeur entre les rendus. Dans `const [input, setInput] = useState("")`, `input` contient la saisie actuelle et `setInput` demande un nouveau rendu.
- `useEffect` exécute un traitement après le rendu. Au montage, le tableau de bord lit les données, restaure l’achat éventuel et lance une vérification de disponibilité toutes les 15 secondes. La fonction de nettoyage arrête le minuteur. Le drapeau `active` permet d’ignorer une réponse arrivée après le démontage.
- `useRef` conserve une référence sans provoquer de rendu. `dialog.current` donne accès à la fenêtre de confirmation. `locked.current` bloque immédiatement un deuxième envoi. `retry.current` permet de placer le focus sur la reprise d’achat, même sur un écran court.

**Pourquoi deux protections contre le double clic ?** Le verrou bloque une seconde exécution entre deux rendus. L’état `busy` explique à l’utilisateur pourquoi le bouton est temporairement désactivé. Pour un achat, la clé et l’index unique du serveur protègent aussi contre la répétition d’une requête déjà partie.

### Lecture initiale, instruction par instruction

La lecture initiale passe par `readSnapshot` et `start` dans `hooks/useWallet.ts`.

1. `getWallet()` demande les deux soldes et `getLedger()` demande le journal.
2. `Promise.all` lance les lectures en parallèle. `await` suspend la fonction jusqu’à leur résolution, tout en laissant le navigateur répondre aux interactions.
3. Les résultats sont regroupés dans `{ wallet, ledger }`. Ils apparaissent ensemble à l’écran. Deux GET distincts ne garantissent toutefois pas une lecture atomique si un autre client écrit entre les deux.
4. En cas d’échec, `readSnapshot` renvoie `null`. Un tiret et un message d’indisponibilité évitent d’annoncer un faux solde nul.
5. `checkReadiness()` vérifie `GET /ready`. La valeur `null` indique une vérification en cours, `true` un service disponible et `false` une indisponibilité.
6. `setPending(restore())` récupère l’intention éventuelle. Rien n’est acheté automatiquement.
7. `setData` et `setReady` publient les résultats. `setBusy(null)` et `locked.current = false` libèrent les interactions. Le bouton **Actualiser** répète les lectures à la demande.

## 3. Formulaires et validation

Un champ contrôlé reçoit `value={input}`. À chaque frappe, `onChange` copie le nouveau texte dans l’état. Les boutons rapides et **Maximum** utilisent le même mécanisme.

Dans `AmountForm`, `validate` contrôle la saisie avant que `handleSubmit` envoie le formulaire.

1. La chaîne vide est refusée. Le contrôle des chiffres exclut notamment `-1`, `1.5`, `1,5` et `1e3`.
2. `Number(input)` convertit le texte. `Number.isSafeInteger` exige un entier représentable exactement. Le test `amount <= 0` écarte zéro.
3. Une recharge de 250 est admise. Pour une conversion, `amount % 1000` doit être nul. On compare ensuite la demande au solde.
4. `Math.floor(balance / 1000) * 1000` arrondit au millier inférieur. Avec 5 500 millimes, **Maximum** choisit 5 000, soit 50 points.
5. `event.preventDefault()` évite le rechargement du document lors de l’envoi. `setAttempted(true)` autorise l’affichage de l’erreur près du champ.
6. Si le montant est valide, `await submit({ kind, amount })` attend le traitement. Seul un succès vide la saisie.

Le navigateur calcule la prévisualisation immédiatement. Le serveur valide encore la demande et contrôle le vrai solde au moment de la transaction.

## 4. Comprendre les échanges HTTP

L’adresse de base vient de `NEXT_PUBLIC_API_URL` ou de `http://localhost:4000`. Cette valeur publique est intégrée au code du navigateur lors de la compilation. Elle ne doit contenir aucun secret.

| Fonction | Requête | Réponse utile |
| --- | --- | --- |
| `getWallet` | `GET /wallet` | `balanceMillimes` et `balancePoints` |
| `getLedger` | `GET /wallet/ledger` | Tableau de mouvements |
| `rechargeWallet` | `POST /wallet/recharge` avec `{"amountMillimes":250}` | Les deux soldes |
| `convertToPoints` | `POST /wallet/convert` avec `{"amountMillimes":3000}` | Les deux soldes |
| `purchaseAction` | `POST /actions/purchase` avec la clé dans l’en-tête | Reçu avec action, monnaie, montant et soldes de l’époque |
| `checkReadiness` | `GET /ready` | État du service, y compris MongoDB |

### Lire la fonction `request<T>`

1. `T` est le type de réponse attendu. `request<Wallet>` permet à TypeScript de repérer une faute comme `wallet.balanceCash`. Le typage seul ne vérifie pas le contenu JSON à l’exécution.
2. `fetch(base + path, ...)` assemble l’adresse. Un corps entraîne un POST. Sans corps, la fonction utilise GET.
3. `cache: "no-store"` demande une lecture fraîche. `AbortSignal.timeout(12000)` limite l’attente à douze secondes. Une expiration côté navigateur ne prouve pas l’annulation de l’écriture sur le serveur.
4. `Content-Type` annonce le JSON et `JSON.stringify` transforme l’objet en texte. Seul un achat reçoit `Idempotency-Key`.
5. `await response.json()` décode la réponse. Une réponse HTTP 409 peut résoudre la promesse Fetch. Il faut donc aussi lire `response.ok`.
6. Un refus explicite devient une erreur `Refusal` avec un message français. Les autres erreurs sont traitées avec prudence. Le navigateur ne montre ni trace technique ni détail interne.

Les interfaces dans `types/wallet.ts` reprennent les champs réels. `Payment` vaut `cash` ou `points` pour une demande. La monnaie d’un mouvement vaut `millimes` ou `points`. Cette distinction évite d’envoyer la mauvaise valeur à l’API.

## 5. De la confirmation au reçu

Le sélecteur modifie `payment`. Le prix visible est `offer[payment]`. Les prix du catalogue du navigateur servent à préparer le récapitulatif. Les tarifs appliqués restent ceux de `backend/src/config/actions.ts`.

| Action | Millimes | Points | Cible |
| --- | ---: | ---: | --- |
| BOOST | 2 000 | 20 | Aucune |
| UNLOCK | 3 000 | 30 | Aucune |
| SUPER CONNECT | 1 000 | 10 | `targetId` obligatoire |

### Lire `choose`, `open`, `confirm` puis `submit`

1. `choose` vérifie le solde affiché et utilise `trim()` pour refuser une cible composée d’espaces. L’objet conserve seulement l’action, la monnaie et, pour SUPER CONNECT, la cible.
2. `open` mémorise la demande et le prix d’affichage. `showModal()` ouvre la fenêtre native. Le récapitulatif soustrait le prix du solde de la monnaie sélectionnée.
3. **Annuler** et la touche Échap permettent de revenir sans achat avant l’envoi. Le bouton de confirmation est bloqué pendant la requête.
4. Dans `confirm`, `crypto.randomUUID()` crée une référence pour cette intention confirmée. Un simple rendu React ne crée aucune clé. Cette API requiert un contexte sécurisé, comme HTTPS ou localhost.
5. `submit` vérifie le verrou puis l’active. `remember(operation.intent)` sauvegarde la clé et la demande dans `sessionStorage` **avant** le départ de la requête.
6. `purchaseAction` transmet la clé dans l’en-tête et uniquement la demande dans le corps. Voici un paiement en points.

```json
{"actionCode":"SUPER_CONNECT","payWith":"points","targetId":"user-123"}
```

7. Au succès, `remember(null)` efface l’intention et `setPending(null)` retire la reprise. `readSnapshot()` relit les deux soldes et le journal. Le reçu d’origine pourrait contenir des soldes périmés.
8. Un refus explicite efface aussi la clé. L’interface relit les soldes, car un autre client a pu les modifier. Un refus de solde est mémorisé par le serveur. Après une recharge, une nouvelle confirmation doit donc générer une nouvelle clé.
9. Si la réponse se perd, `setPending(operation.intent)` garde les paramètres d’origine. **Réessayer le même achat** repasse directement cette intention à `submit`. Le bouton ne repasse jamais par `confirm`.
10. Le bloc `finally` libère les commandes, quelle que soit l’issue.

### Trois situations à savoir expliquer

| Situation | Réaction de l’interface |
| --- | --- |
| La réponse d’achat se perd après le débit | Conserver la clé et proposer le même achat. Bloquer les autres achats tant que celui-ci reste incertain. |
| L’achat réussit puis la lecture du journal ou du solde échoue | Annoncer le succès, retirer la clé et proposer **Actualiser les données**. Seuls des GET sont nécessaires. |
| Une recharge ou une conversion perd sa réponse | Avertir l’utilisateur et lui faire vérifier le journal. Ces opérations n’ont pas de clé de reprise et aucun renvoi automatique n’est effectué. |

La persistance de l’achat en attente est limitée à l’onglet. Si le stockage est bloqué, l’état React reste disponible pendant la vie de la page. Fermer l’onglet ou vider son stockage peut faire perdre cette possibilité de reprise. Consulter alors l’historique avant toute nouvelle intention.

**Cas observé dans Chrome** — Après 10 250 millimes, un BOOST de 2 000 a été débité, puis sa réponse a été volontairement interrompue. Le portefeuille est passé à 8 250. Après rechargement de la page et ajout de 1 500, il contenait 9 750 millimes. La reprise avec la même clé a bien laissé 9 750 à l’écran. Le journal ne contenait qu’un débit pour cet achat.

## 6. Historique, mise en page et accessibilité

Chaque mouvement possède un identifiant `id` stable utilisé comme clé React. `filter` sélectionne les lignes à afficher sans changer leur ordre. Une conversion de 8 000 millimes crée deux lignes distinctes, −8 000 millimes et +80 points. Chaque `balanceAfter` concerne uniquement la monnaie de sa ligne.

`Intl.NumberFormat("fr-FR")` groupe les milliers. Pour afficher les dinars, la partie entière est le quotient entier par 1 000. Le reste forme trois décimales. Ainsi 10 250 millimes donnent 10,250 TND. `Intl.DateTimeFormat` présente la date en français dans le fuseau du navigateur.

| Classe ou règle | Effet visible |
| --- | --- |
| `grid gap-5 md:grid-cols-2` | Une colonne sur téléphone, deux à partir de 768 px avec les réglages Tailwind utilisés. |
| `lg:grid-cols-3` | Aligne les trois avantages à partir de 1 024 px. |
| `flex items-center justify-between` | Aligne les éléments et répartit l’espace restant. |
| `min-w-0` et `wrap-anywhere` | Laissent les colonnes rétrécir et les longs identifiants revenir à la ligne. |
| `sr-only` | Préserve les intitulés destinés aux lecteurs d’écran sans les afficher visuellement. |
| `shell` et `panel` | Classes locales qui limitent la largeur à 1 120 px et partagent les styles des cartes. |
| `prefers-reduced-motion` | Désactive les animations et les transitions si cette préférence est active. |

Sur mobile, la grille CSS réorganise les cellules du tableau en lignes compactes. Le signe du montant distingue un crédit d’un débit même sans couleur. Les champs disposent de libellés, les erreurs sont associées aux champs et les notifications passent par `aria-live`. La fenêtre native garde la navigation clavier dans le dialogue pendant la confirmation.

## 7. Refaire les contrôles

Depuis la racine, `docker compose ps` permet de vérifier l’état de MongoDB. Dans deux terminaux distincts, démarrer les serveurs s’ils ne sont pas déjà actifs.

```powershell
cd backend
npm.cmd run dev
```

```powershell
cd frontend
npm.cmd run dev
```

Ouvrir [le tableau de bord](http://localhost:3000). Les lectures utilisent normalement l’API sur le port 4000. Pour les essais d’écriture, utiliser une instance distincte. Les captures de cette étape ont été réalisées avec le frontend sur 3100 et l’API sur 4100, reliée à `127.0.0.1:27018/matchy_wallet_test`. L’origine autorisée par l’API doit correspondre à celle du frontend. Ne pas lancer simultanément les suites backend sur cette même base de test.

Dans `frontend`, ces trois commandes vérifient la qualité du code, les types et la compilation.

```powershell
npm.cmd run lint
.\node_modules\.bin\tsc.cmd --noEmit
npm.cmd run build
```

Le contrôle dans Chrome a couvert l’historique vide, les saisies invalides, une recharge de 250, les montants rapides, le maximum convertible, les quatre achats illustrés, les filtres, le clavier, les doubles clics et les erreurs réseau provoquées. Les deux captures contiennent huit mouvements temporaires. Les largeurs contrôlées sont 375, 768, 1 366 et 1 920 px.

## 8. Dix questions d’entretien

1. **Que fait Next.js en plus de React ?** Il organise les routes, prépare le HTML et compile l’application.
2. **Pourquoi utiliser un composant client ?** La page écoute les clics, conserve des états et accède au stockage de l’onglet.
3. **Pourquoi partager le formulaire ?** Les saisies ont les mêmes contrôles de base. Chaque opération garde ses règles et son état.
4. **Quelle différence entre une prop et un état ?** Le parent fournit la prop. Le composant gère son état avec React.
5. **Pourquoi nettoyer le minuteur ?** Pour arrêter les requêtes de disponibilité quand on quitte la page.
6. **Que fait le verrou dans une référence ?** Il bloque immédiatement un deuxième envoi sans attendre le prochain rendu.
7. **Pourquoi contrôler `response.ok` ?** Fetch peut recevoir une réponse 409 sans lever d’exception réseau.
8. **Quand produire une nouvelle clé ?** À la confirmation d’une nouvelle intention. On garde l’ancienne pour reprendre la même demande incertaine.
9. **Pourquoi relire le portefeuille après achat ?** Un reçu rejoué décrit l’ancien solde. Une nouvelle lecture donne l’état actuel.
10. **Pourquoi conserver deux lignes de conversion ?** Les millimes sortent et les points entrent. Chaque monnaie a son propre solde après mouvement.

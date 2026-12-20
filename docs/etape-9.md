# Étape 9 · Vérifier le parcours du portefeuille

## Ce que l’on cherche à prouver

Un **test backend** envoie une requête à Express et vérifie son résultat. Par exemple, les tests avec Supertest contrôlent qu’un achat répété ne crée qu’un mouvement. Ils ne disent pas si le navigateur réutilise effectivement la clé.

Un **test d’intégration** vérifie que plusieurs parties travaillent ensemble. Le format du corps envoyé par le formulaire doit correspondre à ce que valide Express. La monnaie choisie dans l’interface correspond à `cash` ou `points` dans la demande. Le journal emploie `millimes` ou `points`.

Un **test utilisateur de bout en bout** va de l’action dans le navigateur au résultat visible. On saisit 10 000, on recharge et on convertit 4 000. La preuve ne se limite pas au message de succès. On vérifie 6 000 millimes, 40 points et trois mouvements à l’écran, puis on compare ces valeurs avec l’API et les documents MongoDB.

### Du navigateur à la base

1. Next.js sert la page. Dans Chrome, React transforme la saisie en une demande. Pour la conversion, le corps est `{"amountMillimes":4000}`.
2. Fetch envoie la requête HTTP à Express. Comme le site et l’API ont deux ports différents, le navigateur vérifie l’origine autorisée par CORS.
3. Le contrôleur valide les données. Le service calcule 40 points, débite les millimes et enregistre deux mouvements dans la même transaction MongoDB.
4. Après le succès, le navigateur relit `GET /wallet` et `GET /wallet/ledger`. Le journal est affiché du plus récent au plus ancien.
5. Le contrôle indépendant relit le portefeuille et les mouvements en base. Il compare les identifiants et les dates ISO de l’API à ceux de MongoDB, puis les libellés, les dates françaises, les montants signés et les soldes de chaque ligne à l’écran. En repartant de zéro dans l’ordre chronologique, les sommes de chaque monnaie doivent retrouver chaque `balanceAfter`.

### Pourquoi isoler les essais

Le test utilise les ports 3100 et 4100 et vérifie que la cible est `127.0.0.1:27018/matchy_wallet_test`, avec un PRIMARY dans `rs0`. Le site de test est compilé avec cette API. Une interception interdit au navigateur de test de joindre le port 4000. Le contrôle en lecture seule du site de développement est réalisé séparément.

Le lanceur temporaire vérifie que les collections sont disponibles avant de créer son propre portefeuille. En fin de scénario, il retire uniquement les reçus dont il a enregistré la clé, les mouvements de son portefeuille et ce portefeuille. Le conteneur MongoDB étant partagé, les pannes sont simulées à la frontière HTTP. Les volumes et le processus MongoDB restent actifs.

## Comprendre les incidents

**Une réponse absente laisse un doute.** Le serveur peut avoir validé l’achat juste avant l’interruption. Pour reproduire le cas, le test laisse le serveur terminer la requête, récupère la réponse, puis interrompt sa livraison au navigateur. Rejouer avec une nouvelle clé risquerait un second débit.

**Une clé décrit une intention.** À la confirmation, le navigateur enregistre dans `sessionStorage` la clé et les paramètres normalisés de l’achat. Le stockage est propre à l’origine et à l’onglet. Il survit au rechargement. Il ne garantit pas la reprise après fermeture de l’onglet ou si le navigateur bloque le stockage. Un reçu historique peut contenir un solde dépassé. Le tableau de bord doit donc relire le portefeuille.

**Un refus et une interruption se traitent différemment.** Un 409 de solde insuffisant est un refus définitif mémorisé. Après une recharge, un autre achat volontaire reçoit une nouvelle clé. Si l’achat est confirmé mais qu’une lecture échoue, on actualise uniquement les données. Recharge et conversion n’ont pas de clé de reprise. Leur répétition automatique est évitée.

**Deux onglets ont deux vues du même portefeuille.** Le premier peut dépenser des millimes pendant que le second affiche encore le solde précédent. La transaction et la condition sur le solde protègent la base. Le deuxième onglet doit accepter le refus du serveur et relire les valeurs. Les deux vues sont comparées après actualisation manuelle. Il n’y a pas de synchronisation en direct entre onglets.

## Résultats du 20 décembre 2026

[Ordinateur](etape-9-1366.png) · [Mobile](etape-9-375.png) · [Confirmation](etape-9-confirmation.png) · [Historique](etape-9-historique.png) · [Erreur de conversion](etape-9-erreur.png)

Les captures proviennent du portefeuille de test. Celles du tableau de bord ont été prises après les essais complémentaires de recharge, d’où les 21 250 millimes et les neuf mouvements. Chaque série indépendante démarrait sur un portefeuille de test neuf.

### Les dix étapes dans Chrome

Les deux colonnes numériques donnent dans l’ordre les millimes, les points et le nombre de mouvements. Les valeurs constatées ont été comparées aux réponses HTTP et à MongoDB.

| Étape | Attendu | Constaté | Résultat |
| --- | --- | --- | --- |
| 01 Ouverture | 0 / 0 / 0 | 0 / 0 / 0, service disponible et journal vide | Réussi |
| 02 Recharge de 10 000 au clavier | 10 000 / 0 / 1 | 10 000 / 0 / 1 | Réussi |
| 03 Conversion de 4 000 | 6 000 / 40 / 3 | 6 000 / 40 / 3, deux lignes de conversion | Réussi |
| 04 BOOST en millimes | 4 000 / 40 / 4 | 4 000 / 40 / 4 | Réussi |
| 05 UNLOCK en points | 4 000 / 10 / 5 | 4 000 / 10 / 5 | Réussi |
| 06 SUPER CONNECT en points | 4 000 / 0 / 6 | 4 000 / 0 / 6, cible `user-123` vérifiée en base | Réussi |
| 07 BOOST sans points | 4 000 / 0 / 6 | Refus local et 409 `insufficient_points` par API séparée, 4 000 / 0 / 6 | Réussi |
| 08 UNLOCK en millimes | 1 000 / 0 / 7 | 1 000 / 0 / 7 | Réussi |
| 09 Conversion de 2 000 | 1 000 / 0 / 7 | Refus local et 409 `insufficient_funds` par API séparée, 1 000 / 0 / 7 | Réussi |
| 10 Rechargement de la page | 1 000 / 0 / 7 | 1 000 / 0 / 7, mêmes lignes et mêmes dates | Réussi |

Le refus local n’envoie pas de POST. Au test 07, l’appel API distinct crée un reçu de refus avec sa propre clé sans créer de mouvement.

### Formulaires et journal

| Essai | Attendu | Constaté | Résultat |
| --- | --- | --- | --- |
| Deux formulaires, vide, −100, 0, 1.5, texte, 9 007 199 254 740 992, espaces seuls et nombre entouré d’espaces | Bloquer avant envoi | Message sous le champ, aucun POST de l’interface. Les appels directs renvoient 400 `invalid_amount` | Réussi |
| Conversion de 1 250 | Refuser le taux incomplet | Message de multiple de 1 000 et 400 `invalid_conversion_amount` par API | Réussi |
| Cible vide ou composée d’espaces | Refuser SUPER CONNECT | Message français et 400 `target_id_required` par API | Réussi |
| Recharge rapide | Remplir sans envoyer | 1 000, 5 000, 10 000 et 20 000 sélectionnés | Réussi |
| Recharge de 250 puis Maximum | Autoriser 250 et convertir par milliers | Solde 1 250, Maximum 1 000, aperçu 10 points | Réussi |
| Sélecteur de monnaie | Changer les prix | 20, 30 et 10 points, puis paiement en millimes disponible | Réussi |
| Filtres du journal | Séparer les types et garder les deux lignes de conversion | 3 recharges, 4 achats, 2 mouvements de conversion et 9 au total | Réussi |
| Historique long | Au moins 30 lignes correctement triées | 17 mouvements de parcours puis 15 recharges par API directe. Vérification des 32 lignes dans les deux onglets, puis 33 après la grande recharge | Réussi |

### Idempotence dans le navigateur

| Cas | Attendu | Observation | Résultat |
| --- | --- | --- | --- |
| A Clics rapides | Un seul achat | Trois clics, un POST, un débit de 2 000 et un mouvement | Réussi |
| B Réponse perdue après validation | Garder la demande et la clé | Un seul débit de 10 000 à 8 000, reçu retrouvé dans MongoDB | Réussi |
| C Rechargement après interruption | Restaurer sans renvoyer | Même clé et mêmes paramètres, bouton de reprise visible, aucun POST automatique | Réussi |
| D Deux achats volontaires | Deux clés et deux débits | Deux UUID distincts, 9 500 puis 7 500 puis 5 500 | Réussi |
| E Refus puis recharge | Refus mémorisé et nouvelle clé ensuite | Autre onglet ayant dépensé 3 000, refus 409 à 500, recharge de 2 000, nouvel achat accepté avec une autre clé, solde 500 | Réussi |
| F Réponse historique | Garder le solde actuel | Reçu initial identique à 8 000 après recharge de 1 500. L’interface conserve 9 500 et trois mouvements | Réussi |
| G Achat validé puis GET interrompu | Confirmer le succès sans nouvel achat | Message de réussite et bouton d’actualisation. Seulement trois GET, vers le portefeuille, le journal et la disponibilité. Solde 3 500 | Réussi |
| H Annuler ou Échap | Aucun achat | Aucun POST, retour au bouton et soldes inchangés | Réussi |
| I Autre action pendant une incertitude | Protéger la clé | Autres achats désactivés. Le changement de monnaie, la tentative de clic et l’actualisation conservent l’intention | Réussi |

### Deux onglets, pannes et reprise

Pour les opérations concurrentes, les deux requêtes ont été retenues dans le navigateur jusqu’à ce que les deux onglets aient demandé l’opération, puis libérées. L’ordre du gagnant n’est pas imposé.

| Essai | Attendu | Observation | Résultat |
| --- | --- | --- | --- |
| Recharge de 8 000 depuis le premier onglet | Récupérer le solde dans le second | 500 avant actualisation du second, puis 8 500 dans les deux | Réussi |
| Deux BOOST sur 8 500 | Les deux passent | 4 500, deux clés distinctes, deux lignes de plus | Réussi |
| BOOST et conversion simultanés sur 4 500 | Deux opérations valides | 500 millimes, 20 points, trois lignes de plus | Réussi |
| Deux BOOST sur 3 000 | Un seul débit | Un 200 et un 409, 1 000 millimes, 20 points et 17 mouvements identiques après actualisation | Réussi |
| API inaccessible simulée | Afficher l’indisponibilité | Connexions refusées, tirets et commandes sensibles désactivées. Retour à 6 000 après reconnexion | Réussi |
| MongoDB indisponible simulé | Ne montrer aucun faux zéro | 503 sur la sonde et 500 sur les lectures, valeurs retrouvées au retour du service | Réussi |
| Lecture lente | Pas de deuxième actualisation | Solde de 6 000 conservé, trois GET malgré une seconde tentative, commandes réactivées | Réussi |
| Réponse 400 d’Express | Afficher un message métier | Corps de conversion remplacé dans le test par 1 500, vrai 400 du serveur et message de multiple de 1 000 | Réussi |
| Erreur réseau sur recharge ou conversion | Aucun renvoi automatique | Un POST par essai et mêmes 6 000 millimes après lecture | Réussi |
| 500 simulé sur achat | Conserver la clé et attendre une action | Aucun débit avant reprise. Même demande réessayée explicitement, puis 4 000 et deux lignes | Réussi |
| Ancienne sonde 503 après vérification réussie | Garder le résultat récent | Le service reste disponible après réception de l’ancien 503 | Réussi |

### Interface, clavier et contrôles techniques

| Contrôle | Attendu | Résultat constaté |
| --- | --- | --- |
| Affichage | 375, 768, 1 366 et 1 920 px, sans défilement horizontal | Réussi dans Chrome, y compris avec 8 900 000 000 002 605 millimes et un journal de 33 mouvements. Les dates, signes et soldes restent associés à la bonne ligne. |
| Clavier | Saisir, confirmer, annuler et retrouver le focus | Recharge au clavier, Tab, Entrée et Échap testés. Contour visible de 3 px. Retour au bouton BOOST après fermeture du dialogue. |
| Cible de 505 caractères | Conserver l’accès aux boutons | Sur mobile, la hauteur du contenu du dialogue passe de 838 à 450 px. Texte défilant dans la zone de la cible et confirmation visible. |
| Contraste et boutons | Lisibilité sur les fonds principaux | Sur les onze couples de couleurs échantillonnés, rapports de 5,70 à 17,85 pour 1. Boutons principaux de 44 px de haut, choix rapides de 36 px. La zone de clic de Maximum dans `AmountForm.tsx` est passée de 20 à 28 px. |
| Notifications | Annonce accessible et champ en erreur identifiable | Texte visible dans la zone `aria-live`, erreurs françaises sous les champs et contrôle de `aria-invalid`. La restitution vocale n’a pas été écoutée. |
| Réseau et console | Appels utiles, pas d’exception React ni d’erreur CORS | Un GET par adresse au montage, en développement et dans le build. Console sans erreur lors du parcours nominal. Les refus et coupures provoqués figurent dans les traces des autres essais. |
| Backend | Compilation et suite complète | `npm.cmd --prefix backend run build` puis `npm.cmd --prefix backend test` réussis, 85 sur 85, aucun ignoré. |
| Frontend | Compilation, typage et analyse statique | `npm.cmd --prefix frontend run build`, `npm.cmd --prefix frontend run lint` et TypeScript sans émission réussis. |
| Nettoyage | Restaurer l’environnement habituel | Aucun portefeuille, mouvement ou reçu restant dans la base de test. Identifiant, dates, compteurs et soldes de développement inchangés. Ports temporaires 3100 et 4100 libérés. |

**Incidents de campagne.** Un premier essai du triple clic a dépassé l’attente de la notification. Sur une autre tentative, le serveur a validé l’achat mais la lecture suivante a expiré. Le message a confirmé l’achat et proposé d’actualiser. La répétition du parcours sur un portefeuille neuf a validé le débit unique et les lectures. Un démarrage temporaire trop lent et un paramètre incorrect dans la simulation du 500 ont également nécessité une relance. Le délai réseau du projet est resté inchangé.

**Limites.** Les essais utilisent Chrome sur Windows avec plusieurs tailles de fenêtre. Aucun appareil physique, autre moteur de navigateur ou lecteur d’écran vocal n’a été utilisé. L’arrêt réel du serveur MongoDB partagé et l’élection d’un nouveau PRIMARY n’ont pas été provoqués. Les observations sur le contraste portent sur un échantillon de styles. Elles ne constituent pas un audit complet d’accessibilité.

## Ce qui a changé dans l’application

- **Lectures initiales en double.** En développement, React exécute un cycle supplémentaire de montage et de nettoyage. Avant correction, Chrome envoyait deux GET pour chacune des trois adresses. Dans `useWallet.ts`, le démarrage est désormais planifié au prochain tour de la boucle d’événements. Le nettoyage annule le démarrage du montage abandonné.
- **Disponibilité périmée.** Une sonde périodique lente pouvait annoncer une indisponibilité après une vérification manuelle réussie. Le compteur `readinessVersion` écarte la réponse d’une ancienne sonde. Le verrou existant sérialise les actualisations et écritures de l’onglet.
- **Focus après confirmation.** Quand le dialogue se fermait, le bouton d’achat était encore désactivé. Chrome rendait le focus au document. Dans `PurchaseSection.tsx`, la fermeture intervient après le rendu qui réactive les boutons.
- **Profil très long.** Avec un identifiant de 505 caractères sur un écran de 375 × 812, la zone du dialogue dépassait la hauteur disponible. Le texte de la cible peut maintenant défiler dans sa propre zone. Les commandes restent visibles.

### Rejouer les régressions ciblées

Depuis la racine, cette commande teste le site de développement actif sur le port 3000 avec sa configuration habituelle.

```powershell
python -X utf8 tests/regression_dashboard.py
```

Ce script utilise Chrome et Playwright Python déjà présents sur la machine. Son exécution a réussi. Il remplace les réponses API dans le navigateur pour isoler les quatre régressions. Il ne modifie aucune base. La campagne avec Express et MongoDB a été exécutée séparément avec des scripts temporaires.

## Dix questions d’entretien

1. **Pourquoi tester aussi dans le navigateur ?** Il faut vérifier la saisie, les clics, l’envoi HTTP et le résultat visible.
2. **Pourquoi comparer avec MongoDB ?** Un bon message à l’écran ne prouve pas qu’un seul débit a été enregistré.
3. **Pourquoi un Replica Set ?** MongoDB l’utilise ici pour valider ensemble les écritures d’une transaction.
4. **Comment vérifier une conversion ?** Retrouver le débit en millimes et le crédit en points, avec le bon solde après chaque mouvement.
5. **Pourquoi garder la clé avant l’envoi ?** Une réponse peut se perdre alors que le débit a déjà eu lieu.
6. **Que conserve le rechargement de page ?** La clé et la demande enregistrées dans le stockage de l’onglet.
7. **Quand changer de clé ?** Lorsqu’on confirme un nouvel achat volontaire.
8. **Pourquoi relire le solde après un rejeu ?** Le reçu historique décrit le passé, et une recharge a pu intervenir.
9. **Deux onglets peuvent-ils voir des soldes différents ?** Oui, jusqu’à la prochaine lecture. Le serveur contrôle le débit réel.
10. **Comment éviter qu’une vieille réponse écrase la nouvelle ?** Comparer sa version à la dernière vérification lancée et ignorer les versions dépassées.

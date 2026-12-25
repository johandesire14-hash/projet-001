# Conception comptable multidevise Afhub — Version corrigée

**Date :** 23 décembre 2026  
**Nature :** vérification documentaire indépendante  
**Périmètre :** scénario EUR → XAF → EUR et scénarios associés  
**Mode :** lecture seule

## Conclusion corrigée

Trois écritures du document précédent devaient être inversées ou précisées.

1. Quand l’argent arrive dans le wallet SASPay, le wallet est débité dans la comptabilité de la trésorerie disponible d’Afhub : le compte de trésorerie est **débité** et le compte de transit ou de fonds à répartir est **crédité**.
2. Quand les fonds passent de l’attente au disponible, le compte « créateur en attente » est **débité** et le compte « créateur disponible » est **crédité**.
3. Quand un payout est confirmé, la dette envers le créateur est **débitée** et la trésorerie est **créditée**. La trésorerie diminue ; la dette diminue aussi.

La simulation corrigée aboutit à **25,35 EUR** reçus par le créateur, avec les hypothèses imposées. Ce montant est uniquement illustratif. Aucun pourcentage ou frais simulé ici ne constitue un tarif réel.

## 1. Règles générales vérifiées

Le prix original reste **29 EUR** dans l’offre et dans la commande. Le montant converti XAF ne remplace jamais ce prix.

La devise choisie par l’acheteur détermine le montant du checkout. Le serveur doit figer ce montant et l’envoyer tel quel au prestataire.

Le taux du checkout et le taux de règlement sont deux snapshots différents. Le premier sert au prix payé. Le second sert à transformer la créance du créateur après confirmation et disponibilité des fonds.

Une conversion d’affichage ne produit aucune écriture financière. Elle devient comptable uniquement lorsqu’un paiement réel ou une opération de trésorerie confirmée existe.

Le solde comptable exprime les droits et obligations d’Afhub. La trésorerie réellement disponible exprime l’argent effectivement présent sur le wallet ou le compte externe. Ces deux soldes doivent être rapprochés, mais ils ne sont pas interchangeables.

Un retrait est réussi uniquement après confirmation SASPay. Une demande créée dans l’interface ou un statut local `processing` ne constitue pas une sortie de trésorerie.

En cas d’échec ou d’annulation avant le débit fournisseur, la réservation est libérée par une écriture inverse. En cas de frais réellement prélevés malgré l’échec, ces frais sont enregistrés séparément.

XAF et XOF restent des devises et des trésoreries distinctes. Elles ne sont jamais agrégées dans un même compte sans conversion explicite.

## 2. Schéma corrigé de circulation de l’argent

```text
Prix original de l’offre : 29 EUR
             │
             │ quote serveur EUR/XAF
             ▼
Prix de paiement figé : 19 023 XAF
             │
             │ payin SASPay
             ▼
Confirmation fournisseur : PENDING → SUCCESS
             │
             │ argent reçu dans le wallet marchand XAF
             ▼
Trésorerie SASPay XAF
             │
             ├── frais SASPay : 476 XAF
             ├── revenu Afhub : 1 902 XAF
             └── dette envers créateur : 16 645 XAF
                                  │
                                  ▼
                         créateur en attente XAF
                                  │ fin de compensation
                                  ▼
                         créateur disponible XAF
                                  │ conversion confirmée
                                  ▼
                         créateur disponible EUR : 25,35 EUR
                                  │ réservation retrait
                                  ▼
                         créateur réservé EUR
                                  │ payout SASPay confirmé
                                  ▼
                         créateur versé EUR
                         et trésorerie EUR diminuée
```

La confirmation du paiement et l’arrivée effective dans le wallet peuvent être deux événements distincts. Si SASPay ne fournit pas de settlement séparé, Afhub doit documenter la règle qui autorise le passage en trésorerie rapprochée.

## 3. Simulation recalculée

### Hypothèses imposées

| Élément | Valeur | Nature |
|---|---:|---|
| Prix original | 29 EUR | Hypothèse du scénario |
| Paiement | 19 023 XAF | Hypothèse du scénario |
| Frais SASPay | 476 XAF | Simulation uniquement |
| Commission Afhub | 1 902 XAF | Simulation uniquement |
| Part créateur | 16 645 XAF | Hypothèse vérifiée par différence |
| Taux de règlement | 650 XAF pour 1 EUR | Simulation uniquement |
| Frais de conversion | 1 % | Simulation uniquement |

Le contrôle de la répartition donne :

```text
476 XAF + 1 902 XAF + 16 645 XAF = 19 023 XAF
```

Le montant créateur avant conversion est donc cohérent.

La conversion de la part créateur donne :

```text
16 645 XAF / 650 = 25,6076923077 EUR
```

Pour une comptabilité à deux décimales, le montant brut converti est arrondi à **25,61 EUR** selon la règle de la simulation.

Le frais de conversion est :

```text
25,61 EUR × 1 % = 0,2561 EUR
```

Arrondi à deux décimales : **0,26 EUR**.

Le montant net après conversion est :

```text
25,61 EUR - 0,26 EUR = 25,35 EUR
```

Contrôle final :

```text
16 645 XAF → 25,61 EUR brut → 0,26 EUR de frais → 25,35 EUR net
```

La conversion utilise un taux de règlement de simulation. Elle ne réutilise pas automatiquement le taux du checkout. Les taux réels, les frais et la règle d’arrondi doivent venir d’une configuration métier et des informations réellement retournées par le fournisseur.

## 4. Tableau complet des écritures corrigées

Les comptes sont des comptes logiques. Chaque ligne monétaire est dans une seule devise. Chaque opération est équilibrée dans sa devise ; les conversions utilisent deux lots liés par un même identifiant.

### 4.1 Paiement, frais, commission et attente

| N° | Événement | Débit | Crédit | Montant | Statut | Identifiant |
|---:|---|---|---|---:|---|---|
| 1 | Paiement initié | Aucun compte monétaire | Aucun compte monétaire | 0 | `PAYMENT_PENDING` | `payment_attempt_id` |
| 2 | Paiement confirmé, montant reçu du fournisseur | `Payin à recevoir XAF` | `Fonds à répartir XAF` | 19 023 XAF | `PAYMENT_CONFIRMED` | `saspay_transaction_id` |
| 3 | Argent arrivé dans le wallet SASPay | `Trésorerie wallet SASPay XAF` | `Payin à recevoir XAF` | 19 023 XAF | `CASH_RECEIVED` | `saspay_transaction_id` ou `settlement_id` |
| 4 | Frais SASPay prélevés | `Charge frais SASPay XAF` | `Trésorerie wallet SASPay XAF` | 476 XAF | `PROVIDER_FEE_POSTED` | `saspay_transaction_id` |
| 5 | Commission Afhub affectée | `Fonds à répartir XAF` | `Revenu commission Afhub XAF` | 1 902 XAF | `COMMISSION_POSTED` | `sale_id` |
| 6 | Dette créateur créée | `Fonds à répartir XAF` | `Dette créateur en attente XAF` | 16 645 XAF | `CREATOR_PENDING` | `sale_id` |

#### Vérification de l’étape 3

L’argent est une entrée de trésorerie. Le compte `Trésorerie wallet SASPay XAF` est donc débité de 19 023 XAF. Le compte `Payin à recevoir XAF` est crédité du même montant pour solder le transit.

L’écriture précédente qui créditait la trésorerie lors de la réception était inversée. Elle aurait fait diminuer artificiellement la trésorerie au moment où l’argent entrait.

#### Vérification de l’étape 5

La commission Afhub est une répartition interne des fonds à répartir. Le débit de `Fonds à répartir XAF` et le crédit de `Revenu commission Afhub XAF` sont équilibrés. Il ne s’agit pas d’un nouvel encaissement.

#### Vérification de l’étape 6

Le créateur possède une créance de 16 645 XAF. Cette dette est un passif d’Afhub, donc son augmentation est créditée. La commission et la dette créateur répartissent bien les 19 023 XAF :

```text
1 902 XAF + 16 645 XAF = 18 547 XAF
```

Les 476 XAF de frais avaient déjà quitté la trésorerie à l’étape 4. Le flux global est donc :

```text
19 023 XAF encaissés - 476 XAF de frais = 18 547 XAF répartissables
18 547 XAF = 1 902 XAF de commission + 16 645 XAF de dette créateur
```

### 4.2 Passage de l’attente au disponible

| N° | Événement | Débit | Crédit | Montant | Statut | Identifiant |
|---:|---|---|---|---:|---|---|
| 7 | Fin de compensation et contrôles terminés | `Dette créateur en attente XAF` | `Dette créateur disponible XAF` | 16 645 XAF | `FUNDS_AVAILABLE` | `availability_id` |

#### Vérification de l’étape 7

Le compte « créateur en attente » diminue : il est débité. Le compte « créateur disponible » augmente : il est crédité.

L’écriture précédente présentait le sens inverse. Elle aurait augmenté simultanément l’attente et le disponible au lieu de déplacer la dette entre deux sous-comptes.

Cette écriture ne crée pas d’argent. Elle reclasse une dette existante. Le total dû au créateur reste 16 645 XAF.

### 4.3 Conversion de règlement XAF vers EUR

La conversion doit être présentée en deux devises séparées. Il ne faut pas additionner 16 645 XAF et 25,61 EUR pour prétendre qu’un seul lot est équilibré.

#### Lot XAF sortant

| N° | Événement | Débit | Crédit | Montant | Statut | Identifiant |
|---:|---|---|---|---:|---|---|
| 8a | XAF remis pour conversion | `Dette créateur disponible XAF` | `Compte de change à livrer XAF` | 16 645 XAF | `CONVERSION_XAF_OUT` | `conversion_id` |

Le lot XAF est équilibré : le passif créateur XAF diminue et le compte de change XAF reçoit la contrepartie comptable.

#### Lot EUR entrant et frais

| N° | Événement | Débit | Crédit | Montant | Statut | Identifiant |
|---:|---|---|---|---:|---|---|
| 8b | EUR reçus de la conversion | `Compte de change reçu EUR` | `Dette créateur disponible EUR` | 25,61 EUR | `CONVERSION_EUR_IN` | `conversion_id` |
| 8c | Frais de conversion | `Charge de conversion EUR` | `Dette créateur disponible EUR` | 0,26 EUR | `CONVERSION_FEE` | `conversion_id` |

Le crédit de la dette créateur en EUR est de 25,61 EUR à l’étape 8b, puis de 0,26 EUR à l’étape 8c. Le montant net dû est donc 25,35 EUR.

Si les frais de conversion sont prélevés directement sur la trésorerie EUR plutôt que sur le montant dû au créateur, l’écriture doit être modifiée pour créditer `Trésorerie wallet EUR` de 0,26 EUR. Le modèle doit suivre le flux réel du fournisseur. La simulation retient ici des frais déduits du montant créateur.

Le résultat de conversion est lié par `conversion_id`, le taux 650 XAF/EUR, la date, la source, la précision et la règle d’arrondi. L’équilibre numérique s’effectue séparément en XAF et en EUR.

### 4.4 Réservation, retrait et versement

| N° | Événement | Débit | Crédit | Montant | Statut | Identifiant |
|---:|---|---|---|---:|---|---|
| 9 | Retrait demandé et réservé | `Dette créateur disponible EUR` | `Dette créateur réservée EUR` | 25,35 EUR | `WITHDRAWAL_RESERVED` | `withdrawal_id` |
| 10 | Payout envoyé, encore en attente | Aucun mouvement de trésorerie définitif | Aucun mouvement définitif | 25,35 EUR | `PAYOUT_PENDING` | `payout_id` |
| 11 | Payout confirmé par SASPay | `Dette créateur réservée EUR` | `Trésorerie wallet SASPay EUR` | 25,35 EUR | `PAYOUT_SUCCESS` | `payout_id` |

#### Vérification de l’étape 11

Un payout réussi est une sortie de trésorerie. La trésorerie EUR est donc créditée de 25,35 EUR. La dette envers le créateur diminue. Elle est donc débitée de 25,35 EUR.

L’écriture précédente créditait la dette créateur lors du paiement. Ce sens était incorrect : il aurait augmenté une dette déjà réglée et n’aurait pas fait sortir correctement la trésorerie.

Le compte `Trésorerie wallet SASPay EUR` ne doit être utilisé que si le wallet EUR est réellement débité. Si SASPay débite un autre wallet ou un compte de transit, le crédit doit porter sur le compte effectivement sorti, avec une étape de transit séparée.

## 5. Retraits réussis, échoués et annulés

### Retrait réussi

La séquence est :

```text
Disponible EUR → Réservé EUR → Payout pending → Payout success
```

La réservation est créée dans une transaction serveur qui vérifie le montant disponible et la devise. Le succès final exige la confirmation SASPay. L’interface ne doit pas afficher « versé » avant cette confirmation.

### Retrait échoué avant débit

Si SASPay retourne `FAILED` sans avoir débité le wallet :

| Débit | Crédit | Montant |
|---|---|---:|
| `Dette créateur réservée EUR` | `Dette créateur disponible EUR` | 25,35 EUR |

La réservation est libérée. Aucun mouvement de trésorerie n’est enregistré parce qu’aucun argent n’est sorti.

Si SASPay a prélevé des frais malgré l’échec, ces frais constituent une opération distincte. Ils ne doivent pas être absorbés silencieusement dans le montant créateur.

### Retrait annulé

Une annulation avant appel fournisseur libère directement la réservation par l’écriture inverse. Une annulation après appel fournisseur dépend de la réponse SASPay. Afhub ne doit pas créditer le disponible tant que le fournisseur n’a pas confirmé que l’argent n’est pas sorti ou qu’il a été retourné.

### Retrait bloqué

Un wallet gelé, une liquidité insuffisante ou une route indisponible laisse la demande dans un état explicite. Les documents SASPay mentionnent notamment `wallet_frozen` et `no_route_available` [3]. Le montant demeure réservé tant que la politique de reprise ou d’annulation n’a pas été exécutée.

## 6. Remboursements et corrections

### Remboursement avant disponibilité

Pour un remboursement total de la vente avant le passage en disponible, Afhub doit annuler la dette créateur en attente et la commission à hauteur du montant concerné. Le fournisseur doit confirmer le remboursement payin.

Exemple de correction de la part créateur :

| Débit | Crédit | Montant |
|---|---|---:|
| `Dette créateur en attente XAF` | `Compte remboursement à payer XAF` | 16 645 XAF |

La commission Afhub de 1 902 XAF doit être reprise par une écriture inverse vers le compte de remboursement ou de charge approprié. Le frais SASPay déjà consommé doit suivre la politique contractuelle du fournisseur.

### Remboursement après disponibilité

Le débit porte sur `Dette créateur disponible XAF`, sauf si le montant a déjà été converti ou versé. Dans ce dernier cas, Afhub doit créer une créance ou un compte de recouvrement envers le créateur au lieu de diminuer un solde qui n’existe plus.

### Correction comptable

Une correction ne modifie ni ne supprime l’écriture originale. Elle crée une écriture inverse avec :

- `reversal_of_entry_id` ;
- la raison ;
- l’acteur ou le processus serveur ;
- la date ;
- l’identifiant de la transaction d’origine ;
- un nouveau lot équilibré.

## 7. Vérification des cinq scénarios

| Scénario | Écriture de paiement | Conversion de règlement | Écriture de payout | Condition de règlement |
|---|---|---|---|---|
| A. EUR → XAF → EUR | Trésorerie XAF débitée, transit XAF crédité | Lot XAF sortant et lot EUR entrant liés | Dette EUR débitée, trésorerie EUR créditée | Conversion et wallet EUR confirmés |
| B. EUR → XOF → EUR | Trésorerie XOF débitée, transit XOF crédité | Lot XOF sortant et lot EUR entrant liés | Dette EUR débitée, trésorerie EUR créditée | Wallet XOF du pays, conversion EUR et payout autorisés |
| C. EUR → XAF → XAF | Trésorerie XAF débitée, transit XAF crédité | Aucune conversion de règlement | Dette XAF débitée, trésorerie XAF créditée | Pays et réseau XAF compatibles |
| D. USD → EUR → USD | Trésorerie EUR débitée, transit EUR crédité | Lot EUR sortant et lot USD entrant liés | Dette USD débitée, trésorerie USD créditée | Couples EUR/USD et payout autorisés |
| E. EUR → XAF → autre devise | Trésorerie XAF débitée, transit XAF crédité | Conversion directe ou deux lots successifs, jamais implicites | Dette devise cible débitée, trésorerie cible créditée | Route de conversion, liquidité et payout confirmés |

### A. EUR → XAF → EUR

Le checkout convertit 29 EUR en 19 023 XAF selon le taux figé de la quote. Le paiement est comptabilisé en XAF. Après frais et commission, la dette est de 16 645 XAF. La conversion vers EUR utilise le taux de règlement 650 XAF/EUR. Le net simulé est 25,35 EUR.

Il ne faut pas comptabiliser le créateur en EUR avant la confirmation de la conversion. Une estimation EUR peut être affichée comme information, mais elle ne crée pas de dette EUR.

### B. EUR → XOF → EUR

Le principe est identique, mais tous les comptes de paiement et de trésorerie intermédiaire sont XOF. Une conversion XOF/EUR possède son propre taux, sa propre date et son propre `conversion_id`.

Un wallet XOF d’un pays ne couvre pas automatiquement le payout XOF d’un autre pays. SASPay documente des wallets par pays et impose la cohérence pays/devise pour les payouts [2] [5].

### C. EUR → XAF → XAF

Après le paiement XAF, la dette créateur reste XAF. Il n’y a aucune écriture de change. Le payout débite la dette disponible ou réservée XAF et crédite la trésorerie wallet XAF lors de la confirmation.

Le risque principal est géographique : le pays, le réseau et la devise doivent être compatibles avec la route SASPay. La devise seule ne suffit pas.

### D. USD → EUR → USD

Le paiement est enregistré en EUR. Le créateur reste payable en EUR jusqu’à la conversion confirmée EUR/USD. Le taux de règlement USD peut différer du taux de checkout USD/EUR.

Les couples USD/EUR, les frais et le payout USD ne sont pas confirmés pour le compte Afhub dans les éléments audités. Ce scénario doit donc rester conditionnel à une confirmation SASPay ou à un service de change autorisé.

### E. EUR → XAF → une autre devise

Le paiement est enregistré en XAF. La devise cible doit être choisie avant la conversion et validée par le serveur.

Si un taux direct XAF/DEV existe, le ledger enregistre une sortie XAF et une entrée DEV. Si la route impose XAF/EUR puis EUR/DEV, le ledger enregistre deux conversions, deux taux, deux frais éventuels et deux identifiants. La deuxième conversion ne peut pas réutiliser la même source après qu’elle a été consommée.

L’absence de route ou de liquidité laisse la dette XAF disponible ou bloquée. Elle ne crée pas une dette dans la devise cible.

## 8. Contrôles contre la création ou la disparition artificielle d’argent

Une vente ne peut être postée qu’une fois grâce à une clé d’idempotence et une contrainte sur la source fournisseur.

Une commission ne peut être postée qu’une fois par `sale_id`, règle de commission et version de calcul.

Une conversion ne peut être postée qu’une fois par `conversion_id`. La sortie et l’entrée doivent être liées au même ordre de change.

Une réservation de retrait utilise un verrou serveur sur le compte créateur et la devise. Deux demandes concurrentes ne peuvent pas réserver le même disponible.

Un payout `PENDING` ne diminue pas définitivement la trésorerie. Le passage à `SUCCESS` exige une confirmation SASPay. Un `FAILED` ou `CANCELLED` libère la réservation par écriture inverse selon le moment du débit réel.

Le ledger et les wallets font l’objet d’un rapprochement par fournisseur, marchand, pays, wallet et devise. Un écart reste dans un compte d’écart identifié jusqu’à résolution ; il ne doit pas être effacé par une modification manuelle.

## 9. Erreurs supplémentaires découvertes

Le rapport précédent séparait correctement plusieurs devises, mais il ne distinguait pas assez clairement `confirmation du paiement`, `arrivée dans le wallet` et `règlement fournisseur`. Ces événements doivent rester séparés lorsque SASPay les fournit séparément.

La mention « compte de résultat créateur » dans l’écriture de la commission était ambiguë. La bonne lecture est une dette ou une obligation envers le créateur, qui augmente au crédit puis diminue au débit lors du paiement.

La conversion XAF/EUR ne doit pas être équilibrée par addition des deux montants. Elle doit utiliser deux lots équilibrés dans leur propre devise, reliés par un taux et un identifiant de change.

Le payout réussi ne doit pas créditer la dette créateur. Il doit la débiter, car la dette diminue. La trésorerie est créditée, car elle diminue.

Un retrait `PENDING` ne doit pas être comptabilisé comme une sortie. Il ne fait que maintenir une réservation jusqu’à une confirmation ou une libération.

Les frais de conversion doivent préciser qui les supporte. Dans la simulation, ils sont déduits du créateur. Si la politique prévoit qu’Afhub les supporte, l’écriture et le net créateur changent.

## 10. Faisabilité avec l’architecture actuelle

| Élément corrigé | Situation actuelle | Faisabilité immédiate |
|---|---|---|
| Prix original et devise | Présents dans le type d’offre | Partielle |
| Quote et montant checkout | Partiellement calculés côté serveur | Partielle |
| Entrée de trésorerie SASPay | Encaissement présent, ledger central absent | Non sans ledger serveur |
| Reclassement attente/disponible | Calcul local actuel | Non de façon fiable |
| Réservation atomique | Absente du retrait actuel | Non |
| Conversion de règlement | Taux statiques d’affichage | Non |
| Payout confirmé | Aucun appel payout identifié dans le retrait | Non |
| Écriture inverse d’échec | Non centralisée | Non |
| Rapprochement wallet/ledger | Non centralisé | Non |
| Séparation XAF/XOF | Codes présents, isolation comptable incomplète | Partielle |

L’architecture actuelle permet de définir les règles, de valider un payin et de stocker des métadonnées. Elle ne permet pas encore de garantir les écritures corrigées en production sans backend financier, transactions atomiques, ledger immuable, intégration payout et rapprochement fournisseur.

## 11. Points à confirmer auprès de SASPay

1. Le compte Afhub accepte-t-il réellement les payins XAF, XOF et EUR, par pays et par réseau ?
2. Quels wallets pays sont créés pour le marchand Afhub ?
3. L’API `/exchange-rates/` donne-t-elle un taux de transfert interwallet seulement ou peut-elle servir au règlement créateur ?
4. SASPay peut-il convertir XAF ou XOF vers EUR avant un payout ?
5. Un transfert interwallet produit-il une transaction, un taux, des frais et un identifiant de rapprochement exploitables ?
6. Quels couples pays/devise sont autorisés pour les payouts du compte Afhub ?
7. Les payouts sont-ils exécutables dans Sandbox ? La documentation payout et la page Sandbox doivent être harmonisées [2] [3] [10].
8. Quels champs confirment le débit réel du wallet : `charged`, `fee`, `net` ou un événement `settlement` ?
9. Quel événement webhook fait foi pour considérer un payout comme payé ?
10. Quelle est la règle en cas de payout `PENDING`, `FAILED`, wallet gelé ou liquidité insuffisante ?
11. Les frais sont-ils facturés en `ADD_ON` ou `DEDUCTED` pour chaque réseau ?
12. Quelle est la période de validité d’un taux de checkout ?
13. SASPay garantit-il un taux ou un montant de règlement lorsque la conversion intervient plus tard ?

## Références

[1]: https://docs.saspay.me/api-reference/introduction "Référence API SASPay"
[2]: https://docs.saspay.me/api-reference/payouts "Retraits SASPay"
[3]: https://docs.saspay.me/api-reference/payouts/initialize "Initialisation d’un payout SASPay"
[4]: https://docs.saspay.me/api-reference/payments "Paiements SASPay"
[5]: https://docs.saspay.me/api-reference/wallet "Wallet SASPay"
[6]: https://docs.saspay.me/api-reference/webhooks "Webhooks SASPay"
[7]: https://docs.saspay.me/api-reference/reference/formats "Formats, pays et réseaux SASPay"
[8]: https://docs.saspay.me/api-reference/reference/my-rates "Tarifs SASPay"
[9]: https://docs.saspay.me/api-reference/wallet/exchange-rates-list "Taux de change SASPay"
[10]: https://docs.saspay.me/sandbox "Sandbox SASPay"

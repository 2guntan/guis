# Guis

Collecte sur le terrain et suivi satellite des champs de pomme de terre des producteurs d'une coopérative, pendant une campagne de contre-saison.

## Langage

### Surfaces

**Surface déclarée** :
Surface totale que le **producteur** dit cultiver, en hectares, relevée sur la fiche de **visite de validation**.
_Éviter_ : surface annoncée

**Surface validée** :
Surface totale du **producteur** retenue par l'équipe de la coopérative lors de la **visite de validation** ; base de la **dotation**.
_Éviter_ : surface officielle, surface accordée

**Surface déclarée du champ** :
Surface d'un **champ** donnée par le producteur à l'agent Guis au moment du relevé.

**Surface mesurée** :
Surface calculée à partir du contour GPS d'un **champ**, relevé par un agent Guis.
_Éviter_ : surface réelle, surface GPS

### Semence

**Dotation** :
Quantité de semence attribuée à un **producteur** par la coopérative, à raison de 120 sacs de 25 kg (3 t) par hectare de **surface validée**.
_Éviter_ : distribution, allocation, tonnage

**Remise** :
Semence effectivement reçue par un **producteur**, avec une variété, une quantité et une date.
_Éviter_ : distribution, livraison

### Terrain

**Visite de validation** :
Passage d'une équipe de la coopérative chez un **producteur**, avant la campagne Guis, qui fixe la **surface validée**. Résultat consigné dans la fiche de visite-validation (Excel).

**Producteur** :
Membre de la coopérative qui cultive un ou plusieurs **champs**.
_Éviter_ : client, bénéficiaire

**Numéro CNI** :
Numéro de la carte nationale d'identité du **producteur**, facultatif, que l'**agent** peut saisir plus tard d'après une photo de la carte reçue par WhatsApp ; Guis ne garde jamais la photo de la carte.
_Éviter_ : pièce d'identité, NIN

**Commune** :
Secteur de la coopérative, confié à un responsable, dont l'équipe a fait la **visite de validation** du **producteur**.
_Éviter_ : zone, secteur

**Village** :
Localité où habite le **producteur**, écrite sous une orthographe unique retenue par la coopérative.
_Éviter_ : adresse, localité

**Agent** :
Personne de terrain qui relève les **champs** des **producteurs** qui lui sont **attribués**, depuis l'app Android ; il voit dès la connexion la liste de tous ses producteurs attribués et peut la filtrer.
_Éviter_ : enquêteur, technicien

**Admin** :
Personne d'IBRIZ qui voit et modifie tout, gère les comptes et tranche les **doublons possibles**.
_Éviter_ : superviseur

**Président** :
Président de la coopérative ; il a un compte de **coordinateur** et reçoit en plus le **courriel d'alertes**.

**Coordinateur** :
Personne de la coopérative qui consulte toutes les données sur le tableau de bord, sans pouvoir les modifier ni les exporter, gère l'**attribution** des **communes** aux **agents** et réinitialise le **code** d'un agent.
_Éviter_ : responsable (réservé au responsable d'une **commune**), superviseur, gestionnaire

**Code** :
Secret de 4 chiffres avec lequel un **agent** se connecte à l'app, avec son téléphone ; l'**admin** et le **coordinateur** ont un mot de passe.
_Éviter_ : PIN, mot de passe (pour un agent)

**Attribution** :
Rattachement des **producteurs** d'une **commune** à un **agent** ; un agent ne reçoit sur son téléphone que les producteurs qui lui sont attribués.
_Éviter_ : affectation, portefeuille

**Doublon possible** :
**Producteur** créé par un **agent** dont le téléphone existe déjà dans la base ; signalé à l'**admin**, qui tranche, sans fusion automatique.

**Champ** :
Parcelle d'un **producteur**, avec son contour GPS et sa date de semis.
_Éviter_ : parcelle (dans l'interface)

**Journal d'activité** :
Liste des connexions et des actions de chaque compte (qui, quoi, quand, d'où), consultée par l'**admin** seul et gardée 12 mois ; elle ne contient ni secret ni valeur des fiches.
_Éviter_ : historique (réservé aux anciennes valeurs d'une fiche, non gardées), logs (ceux du serveur)

### Suivi de la culture

**Stade** :
Étape de croissance de la pomme de terre, repérée par un code BBCH (voir `docs/connaissances/pomme-de-terre-stades.md`).
_Éviter_ : phase

**Stade probable** :
**Stade** déduit du statut satellite et du nombre de jours depuis le semis, affiché avec un conseil.

**Stade observé** :
**Stade** noté par l'**agent** sur le terrain lors d'une **visite de suivi**, parmi 7 choix.

**Cycle de la variété** :
Nombre de jours entre le semis et la récolte normale d'une variété (90 jours si la coopérative ne l'a pas donné).

**Prêt à récolter** :
**Champ** dont le feuillage a jauni après le pic de végétation (NDVI à 0,35 ou moins).

**Récolté** :
**Champ** revenu à l'état de sol nu après le pic de végétation, sur deux images claires de suite.

**Surface dénudée** :
Part d'un **champ**, en %, dont les pixels satellite étaient verts au pic de végétation et sont redevenus du sol nu ; elle mesure une récolte entière ou partielle.

**Récolte déclarée** :
Récolte d'un **champ** saisie par un **agent** lors d'une **visite de suivi** sur ce champ, avec son **poids récolté** ; un appel du producteur ne suffit pas.

**Récolte non déclarée** :
**Surface dénudée** d'au moins 15 % d'un **champ** sans **récolte déclarée** correspondante ; c'est une alerte à vérifier, jamais une accusation.
_Éviter_ : vol, triche, récolte frauduleuse

**Récolte prématurée** :
**Récolte non déclarée** vue plus de 15 jours avant la fin du **cycle de la variété** ; elle est plus urgente.
_Éviter_ : récolte précoce (une variété précoce n'est pas une anomalie)

**Défanage** :
Coupe des fanes une à deux semaines avant d'arracher les tubercules ; le champ paraît nu au satellite alors que la récolte n'est pas faite. L'agent le note lors d'une **visite de suivi**, avec la date de récolte prévue.

**Courriel d'alertes** :
Courriel quotidien, envoyé aux comptes **admin** et **coordinateur** qui ont une adresse, qui liste les nouvelles **récoltes non déclarées**.

### Visites

**Visite de suivi** :
Passage d'un **agent** sur un **champ** pendant la campagne, saisi dans l'app avec sa position, une photo, le **stade observé** et, s'il y a lieu, le **poids récolté**.
_Éviter_ : visite (seul), inspection, contrôle

**Visite prévue** :
**Visite de suivi** demandée pour un **champ** à un **agent de suivi** avant une date, par un **admin**, un **coordinateur**, ou automatiquement après une **récolte prématurée probable**.
_Éviter_ : mission, tâche

**Visite de récolte** :
**Visite prévue** pour qu'un **agent** soit présent à la récolte et pèse le **poids récolté**.

**Visite de vérification** :
**Visite prévue** dans les 2 jours après une **récolte non déclarée**, dont l'agent note la cause : récolte confirmée, **défanage**, culture morte, contour faux ou récolte oubliée.

**Visite vérifiée** :
**Visite de suivi** dont la position, prise par le téléphone, est dans le **champ** ou à moins de 50 m de son contour.

**Agent de suivi** :
**Agent** chargé des **visites prévues** d'un **champ** : celui qui l'a relevé s'il a toujours sa **commune**, sinon un autre agent de la commune.

### Récolte

**Poids récolté** :
Poids de pommes de terre sorti d'un **champ**, en kg (nombre de sacs × poids d'un sac), noté lors d'une ou plusieurs **visites de suivi**.

**Rendement** :
**Poids récolté** d'un **champ** divisé par sa **surface mesurée**, en t/ha ; mesuré, jamais estimé pendant la première campagne.
_Éviter_ : production

**Vigueur** :
Classement d'un **champ** (faible, moyenne, forte) d'après son pic de végétation, comparé aux autres champs de la campagne ; ce n'est pas un **rendement**.

**Rapport de campagne** :
Page imprimable du tableau de bord qui résume la campagne, en tout ou par **commune**.

## Relations

- Un **producteur** appartient à une seule **commune** et habite un seul **village** ; un même **village** peut compter des producteurs de deux **communes**
- Un **producteur** a au plus une **dotation** par campagne, calculée sur sa **surface validée**
- Un **producteur** a zéro, une ou plusieurs **remises** ; leur total peut être inférieur à la **dotation** (remise en cours)
- Un **producteur** a un ou plusieurs **champs** ; chaque **champ** a sa **surface mesurée**
- Un **champ** a de zéro à cinq **photos du champ**, chacune datée et géolocalisée ; l'agent peut en ajouter ou en retirer tant que la fiche est modifiable ; ce ne sont pas des photos de suivi de la culture (celles-là relèveront des visites, prévues plus tard)
- La **surface déclarée** et la **surface validée** sont celles du **producteur** ; la **surface déclarée du champ** et la **surface mesurée** sont celles d'un **champ**
- Un **champ** a zéro, une ou plusieurs **visites de suivi** ; une **visite prévue** est faite par la première **visite de suivi** du champ après sa création
- Un champ **prêt à récolter** crée une **visite de récolte** ; une **récolte non déclarée** crée une **visite de vérification** ; toutes deux vont à l'**agent de suivi** du champ
- Une **récolte non déclarée** se ferme quand une **récolte déclarée** arrive ou quand la **visite de vérification** en donne la cause ; un **défanage** noté la suspend jusqu'à la date de récolte prévue plus 7 jours
- Le **rendement** d'un **champ** est la somme de ses **poids récoltés** sur sa **surface mesurée**
- Le **cycle de la variété** d'un **champ** est le plus court parmi les variétés des **remises** de son **producteur** (un champ ne porte pas de variété)
- La comparaison utile : **surface déclarée** / **surface validée** / somme des **surfaces mesurées** des champs du producteur

## Exemple de dialogue

> **Dev :** « Ce producteur a une **dotation** de 120 sacs : il a donc reçu 3 t ? »
> **Coopérative :** « Non, la **dotation** est ce qu'on lui a attribué. Ce qu'il a reçu, ce sont ses **remises**, que l'agent note dans l'app. »
> **Dev :** « Et si la **surface mesurée** de ses champs fait 0,6 ha pour 1 ha **validé** ? »
> **Coopérative :** « C'est justement l'écart qu'on veut voir. »

## Ambiguïtés relevées

- « visite » désignait à la fois la **visite de validation** (avant la campagne, par la coopérative) et le passage d'un agent Guis pendant la campagne. Tranché : **visite de validation** et **visite de suivi**.
- « rendement » : le président veut un chiffre en t/ha. Tranché : la première campagne donne un **rendement** mesuré à partir du **poids récolté** ; la **vigueur** n'en est qu'un classement. Une estimation par satellite viendra après calibration.
- « récolte prématurée » : le but du président est d'éviter qu'un producteur récolte sans le dire et vende ailleurs, à n'importe quelle date. Tranché : l'alerte principale est la **récolte non déclarée** (satellite contre déclarations) ; **récolte prématurée** n'en est que la forme la plus urgente. Le satellite voit un sol nu, pas un vol : toute alerte est à vérifier.

- « distribution » désignait à la fois la **dotation** et la **remise** (script `import-distributions`, table `seed_distributions`). Tranché : ce sont deux notions distinctes ; `seed_distributions` correspond aux **remises**.
- « surface déclarée » désignait à la fois la surface totale du producteur (fiche de la coopérative) et celle d'un champ (saisie dans l'app). Tranché : **surface déclarée** (producteur) et **surface déclarée du champ**.
- Dans la fiche Excel, la colonne « ADRESSE » est le **village**, et chaque feuille est une **commune**.
- Dans la fiche Excel, la colonne « TONNAGE (kg) » est en réalité en **tonnes** (sacs × 25 kg).

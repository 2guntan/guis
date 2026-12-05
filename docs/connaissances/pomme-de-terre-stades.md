# Pomme de terre : stades de croissance et usage dans Guis

Base de connaissances agronomiques pour le suivi des champs de pomme de terre dans Guis.

- **Source principale** : EOS Data Analytics, *Potato Growth Stages: Crop Management Across Life Cycle*, V. Cherlinka, mise à jour « 04.09.2025 », <https://eos.com/crop-management-guide/potato-growth-stages/>. Lue en entier le 01/12/2026. L'article précise lui-même que ses recommandations sont générales et varient selon le champ et la variété.
- **Contexte Guis** : `NOTE-CADRAGE.md` §4, `CONTEXT.md`, `workers/sat/sat/status.py`, `apps/web/lib/expected.ts`.

Chaque information porte une étiquette :

| Étiquette | Sens |
|---|---|
| **[EOS]** | Tiré de l'article, sans changement de fond. |
| **[Guis]** | Ce que l'application fait aujourd'hui (code ou note de cadrage). |
| **[Proposition]** | Ce qu'on pourrait en faire dans Guis. Rien n'est encore codé. |
| **[À valider]** | Adaptation au contexte des Niayes, à confirmer par l'agronome de la coopérative ou sur les premiers champs suivis. |

> Ce document ne remplace pas un conseil agronomique local. L'article d'EOS est écrit pour une culture de plein champ en climat tempéré (références Ukraine, Pays-Bas, Kenya). La campagne de la coopérative se déroule en **contre-saison froide, irriguée, sur sols sableux des Niayes**, avec un semis de novembre à janvier et une récolte vers J+90 à J+110.

---

## 1. Vue d'ensemble

### 1.1 L'échelle BBCH de la pomme de terre [EOS]

L'article découpe le cycle en 10 stades principaux (0 à 9), selon l'échelle BBCH. Deux conventions de comptage :

- une **feuille** compte comme dépliée quand elle dépasse **4 cm** ;
- une **pousse latérale basale** compte comme visible quand elle dépasse **5 cm**.

| Code | Stade principal | Ce qu'on voit | Repère de durée (article) |
|---|---|---|---|
| 00–09 | Germination, pré-levée | Germes sous terre, puis levée | 25 à 40 jours, selon la température du sol. Les germes atteignent la surface en 2 à 4 semaines. |
| 10–19 | Développement des feuilles | Feuilles composées sur la tige principale | — |
| 20–29 | Pousses latérales basales | Ramifications sous et au-dessus du sol | — |
| 30–39 | Élongation de la tige, couverture du sol | Le couvert double à peu près chaque semaine. Les stolons se forment. | — |
| 40–49 | Formation des tubercules | Le bout des stolons gonfle | Début 2 à 4 semaines après la levée |
| 50–59 | Apparition des inflorescences | Boutons floraux en haut de la tige | — |
| 60–69 | Floraison | Fleurs ouvertes | Vers 60 à 70 jours après la plantation |
| 70–79 | Développement des fruits (baies) | Baies, le feuillage perd sa vigueur | — |
| 80–89 | Maturation des baies et des graines | Le feuillage jaunit et se fane | — |
| 90–99 | Sénescence | Feuilles jaunes puis mortes, récolte | Début 80 à 100 jours après la levée |

**Attention [EOS]** : les stades ne se suivent pas strictement. La tubérisation (40–49) commence pendant l'élongation (30–39) et se poursuit pendant la floraison (60–69). Certaines plantes ne fleurissent pas, surtout par forte chaleur : **l'absence de fleurs ne signifie pas un échec**.

### 1.2 Détail des codes secondaires [EOS]

Ces codes servent de référence pour la future saisie du **stade observé** lors des visites (V1.1, voir §4.1).

**0 · Germination**
- 00 : dormance, tubercule non germé
- 01 : germes visibles, moins de 1 mm
- 02 : germes dressés, moins de 2 mm
- 03 : fin de dormance, germes de 2 à 3 mm
- 05 : début de formation des racines
- 07 : début de formation de la tige
- 08 : les tiges montent vers la surface ; écailles foliaires à l'aisselle (les stolons viennent plus tard)
- 09 : **levée**

**1 · Feuilles**
- 10 : les premières feuilles commencent à s'étendre
- 11, 12, 13 : 1ʳᵉ, 2ᵉ, 3ᵉ feuille de la tige principale dépliée
- 19 : 9 feuilles ou plus sur la tige principale ; 110 : 10ᵉ feuille
- 121–122, 131–132 : feuilles des ramifications d'ordre supérieur, au-dessus des inflorescences ; forme générale 1NX

**2 · Pousses latérales basales**
- 21, 22, 23 : 1ʳᵉ, 2ᵉ, 3ᵉ pousse visible
- 29 : 9 pousses ou plus

**3 · Couverture du sol** (part des plantes qui se touchent entre les rangs)
- 31 : 10 % · 32 : 20 % · 33 : 30 % · 34 : 40 % · 35 : 50 % · 36 : 60 % · 37 : 70 % · 38 : 80 %
- 39 : environ 90 %, **couvert fermé**

**4 · Tubercules**
- 40 : initiation, le bout des premiers stolons fait deux fois le diamètre du stolon
- 41 à 47 : 10 % à 70 % de la masse finale des tubercules
- 48 : masse maximale. Les tubercules se détachent facilement des stolons, mais la peau s'enlève encore au pouce.
- 49 : **peau fixée** (elle ne s'enlève plus au pouce) sur 95 % des tubercules

**5 · Inflorescences**
- 51 : premiers boutons de 1 à 2 mm visibles
- 55 : boutons de 5 mm
- 59 : premiers pétales visibles
- 521–539, 5N : 2ᵉ, 3ᵉ, Nᵉ inflorescence

**6 · Floraison**
- 60 : premières fleurs ouvertes
- 61 : 10 % des fleurs ouvertes · 65 : 50 %, **pleine floraison** · 68 : 80 %
- 69 : fin de la floraison de la 1ʳᵉ inflorescence
- 621–639, 6N9 : inflorescences suivantes, fin de floraison

**7 · Baies**
- 70 : premières baies visibles
- 71, 72, 73 : 10 %, 20 %, 30 % des baies de la 1ʳᵉ fructification à pleine taille
- 7N9 : presque toutes les baies à pleine taille ou tombées

**8 · Maturation des baies**
- 81 : baies vertes, graines claires
- 85 : baies ocre ou brunâtres
- 89 : baies flétries, graines sombres
- 8N : maturation de la Nᵉ fructification

**9 · Sénescence**
- 91 : début du jaunissement des feuilles
- 93 : la plupart des feuilles jaunissent
- 95 : 50 % des feuilles brunissent
- 97 : feuilles et tiges mortes, tiges blanchies et sèches
- 99 : produit récolté

---

## 2. Conduite de la culture, stade par stade [EOS]

Pour chaque stade : ce que dit l'article, puis ce que Guis peut en tirer.

### 2.1 BBCH 00–09 · Germination et plantation

**Ce qui se passe.** Presque tout se passe sous terre. Les yeux du tubercule-semence donnent des germes, nourris par le tubercule mère. Les germes sortent en 2 à 4 semaines. La durée du stade est de 25 à 40 jours et dépend surtout de la température du sol. Des températures proches du gel bloquent la germination (l'article ne donne pas de seuil chiffré).

**Sol.**
- Sol meuble et bien aéré. Les sols légers et sablo-limoneux sont idéaux pour le drainage et l'humidité.
- Labour profond, dont la profondeur dépend du sol. Un bon lit de semence assure le contact entre le sol et le tubercule.

**Plantation.**
- Profondeur : **6 à 8 cm** entre le haut du tubercule et la surface. Jusqu'à **10 cm** sur sol sableux léger.
- Trop peu profond : les tubercules **verdissent** et deviennent invendables.
- Espacement sur le rang : **15 à 35 cm**, le plus souvent **20 à 30 cm**. Plus le sol est fertile, plus on peut espacer.

**Buttage.**
- Contre le gel : quand les plantes font au moins **15 à 20 cm**, les couvrir de terre buttée ou de matière organique. Dans les zones ventées, des murets de briques ou du grillage tiennent les buttes et limitent l'érosion.
- Un buttage précoce **désherbe** aussi, ce qui est utile en bio, sans herbicide de pré-levée.

**Eau.**
- **Trop arroser pendant la germination abîme les germes.**
- Consommation moyenne : **3,5 à 21 mm par semaine**, selon le sol et la météo.

**Rotation.**
- Elle réduit les maladies et les ravageurs, diminue les besoins en engrais et augmente le rendement.
- Bon précédent : le blé d'hiver, qui améliore la structure du sol. Des légumineuses de printemps, comme le soja, réduisent les besoins en azote.
- À éviter : l'orge, à cause du **Rhizoctonia**.
- Ne pas replanter là où il y a eu récemment de la pomme de terre ou une autre solanacée (aubergine, piment, poivron). Garder le champ à **au moins 200 m** d'un champ de solanacées de la saison précédente (voir §2.5).

**Outils EOS cités** : graphiques de températures journalières et de pluies cumulées, historique des cultures de chaque champ.

**Dans Guis.**
- [Guis] La série NDVI commence 15 jours avant la date de semis (`LOOKBACK = 15`). Au semis, on attend un sol nu. L'alerte `green_at_sowing` se déclenche si le NDVI dépasse 0,40 à ±10 jours du semis.
- [Guis] La note de cadrage prévoit une levée vers **J+20 à J+30** et l'alerte « pas de levée » à **J+35**. C'est cohérent avec les 2 à 4 semaines de l'article. En revanche, la borne haute de l'article (25 à 40 jours pour tout le stade) montre qu'**une levée à J+35–40 reste possible** par sol froid. Avant de conclure à un échec, l'alerte doit être vérifiée sur le terrain (c'est déjà le libellé « à vérifier »).
- [Proposition] Rotation : un champ relevé une campagne pourra être rapproché du contour de la campagne précédente (même producteur, contours qui se chevauchent) pour signaler « pomme de terre deux ans de suite ». Rien à faire en V1, il n'y a qu'une campagne.

### 2.2 BBCH 10–19 · Développement des feuilles

**Ce qui se passe.** Des feuilles composées apparaissent sur la tige principale, qui s'allonge. Chaque ramification porte moins de feuilles que la tige principale.

**Eau.**
- Garder une humidité **régulière**. Les producteurs commerciaux irriguent, car la pluie n'est pas fiable.
- Une courte période sèche est tolérée. Un manque prolongé réduit le rendement et la qualité.
- Sol humide, **jamais détrempé**. Sur sol sableux, arroser **plus souvent**.
- L'article ne donne pas de chiffre pour ce stade.

**Mauvaises herbes.**
- Le couvert n'est pas fermé : les adventices reçoivent la lumière.
- Si le travail du sol, la rotation et les herbicides de pré-levée ne suffisent pas, désherber mécaniquement.
- Nettoyer le matériel de désherbage pour ne pas transporter de graines. Inspecter régulièrement.

**Outils EOS cités** : carte **MSAVI** et tâches de prospection (*scouting*). Une végétation anormalement forte, au tout début, peut révéler des adventices.

**Dans Guis.**
- [Guis] C'est le statut `emergence` (« Levée ») : NDVI entre 0,25 et 0,45.
- [Proposition] Le MSAVI se calcule avec les **mêmes bandes que le NDVI** (B04 et B08), déjà lues par `workers/sat/sat/scenes.py`. Il corrige l'effet du sol nu, très présent ici (sable clair, couvert faible). Le coût est presque nul. Voir §3.3.

### 2.3 BBCH 20–29 · Pousses latérales basales

**Ce qui se passe.** Des ramifications se forment à la base, sous et au-dessus du sol. Selon l'article (Kacheyo et al., 2020), c'est propre à la pomme de terre plantée en tubercule. La plante s'étend dans toutes les directions et a besoin d'eau. Il faut encore désherber, car le couvert n'est pas fermé.

**Outils EOS cités** : prévision de pluie à 14 jours ; échelle « moment de pulvérisation » qui croise la température et l'arrosage, avec des « heures vertes » pour arroser efficacement ; courbes d'humidité du sol par satellite, qui évitent une partie des prélèvements.

**Dans Guis.**
- [Guis] Toujours le statut `emergence`, puis `growth` quand le NDVI dépasse 0,45.
- [À valider] En contre-saison aux Niayes, la pluie est quasi nulle : la prévision de pluie sert peu. L'humidité du sol par satellite (§3.3) serait plus utile.

### 2.4 BBCH 30–39 · Élongation de la tige et couverture du sol

**Ce qui se passe.** La tige principale s'allonge vite et le couvert **double à peu près chaque semaine**. Les **stolons** (tiges horizontales qui donneront les tubercules) se forment à la base.

**Eau.**
- Commencer à **13 mm par semaine**, puis ajouter environ **13 mm de plus chaque semaine**, à mesure que la transpiration augmente.
- Humidité cible : **70 à 80 % de la capacité au champ**.
- Sous **65 %** : stress hydrique. Le feuillage et les racines poussent moins, le sol est moins couvert, et les adventices sont moins bien étouffées.
- Trop d'eau : les poils absorbants sont noyés, les racines se ramifient moins, et l'azote est **lessivé** plus vite.

**Outils EOS cités** : carte **NDMI**. Le bleu foncé indique en général une zone plus humide que le bleu clair. Elle se croise avec la prévision de pluie : arroser davantage avant une période sèche, moins avant une pluie.

**Fertilisation.**
- L'absorption de l'azote dépend du **potassium** et du **zinc** du sol. Avec assez de K et de Zn avant l'initiation des tubercules, l'azote est mieux utilisé, surtout en sécheresse (Grzebisz et al., 2018).
- **L'article ne donne aucune dose d'N, P ou K.**
- Une croissance inégale sur la carte de modulation (VRA) azote peut signaler un manque d'azote. Traiter les zones plutôt que tout le champ. Même logique pour le NPK. Les cartes de modulation s'exportent vers les machines.

**Dans Guis.**
- [Guis] Statut `growth` (« En croissance ») : NDVI ≥ 0,45, ou NDVI ≥ 0,25 en hausse après J+30.
- [Guis] La courbe attendue (`expected.ts`) monte de 0,35 à J+30 à 0,70 à J+50. Ce doublement hebdomadaire du couvert explique la pente forte : c'est la **période où un retard se voit le mieux**.
- [Proposition] Alerte « croissance en retard » : à J+45–50, NDVI nettement sous la courbe attendue (par exemple 0,15 de moins). Elle viserait un manque d'eau ou d'azote, avant que le rendement ne soit perdu. Seuil à calibrer sur les premiers champs.
- [À valider] La modulation intra-parcellaire (VRA) n'est pas réaliste sur des champs de 0,5 à 3 ha avec des pixels de 10 m et une fertilisation manuelle. Garder **une valeur par champ**.

### 2.5 BBCH 40–49 · Formation des tubercules

**Ce qui se passe.** Les tubercules se forment au bout des stolons qui gonflent. Cela commence **2 à 4 semaines après la levée**, selon la variété, la longueur du jour et la météo. C'est le stade où **le rendement se joue**.

**Eau : le stade le plus exigeant.**
- Humidité cible : **80 à 90 % de la capacité au champ**.
- Sur sol sableux : **35 à 63 mm par semaine** (l'article écrit « 1,5 à 2,5 pouces » ; 1,5 pouce fait en fait 38 mm). Un arrosage **quotidien** est souvent nécessaire, surtout par forte chaleur.
- Arroser de jour rafraîchit la plante et limite le stress thermique, mais l'eau s'évapore davantage. Arroser la nuit est mieux absorbé, sans effet rafraîchissant.
- **Pas assez d'eau** : croissance freinée, tubercules déformés, *sugar end* (extrémité sucrée et translucide).
- **Trop d'eau** : feuillage excessif qui retarde la tubérisation, et risque accru d'**alternariose** (*early blight*) et de **mildiou** (*late blight*).
- Trop d'azote peut prolonger la croissance des tubercules : gérer l'azote avec l'irrigation.

**Ravageurs : le doryphore.**
- Le doryphore (*Colorado potato beetle*) est, selon l'article, le ravageur le plus difficile, car il résiste aux insecticides. Une semence traitée ne protège pas à coup sûr.
- Seuil : traiter à partir de **10 % de défoliation**.
- Intervenir tôt : insecticide foliaire quand **15 à 30 % des œufs** ont éclos.
- Alterner les familles d'insecticides pour retarder les résistances.
- Inspecter **deux fois par semaine**, dessus et dessous des feuilles : défoliation, œufs, larves, adultes.
- Lutte culturale : pas de pomme de terre après une solanacée récente (aubergine, piment, poivron) ; au moins **200 m** d'un champ de solanacées de l'année précédente.

**Outils EOS cités** : envoyer un prospecteur vers le foyer probable, noter le stade et la taille des larves, rapports avec photos ; journal des interventions qui estime le coût d'un traitement à partir de la dose et du prix. Encadré publicitaire : classification des cultures par IA à grande échelle.

**Dans Guis.**
- [Guis] Statut `growth`, puis `peak`.
- [Guis] L'alerte `ndvi_drop` (chute de plus de 0,15 entre deux images claires, avant J+80) est la plus utile à ce stade. Une chute ici peut venir d'un **manque d'eau** (forage en panne, tour d'eau sauté), d'une **défoliation** ou d'une **maladie**. Le message actuel « stress hydrique ou maladie, à vérifier » est juste.
- [À valider] Le doryphore **n'est pas signalé** comme ravageur majeur de la pomme de terre au Sénégal. Les ravageurs locaux sont à confirmer avec la coopérative avant toute fiche de visite. Les principes de l'article restent valables : seuil de défoliation, inspection deux fois par semaine, alternance des produits.
- [À valider] Aux Niayes, les cultures maraîchères voisines (tomate, aubergine, piment) sont des **solanacées**. La règle des 200 m est probablement souvent impossible à tenir. C'est surtout un facteur de risque à noter.
- [Proposition] Les jours J+30 à J+70 sont la fenêtre où l'irrigation pèse le plus. Sur le tableau de bord, un champ en `ndvi_drop` dans cette fenêtre mérite d'être **trié en premier**.

### 2.6 BBCH 50–59 · Apparition des inflorescences

**Ce qui se passe.** La plante atteint sa hauteur maximale et ne fait plus de feuilles. Des boutons floraux apparaissent en haut de la tige ; ils peuvent avorter ou s'ouvrir. C'est le passage de la croissance végétative à la reproduction. L'article ne donne pas de durée.

**Eau.**
- Les besoins commencent à augmenter. Garder un apport proche de celui des stades végétatifs.
- **Éviter l'irrigation par aspersion** (par-dessus le feuillage), qui peut abîmer les boutons.

**Dans Guis.**
- [Guis] Statut `growth` ou `peak` (vers J+40 à J+60).
- [Proposition] Guis relève déjà le mode d'irrigation (`Aspersion` parmi `IRRIGATION`, `apps/web/lib/labels.ts`). Les champs en **aspersion** pourront recevoir, à ce stade, un conseil propre dans une fiche de visite. Un simple filtre « Aspersion » sur la liste des champs suffit pour cibler les visites. Voir aussi §2.7 (maladies foliaires).

### 2.7 BBCH 60–69 · Floraison

**Ce qui se passe.** Vers **60 à 70 jours après la plantation**. La floraison signale que les tubercules mûrissent. Certaines plantes ne fleurissent pas, surtout par forte chaleur.

**Eau.**
- Environ **70 % des racines** sont dans les **30 premiers cm** du sol : surveiller l'humidité de cette zone.
- Plus de **65 % de la capacité au champ** favorise une bonne nouaison des tubercules.
- Des variations d'eau et de nutriments donnent des tubercules **déformés**.

**Fertilisation.** Fertilisation équilibrée, avec l'accent sur le **potassium** et le **phosphore**. Éviter l'excès d'azote, qui favorise le feuillage au détriment des tubercules.

**Maladies.**
- Plus probables à ce stade : **alternariose**, **mildiou**, **flétrissement fusarien**.
- Facteurs : humidité, température, qualité de la semence.

**Outils EOS cités** : « Disease risk », qui suit **16 maladies** de la pomme de terre avec trois niveaux (faible, moyen, élevé), à partir de la météo et du stade ; humidité du sol en surface et dans la zone racinaire.

**Dans Guis.**
- [Guis] Statut `peak` : NDVI à moins de 0,05 du maximum observé, après J+40, sans hausse nette. La courbe attendue culmine à **0,70–0,72 entre J+50 et J+70**, ce qui correspond à la floraison annoncée par l'article (J+60 à J+70).
- [Guis] Le **NDVI maximal** (`peak_ndvi` dans `field_status`) résume la vigueur du couvert. Comparé d'un champ à l'autre, il classe les champs à visiter.
- [À valider] Aux Niayes, les nuits fraîches et humides de décembre à février (rosée, brouillard côtier) favorisent le **mildiou**. Un risque météo simple (nombre d'heures d'humidité élevée par jour) serait possible plus tard. Ce n'est pas une priorité V1.
- [Proposition] Pas d'alerte « absence de floraison » : l'article dit qu'elle est normale par forte chaleur, et le satellite ne voit pas les fleurs.

### 2.8 BBCH 70–79 · Développement des baies

**Ce qui se passe.** L'énergie va aux tubercules. Le feuillage perd sa vigueur. Le rendement se forme, mais le risque de maladie augmente. L'article ne donne pas de seuil chiffré.

**Outils EOS cités** : « Disease risk » ; journal des interventions pour planifier les fongicides.

**Dans Guis.**
- [Guis] Statut `peak`, puis `senescence` quand le NDVI passe 0,10 sous le pic.
- [Guis] L'alerte `ndvi_drop` est **coupée après J+80** (`DROP_ALERT_UNTIL`), car la baisse devient normale. Entre J+70 et J+80, une chute peut être la sénescence naturelle d'une variété précoce **ou** une maladie. Le message « à vérifier » reste prudent, c'est voulu.

### 2.9 BBCH 80–89 · Maturation

**Ce qui se passe.** Le feuillage jaunit et se fane : les tubercules ne grossissent plus. On suit la végétation pour choisir la date de récolte.

**Repère satellite clé.** Le **NDVI baisse** pendant la maturation. Un NDVI de **0,30 à 0,35** indique en général que la croissance est terminée et que **la culture est prête à être récoltée**.

**Outils EOS cités** : notifications de NDVI pour saisir le bon moment de récolte.

**Dans Guis.**
- [Guis] Statut `senescence` (« Sénescence / récolte »). La courbe attendue passe de 0,50 à J+90 à 0,30 à J+110, cohérent avec le seuil de l'article.
- [Proposition] Distinguer deux moments dans le statut `senescence`, sans nouveau statut en base au départ :
  - **« Prêt à récolter »** : après le pic, dernier NDVI ≤ 0,35. C'est le seuil d'EOS.
  - **« Récolté ou défané »** : dernier NDVI ≤ 0,25 (`BARE_MAX`), sol nu après le pic.

  Pour la coopérative, c'est un **calendrier de récolte** par commune : combien de champs sont prêts cette semaine, combien sont déjà récoltés.
- [À valider] Le seuil 0,30–0,35 vaut pour un pixel « pur ». Sur le sable clair des Niayes, le NDVI du sol nu peut être un peu plus haut ou plus bas. À recaler sur les premiers champs dont la date de récolte réelle est connue.

### 2.10 BBCH 90–99 · Sénescence et récolte

**Ce qui se passe.** Commence **80 à 100 jours après la levée** et dure jusqu'à la mort naturelle des fanes.

**Avant la récolte.**
- **Réduire l'irrigation** pour limiter la pourriture des tubercules en stockage.

**Récolte.**
- Température idéale : **7 à 15 °C**. Par temps chaud, les tubercules se meurtrissent davantage, et les risques de **pourriture aqueuse** (*water rot*) et de **pourriture rose** (*pink rot*) augmentent.
- Récolter par temps **frais, sec et couvert**, pour limiter l'exposition au soleil. Récolter en **sol sec**.
- EOS cite une prévision météo heure par heure, à l'échelle du champ, jusqu'à 14 jours.

**Après la récolte.**
- Laisser sécher les tubercules **2 à 3 heures à l'ombre** pour fixer la peau.
- Enlever les **repousses** de pomme de terre, pour que les maladies ne passent pas à la culture suivante.

**Ce que l'article ne traite pas** : défanage (destruction des fanes), température et humidité de stockage, durée de cicatrisation au-delà des 2 à 3 heures d'ombre, noms de produits phytosanitaires.

**Dans Guis.**
- [Guis] Statut `senescence`. La note de cadrage prévoit la récolte vers **J+90 à J+110** (après le semis). L'article donne 80 à 100 jours après la **levée**, soit environ J+100 à J+130 après le semis pour des variétés plus tardives. Les variétés de la coopérative sont plus courtes : **garder J+90 à J+110**.
- [À valider] En février-mars aux Niayes, les journées dépassent souvent 25 °C. Les 7 à 15 °C de l'article ne sont pas atteignables en journée : récolter **tôt le matin** et mettre les tubercules à l'**ombre** tout de suite.

---

## 3. Indices satellite

### 3.1 Ce que l'article recommande [EOS]

| Indice | Usage dans l'article | Stade | Valeurs données |
|---|---|---|---|
| **MSAVI** | Repérer les adventices et le début de végétation (prospection) | 10–19 | aucune |
| Humidité du sol par satellite | Courbes historiques et récentes, moins de prélèvements | 20–29 | aucune |
| **NDMI** | Stress hydrique, planifier l'irrigation | 30–39 | aucune (bleu foncé = plus humide) |
| Modulation (VRA) N ou NPK | Repérer un manque d'azote, fertiliser par zones | 30–39, 60–69 | aucune |
| Humidité du sol racinaire et de surface | Planifier l'irrigation | 60–69 | aucune |
| **NDVI** | Choisir la date de récolte | 80–89 | **0,30–0,35 = croissance arrêtée, prêt à récolter** ; baisse pendant la maturation |

Fonctions EOS Crop Monitoring citées : météo passée, prévision (pluie à 14 jours, horaire à 14 jours), moment de pulvérisation (« heures vertes »), prospection avec application mobile, journal des interventions avec coût, risque de maladie (16 maladies), historique et rotation des cultures, classification des cultures, export des cartes de modulation, notifications de NDVI, humidité du sol en surface et en profondeur.

### 3.2 Ce que Guis fait aujourd'hui [Guis]

- **Un seul indice : le NDVI moyen** sur le contour moins 5 m, à chaque image Sentinel-2 L2A claire (bandes B04, B08 et masque SCL), depuis le semis moins 15 jours.
- Statuts calculés par `workers/sat/sat/status.py`, à partir des seuils en tête du fichier :

| Statut Guis | Libellé | Règle actuelle | Stades BBCH correspondants |
|---|---|---|---|
| `waiting` | En attente d'images | Aucune image claire après le semis | — |
| `bare` | Semé, sol nu | NDVI < 0,25 | 00–09 |
| `emergence` | Levée | 0,25 ≤ NDVI < 0,45 | 09 (levée) à 19, début 20–29 |
| `growth` | En croissance | NDVI ≥ 0,45, ou ≥ 0,25 en hausse après J+30 | 20–39, début 40–49 |
| `peak` | Pic | À 0,05 du maximum, après J+40, sans hausse nette | 40–49, 50–59, 60–69, début 70–79 |
| `senescence` | Sénescence / récolte | 0,10 sous un pic ≥ 0,45, après lui | fin 70–79, 80–89, 90–99 |

- **Alertes** : `no_emergence` (pas de levée à J+35), `ndvi_drop` (chute > 0,15 avant J+80), `green_at_sowing` (NDVI > 0,40 à ±10 jours du semis).
- **Suivi indicatif** : champ de moins de 0,1 ha, ou marge de 5 m impossible.

### 3.3 Ce qu'on pourrait ajouter, par ordre de coût [Proposition]

1. **Seuil « prêt à récolter » (NDVI ≤ 0,35 après le pic).** Aucune donnée nouvelle : une règle de plus dans `status.py` et un libellé dans `labels.ts`. C'est le seul chiffre d'indice que donne l'article, et il répond à une vraie question de la coopérative (quand récolter, combien de champs prêts).
2. **MSAVI.** Mêmes bandes que le NDVI, formule différente :
   `MSAVI = (2·NIR + 1 − √((2·NIR + 1)² − 8·(NIR − RED))) / 2`.
   Il réduit l'effet du sol, utile en début de cycle sur le sable clair, quand le couvert est faible (stades 09 à 29). Il rendrait le passage `bare` → `emergence` plus net. À stocker dans `ndvi_points` (une colonne `msavi`), sans changer les statuts tant qu'il n'est pas calibré.
3. **NDMI**, l'indice d'humidité du couvert :
   `NDMI = (B08 − B11) / (B08 + B11)`.
   Il demande une bande de plus, **B11 (SWIR, résolution 20 m)**. Sur un champ de 0,5 ha, il reste environ 12 pixels de 20 m avant la marge de 5 m. C'est l'indice que l'article recommande pour l'**irrigation** (stades 30–49), qui est **le premier facteur de réussite** ici (forages, tours d'eau). Il aiderait à distinguer, en cas de `ndvi_drop`, un **manque d'eau** (NDMI qui chute aussi) d'une **maladie** (NDMI stable ou moins touché). Coût : une lecture de plus par scène.
4. **Alerte « croissance en retard »** (§2.4) : écart à la courbe attendue entre J+40 et J+60. À calibrer sur la campagne en cours avant d'alerter les agents.

À **ne pas** faire en V1 : cartes de modulation (VRA), risque de maladie, humidité du sol par radar ou par modèle, prévision météo. Ce n'est pas utile à la taille des champs, ou ce n'est pas « le plus simple qui marche ».

### 3.4 Lire la courbe NDVI d'un champ

Repères pour la fiche d'un champ du tableau de bord (`NdviChart`), à partir de l'article et de `expected.ts` :

| Jours depuis le semis | NDVI attendu (`expected.ts`) | Stade probable | Ce qu'on surveille |
|---|---|---|---|
| J−15 à J0 | ≈ 0,15 | Sol préparé, plantation | Déjà vert ? → date ou contour faux |
| J0 à J+20 | 0,15 → 0,20 | 00–09 | Ne pas trop arroser, sinon les germes souffrent |
| J+20 à J+30 | 0,20 → 0,35 | Levée, 10–19 | Levée régulière ; adventices |
| J+30 à J+50 | 0,35 → 0,70 | 20–39 | Montée rapide (couvert × 2 par semaine) ; eau à 70–80 % de la capacité au champ |
| J+40 à J+70 | 0,70 → 0,72 | 40–69 | Tubérisation et floraison : stade le plus exigeant en eau ; toute chute est suspecte |
| J+70 à J+90 | 0,72 → 0,50 | 70–89 | Baisse normale ; maladies foliaires |
| J+90 à J+110 | 0,50 → 0,30 | 80–99 | **≤ 0,35 : prêt à récolter** ; réduire l'irrigation |

Ces valeurs sont des **repères visuels**. Elles seront recalibrées avec la moyenne des champs réels de la campagne.

---

## 4. Usage dans l'application

### 4.1 App Android (agent)

- **V1 (aujourd'hui).** Aucun changement nécessaire. La date de semis reste l'information la plus importante : tous les repères de ce guide se comptent en jours depuis le semis.
- **V1.1, visites.** La note de cadrage prévoit une visite avec « stade observé ». Proposition : une **liste fermée de 7 choix**, en français simple, avec le code BBCH en base pour l'analyse. Pas besoin des 60 codes secondaires.

| Choix proposé à l'agent | Codes BBCH | Repère visible sur le terrain |
|---|---|---|
| Pas encore levé | 00–08 | Sol nu, rien ne sort |
| Levée, premières feuilles | 09–19 | Petites plantes, rangs bien visibles |
| Plantes qui se touchent | 20–39 | Les rangs se ferment (indiquer environ le % : 30, 50, 90) |
| Boutons floraux | 50–59 | Boutons en haut des tiges |
| Floraison | 60–69 | Fleurs ouvertes (peut manquer par forte chaleur) |
| Feuillage qui jaunit | 80–93 | Plus de la moitié des feuilles jaunes |
| Fanes sèches ou récolté | 95–99 | Tiges sèches, ou champ récolté |

Questions de visite tirées de l'article, à garder courtes et à valider avec la coopérative :
- Butté ? (oui ou non). Buttage recommandé quand les plantes font 15 à 20 cm.
- Tubercules verts visibles ? (signe de plantation trop superficielle ou de buttage insuffisant)
- Feuilles mangées ? Environ quel % ? (seuil d'intervention de l'article : 10 % de défoliation)
- Taches sur les feuilles ? (alternariose, mildiou)
- Irrigation interrompue depuis la dernière visite ?

### 4.2 Tableau de bord web

- **Fiche d'un champ.** Afficher, sous le statut, le **stade BBCH probable** et le **conseil du stade** (une phrase, tirée du §2), par exemple : « Tubérisation probable (J+45) : besoin en eau maximal, 80 à 90 % de la capacité au champ. » C'est du texte statique choisi selon le statut et le nombre de jours. Pas de calcul nouveau.
- **Liste des champs.** Ordre de tri utile pour la coopérative :
  1. `no_emergence` ;
  2. `ndvi_drop` entre J+30 et J+70 (tubérisation) ;
  3. le reste.
- **Chiffres clés.** Une ligne « prêts à récolter » et « récoltés » par commune (§2.9).
- **Courbe NDVI.** Ombrer les périodes de stade (§3.4) derrière la courbe attendue, pour que la courbe se lise sans connaître le NDVI.

### 4.3 Worker satellite

- Ordre recommandé, du moins cher au plus cher : seuil « prêt à récolter » → MSAVI stocké → NDMI (bande B11) → alerte de retard. Voir §3.3.
- Toute nouvelle constante va en tête de `workers/sat/sat/status.py`, avec un commentaire qui cite ce document.
- Ne changer aucun seuil existant tant que les premiers champs réels n'ont pas été comparés aux observations de terrain.

---

## 5. Chiffres de référence de l'article [EOS]

| Thème | Valeur |
|---|---|
| Durée germination–levée | 25 à 40 jours ; germes en surface en 2 à 4 semaines |
| Profondeur de plantation | 6 à 8 cm au-dessus du tubercule ; jusqu'à 10 cm en sol sableux léger |
| Espacement sur le rang | 15 à 35 cm (le plus courant : 20 à 30 cm) |
| Buttage contre le gel | Plantes de 15 à 20 cm |
| Eau, germination | 3,5 à 21 mm par semaine ; éviter l'excès |
| Eau, élongation (30–39) | 13 mm par semaine au départ, puis +13 mm chaque semaine |
| Humidité du sol, élongation | 70 à 80 % de la capacité au champ ; stress sous 65 % |
| Humidité du sol, tubérisation | 80 à 90 % de la capacité au champ |
| Eau, tubérisation, sol sableux | 35 à 63 mm par semaine, souvent un arrosage par jour |
| Humidité du sol, floraison | Au-dessus de 65 % de la capacité au champ ; 70 % des racines dans les 30 premiers cm |
| Début de la tubérisation | 2 à 4 semaines après la levée |
| Floraison | 60 à 70 jours après la plantation |
| Début de la sénescence | 80 à 100 jours après la levée |
| NDVI « prêt à récolter » | 0,30 à 0,35 |
| Doryphore | Traiter à 10 % de défoliation ; insecticide quand 15 à 30 % des œufs ont éclos ; inspection deux fois par semaine |
| Distance aux solanacées | Au moins 200 m d'un champ de solanacées de l'année précédente |
| Température de récolte | 7 à 15 °C |
| Séchage après récolte | 2 à 3 heures à l'ombre |
| Risque de maladie (EOS) | 16 maladies, trois niveaux |

Maladies et ravageurs cités : doryphore, *Rhizoctonia* (après orge), alternariose, mildiou, flétrissement fusarien, pourriture aqueuse, pourriture rose, *sugar end* (trouble physiologique).

## 6. Références citées par l'article

1. *Large Scale Potato Growing in Ukraine*, Agroberichten Buitenland (Pays-Bas), 2021.
2. Kacheyo, O. C. et al. (2020). *Augmented descriptions of growth and development stages of potato (Solanum tuberosum L.) grown from different types of planting material.* Annals of Applied Biology, 178(3). <https://doi.org/10.1111/aab.12661>
3. Grzebisz, W. et al. (2018). *The early prognosis of tuber yield based on nitrogen status in potato tops.* Plant, Soil and Environment, 64(11), 539–545. <https://doi.org/10.17221/388/2018-PSE>
4. *A Guide To Potato Production And Postharvest Management In Kenya*, Kenya Horticulture Competitiveness Project, 2013.

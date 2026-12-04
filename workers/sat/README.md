# workers/sat : suivi satellite NDVI (Sentinel-2)

Pour chaque champ relevé, le worker lit les images Sentinel-2 L2A de Microsoft Planetary Computer (accès anonyme) depuis la date de semis moins 15 jours. Il en tire une valeur de NDVI par image claire, mesurée sur le contour moins une marge de 5 m, puis il calcule le statut du champ et ses alertes (`sat/status.py`, NOTE-CADRAGE.md §4).

- **Quand ?** Tout de suite après un nouveau contour ou une nouvelle date de semis (déclencheur en base), puis une fois par jour pour tous les champs (après `SAT_DAILY_HOUR_UTC`, 4 h par défaut). Les images déjà mesurées ne sont pas relues.
- **Statuts** : en attente d'images, semé / sol nu, levée, en croissance, pic, sénescence, prêt à récolter (NDVI ≤ 0,35 après le pic), récolté (sol nu sur deux images claires de suite).
- **Alertes** : pas de levée à J+35 ; chute de NDVI de plus de 0,15 entre deux images claires avant J+80 ; champ déjà vert au semis.
- **Récolte non déclarée** (spec #53, ADR-0007) : NDVI gardé **pixel par pixel** (`ndvi_points.px`). Un pixel vert au pic (≥ 0,45) redevenu sol nu (≤ 0,25) est dénudé. Au moins 15 % du champ et 5 pixels dénudés sur une image claire, sans récolte déclarée par un agent dans les 14 jours avant : alerte, dite **prématurée** plus de 15 jours avant la fin du cycle de la variété (`varieties.cycle_days`, 90 par défaut ; colonne `cycle_jours` de `scripts/load-lists.mjs`). Un défanage noté la suspend jusqu'à la récolte prévue + 7 jours. Les récoltes et défanages viennent de `field_harvest_events()` (visites de suivi, spec #54). Une image mesurée avant le NDVI par pixel est relue une fois.
- **Visites automatiques** (spec #54) : après chaque calcul, `plan_auto_visits()` prévoit une visite de récolte quand le champ devient prêt à récolter (ou récolté), et une visite de vérification à 2 jours pour chaque nouvelle récolte non déclarée, confiée à l'agent de suivi du champ. Une visite reçue relance le calcul du champ.
- **Courriel d'alertes** (spec #55, `sat/courriel.py`) : chaque matin, une fois le calcul quotidien fini, les nouvelles récoltes non déclarées partent aux comptes admin et coordinateur qui ont une adresse ; une alerte envoyée ne l'est jamais deux fois (`alert_emails`). Réglage : `docs/DEPLOIEMENT.md` §8.
- **Suivi indicatif** : champ de moins de 0,1 ha, ou marge de 5 m impossible (aucun pixel restant).
- Les seuils sont des constantes en tête de `sat/status.py`, à recalibrer sur les premiers champs. Repères agronomiques (stades BBCH, eau, NDVI de récolte) : `docs/connaissances/pomme-de-terre-stades.md`.

## Essai local sur un carré, sans base

```bash
pip install -r requirements.txt
python -m sat.scenes 15.135 -16.86 2026-10-20 150   # lat, lng, date de semis, côté en mètres
```

## Tests

```bash
pip install pytest
python -m pytest -q                      # statut (fonction pure)
DATABASE_URL=postgres://… python -m pytest -q   # + worker contre PostGIS (schéma appliqué par apps/web/scripts/migrate.mjs)
```

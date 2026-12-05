"""Statut et alertes d'un champ de pomme de terre à partir de sa série NDVI (NOTE-CADRAGE.md §4).

Fonction pure, sans réseau ni base : `field_status(sown_on, series, today, area_ha, buffered)`.
La pomme de terre se cultive en contre-saison froide irriguée : sol nu au semis, levée vers J+20 à J+30,
pic vers J+50 à J+70, sénescence ensuite, récolte vers J+90 à J+110.

Les seuils sont des constantes du module : on les recalibrera sur les premiers champs suivis.

Récoltes (spec #53, ADR-0007, docs/connaissances/pomme-de-terre-stades.md §2.9) : chaque image claire peut porter
le NDVI de chaque pixel (`px`). Un pixel vert au pic (≥ 0,45) redevenu sol nu (≤ 0,25) est **dénudé** ; la
**surface dénudée** est leur part parmi les pixels verts. Une surface dénudée d'au moins 15 % (et 5 pixels) sans
récolte déclarée donne l'alerte « récolte non déclarée », dite prématurée avant la fin du cycle moins 15 jours.
"""

from __future__ import annotations

from datetime import date, timedelta

BARE_MAX = 0.25          # au-dessous : sol nu (ou culture pas encore levée)
GROWTH_MIN = 0.45        # au-dessus : couvert bien installé
PEAK_MARGIN = 0.05       # à moins de 0,05 du maximum observé : pic
PEAK_MIN_DAY = 40        # pas de pic avant J+40
SENESCENCE_DROP = 0.10   # baisse sous le pic qui signe la sénescence
EMERGENCE_DEADLINE = 35  # pas de levée à J+35 : alerte
DROP_ALERT = 0.15        # chute entre deux images claires consécutives : alerte
DROP_ALERT_UNTIL = 80    # … hors fin de cycle (avant J+80)
GREEN_AT_SOWING = 0.40   # déjà vert au semis : alerte
SOWING_WINDOW = 10       # image « au semis » : à ±10 jours
LOOKBACK = 15            # la série commence 15 jours avant le semis
INDICATIVE_HA = 0.1      # au-dessous : suivi indicatif (trop peu de pixels Sentinel-2)
READY_MAX = 0.35         # après le pic, NDVI moyen à 0,35 ou moins : prêt à récolter (EOS : 0,30–0,35)
PIXEL_GREEN = 0.45       # pixel vert au pic
PIXEL_BARE = 0.25        # pixel redevenu sol nu
HARVEST_MIN_PCT = 15.0   # surface dénudée qui déclenche l'alerte de récolte non déclarée
HARVEST_MIN_PIXELS = 5   # … et au moins autant de pixels dénudés
MIN_SEEN = 0.5           # part des pixels verts visibles sur l'image pour la juger
DECLARED_BEFORE = 14     # une récolte déclarée jusqu'à 14 jours avant l'image couvre la surface dénudée
EARLY_MARGIN = 15        # prématurée : plus de 15 jours avant la fin du cycle
HAULM_GRACE = 7          # défanage : alerte suspendue jusqu'à la récolte prévue + 7 jours
DEFAULT_CYCLE = 90
SLOW_GROWTH_FROM = 40    # croissance en retard (spec #57) : image claire entre J+40…
SLOW_GROWTH_UNTIL = 60   # … et J+60
SLOW_GROWTH_GAP = 0.15   # … à plus de 0,15 sous la courbe attendue ; alerte activée seulement après calibration

# Courbe NDVI attendue (jour depuis le semis, NDVI) : la même que apps/web/lib/expected.ts (test de cohérence).
# À recalibrer avec `python -m sat.calibrate` quand au moins 30 champs ont dépassé J+60.
EXPECTED_KNOTS = [(-15, 0.15), (0, 0.15), (20, 0.2), (30, 0.35), (50, 0.7), (70, 0.72), (90, 0.5), (110, 0.3)]

STATUSES = ("waiting", "bare", "emergence", "growth", "peak", "senescence", "ready", "harvested")


def expected_ndvi(day: float) -> float:
    """NDVI attendu à J+day (interpolation linéaire entre les points de la courbe)."""
    k = EXPECTED_KNOTS
    if day <= k[0][0]:
        return k[0][1]
    for (d0, v0), (d1, v1) in zip(k, k[1:]):
        if day <= d1:
            return v0 + (v1 - v0) * (day - d0) / (d1 - d0)
    return k[-1][1]


def _fr(x: float) -> str:
    return f"{x:.2f}".replace(".", ",")


def _d(v) -> date:
    return v if isinstance(v, date) else date.fromisoformat(str(v)[:10])


def _bare_shares(after: list[dict], indicative: bool) -> list[tuple[dict, float, int]]:
    """Surface dénudée de chaque image claire : [(image, %, pixels dénudés)].

    Pixel par pixel quand les images portent `px` (pic de chaque pixel sur les images précédentes), sinon, et
    toujours pour un champ indicatif, d'après le NDVI moyen (champ entier nu après un pic, ou rien)."""
    out = []
    peak_px: dict[str, float] = {}
    peak_mean = 0.0
    for p in after:
        px = p.get("px")
        if px and not indicative:
            for k, v in px.items():
                if v is not None and v > peak_px.get(k, -1.0):
                    peak_px[k] = float(v)
            green = [k for k, v in peak_px.items() if v >= PIXEL_GREEN]
            seen = [k for k in green if px.get(k) is not None]
            if green and len(seen) >= MIN_SEEN * len(green):
                bare = sum(1 for k in seen if px[k] <= PIXEL_BARE)
                out.append((p, 100.0 * bare / len(seen), bare))
                continue
        peak_mean = max(peak_mean, p["ndvi"])
        whole = peak_mean >= GROWTH_MIN and p["ndvi"] <= PIXEL_BARE
        n = int(p.get("pixels") or 0)
        out.append((p, 100.0 if whole else 0.0, n if whole else 0))
    return out


def _harvest_alert(shares, sown: date | None, today: date, cycle_days: int, events: list[dict]) -> dict | None:
    """Alerte « récolte non déclarée » d'après les surfaces dénudées et les récoltes déclarées ou défanages."""
    ev = [{"kind": e["kind"], "on": _d(e["on_date"]) if e.get("on_date") else None,
           "planned": _d(e["planned_on"]) if e.get("planned_on") else None} for e in events or []]
    if any(e["kind"] == "harvest_full" for e in ev):
        return None
    for e in ev:
        if e["kind"] == "haulm_killing" and e["planned"] and today <= e["planned"] + timedelta(days=HAULM_GRACE):
            return None
    partials = sorted(e["on"] for e in ev if e["kind"] == "harvest_partial" and e["on"])
    covered = 0.0   # surface dénudée déjà couverte par une récolte partielle déclarée
    hit = None
    for p, pct, n in shares:
        # Une récolte partielle déclarée au plus 14 jours avant l'image, ou après (agent hors ligne), couvre ce qui
        # est dénudé à cette date ; une hausse de 15 points au-delà relance l'alerte.
        if any(x >= p["date"] - timedelta(days=DECLARED_BEFORE) for x in partials):
            covered = max(covered, pct)
            continue
        if pct - covered >= HARVEST_MIN_PCT and n >= HARVEST_MIN_PIXELS:
            hit = (p, pct)
            break
    if not hit:
        return None
    p, pct = hit
    day = (p["date"] - sown).days if sown else None
    early = day is not None and day < cycle_days - EARLY_MARGIN
    when = p["date"].strftime("%d/%m/%Y")
    title = "Récolte prématurée non déclarée" if early else "Récolte non déclarée"
    cycle = f", cycle de {cycle_days} jours" if early else ""
    return {"code": "undeclared_harvest", "early": early, "bare_pct": round(pct), "date": p["date"].isoformat(), "day": day,
            "message": f"{title} : {round(pct)} % du champ dénudé le {when}"
                       f"{f' (J+{day}{cycle})' if day is not None else ''}, à vérifier sur le terrain"}


def field_status(sown_on: date | str | None, series: list[dict], today: date, area_ha: float | None = None,
                 buffered: bool = True, cycle_days: int = DEFAULT_CYCLE, harvest_events: list[dict] | None = None,
                 slow_growth: bool = False) -> dict:
    """`series` : [{date, ndvi (None si nuageux), px (NDVI par pixel, facultatif), …}]. `harvest_events` :
    [{kind: harvest_partial | harvest_full | haulm_killing, on_date, planned_on}]. Renvoie statut, jours depuis
    le semis, dernier NDVI, pic, durée verte, surface dénudée, suivi indicatif et alertes [{code, message, …}].
    `slow_growth` : alerte « croissance en retard », seulement une fois la courbe attendue calibrée (spec #57)."""
    sown = _d(sown_on) if sown_on else None
    clear = sorted(({"date": _d(p["date"]), "ndvi": float(p["ndvi"]), "px": p.get("px"), "pixels": p.get("pixels")}
                    for p in series if p.get("ndvi") is not None),
                   key=lambda p: p["date"])
    if sown:
        clear = [p for p in clear if p["date"] >= sown - timedelta(days=LOOKBACK)]
    days = (today - sown).days if sown else None
    after = [p for p in clear if not sown or p["date"] >= sown]
    indicative = (area_ha is not None and area_ha < INDICATIVE_HA) or not buffered

    out = {
        "status": "waiting",
        "days_since_sowing": days,
        "last_ndvi": round(after[-1]["ndvi"], 4) if after else None,
        "last_scene_date": after[-1]["date"].isoformat() if after else None,
        "peak_ndvi": round(max(p["ndvi"] for p in after), 4) if after else None,
        "indicative": indicative,
        "bare_pct": None,
        "green_days": None,
        "alerts": [],
    }

    def day_of(p) -> int | None:
        return (p["date"] - sown).days if sown else None

    # Alerte : déjà vert au semis (image claire la plus proche du semis, à ±10 jours).
    if sown:
        near = [p for p in clear if abs((p["date"] - sown).days) <= SOWING_WINDOW]
        if near:
            p = min(near, key=lambda p: abs((p["date"] - sown).days))
            if p["ndvi"] > GREEN_AT_SOWING:
                out["alerts"].append({"code": "green_at_sowing",
                                      "message": f"Champ déjà vert au semis (NDVI {_fr(p['ndvi'])} le {p['date'].strftime('%d/%m/%Y')}) : "
                                                 "date de semis ou contour à vérifier"})

    if not after:
        return out

    # Durée verte (spec #57) : jours entre la première et la dernière image claire à NDVI ≥ 0,45, gardée pour
    # estimer le rendement à la campagne suivante avec le pic et les poids récoltés.
    green = [p["date"] for p in after if p["ndvi"] >= GROWTH_MIN]
    out["green_days"] = (green[-1] - green[0]).days if green else None

    last = after[-1]["ndvi"]
    peak_p = max(after, key=lambda p: p["ndvi"])
    peak = peak_p["ndvi"]
    rising = len(after) >= 2 and last > after[-2]["ndvi"]
    # Encore en nette montée (plus que la marge du pic depuis l'image précédente) : pas encore le pic.
    still_rising = len(after) >= 2 and last - after[-2]["ndvi"] >= PEAK_MARGIN

    past_peak = peak >= GROWTH_MIN and after[-1]["date"] > peak_p["date"]
    if past_peak and len(after) >= 2 and after[-2]["date"] > peak_p["date"] and last <= BARE_MAX and after[-2]["ndvi"] <= BARE_MAX:
        status = "harvested"
    elif past_peak and last <= READY_MAX:
        status = "ready"
    elif past_peak and last <= peak - SENESCENCE_DROP:
        status = "senescence"
    # Sans date de semis, un pic se reconnaît à un plateau (deux images claires près du maximum).
    elif peak >= GROWTH_MIN and last >= peak - PEAK_MARGIN and not still_rising and (
            days >= PEAK_MIN_DAY if days is not None else len(after) >= 2 and after[-2]["ndvi"] >= peak - PEAK_MARGIN):
        status = "peak"
    elif last >= GROWTH_MIN or (days is not None and days >= 30 and last >= BARE_MAX and rising):
        status = "growth"
    elif last >= BARE_MAX:
        status = "emergence"
    else:
        status = "bare"
    out["status"] = status

    # Alerte : pas de levée à J+35.
    if days is not None and days >= EMERGENCE_DEADLINE and peak < BARE_MAX:
        out["alerts"].append({"code": "no_emergence",
                              "message": f"Pas de levée à J+{days} (NDVI maximal {_fr(peak)}) : semis non fait, échec ou mauvais contour"})

    shares = _bare_shares(after, indicative)
    out["bare_pct"] = round(shares[-1][1], 1) if shares else None
    harvest = _harvest_alert(shares, sown, today, cycle_days, harvest_events or [])
    if harvest:
        out["alerts"].append(harvest)
        return out   # la chute de NDVI qui accompagne une récolte n'est pas une seconde alerte

    # Alerte : croissance en retard, d'après la dernière image claire entre J+40 et J+60 (après calibration).
    if slow_growth and sown:
        window = [p for p in after if SLOW_GROWTH_FROM <= day_of(p) <= SLOW_GROWTH_UNTIL]
        if window:
            p = window[-1]
            d = day_of(p)
            gap = expected_ndvi(d) - p["ndvi"]
            if gap > SLOW_GROWTH_GAP:
                out["alerts"].append({"code": "slow_growth", "day": d,
                                      "message": f"Croissance en retard : NDVI {_fr(p['ndvi'])} à J+{d}, {_fr(gap)} sous la courbe attendue, "
                                                 "à vérifier (irrigation, levée, maladie)"})

    # Alerte : chute de NDVI entre deux images claires consécutives, hors fin de cycle.
    for a, b in zip(after, after[1:]):
        drop = a["ndvi"] - b["ndvi"]
        db = day_of(b)
        if drop > DROP_ALERT and (db is None or db < DROP_ALERT_UNTIL):
            # « day » : jour de l'image depuis le semis, pour trier les chutes en pleine tubérisation (spec #52).
            out["alerts"].append({"code": "ndvi_drop", "day": db,
                                  "message": f"Chute de NDVI de {_fr(drop)} entre le {a['date'].strftime('%d/%m')} et le "
                                             f"{b['date'].strftime('%d/%m/%Y')} : stress hydrique ou maladie, à vérifier"})
            break
    return out

"""Courbe attendue, croissance en retard, durée verte et calibration (spec #57)."""

import re
from datetime import date, timedelta
from pathlib import Path

from sat.calibrate import calibrate, report
from sat.status import EXPECTED_KNOTS, expected_ndvi, field_status

SOWN = date(2026, 11, 15)


def serie(*pairs):
    return [{"date": (SOWN + timedelta(days=d)).isoformat(), "ndvi": v} for d, v in pairs]


def test_meme_courbe_que_le_tableau_de_bord():
    ts = (Path(__file__).resolve().parents[3] / "apps/web/lib/expected.ts").read_text()
    knots = [(int(d), float(v)) for d, v in re.findall(r"\[(-?\d+),\s*([\d.]+)\]", ts.split("KNOTS")[1].split("];")[0])]
    assert knots == EXPECTED_KNOTS
    assert round(expected_ndvi(40), 3) == 0.525
    assert expected_ndvi(-30) == 0.15 and expected_ndvi(200) == 0.3


def test_croissance_en_retard_seulement_apres_calibration():
    s = serie((5, 0.13), (30, 0.3), (50, 0.45))
    assert [a["code"] for a in field_status(SOWN, s, SOWN + timedelta(days=51))["alerts"]] == []
    r = field_status(SOWN, s, SOWN + timedelta(days=51), slow_growth=True)
    a = next(a for a in r["alerts"] if a["code"] == "slow_growth")
    assert a["day"] == 50
    assert a["message"] == "Croissance en retard : NDVI 0,45 à J+50, 0,25 sous la courbe attendue, à vérifier (irrigation, levée, maladie)"
    # Sur la courbe, ou hors de la fenêtre J+40 à J+60 : pas d'alerte.
    assert field_status(SOWN, serie((5, 0.13), (50, 0.62)), SOWN + timedelta(days=51), slow_growth=True)["alerts"] == []
    assert field_status(SOWN, serie((5, 0.13), (30, 0.3), (35, 0.32)), SOWN + timedelta(days=36), slow_growth=True)["alerts"] == []


def test_duree_verte():
    r = field_status(SOWN, serie((5, 0.13), (35, 0.5), (45, None), (60, 0.75), (80, 0.48), (95, 0.3)), SOWN + timedelta(days=96))
    assert r["green_days"] == 45
    assert field_status(SOWN, serie((5, 0.13)), SOWN + timedelta(days=6))["green_days"] is None


def fake_campaign(n, shift=0.0):
    pts = []
    for i in range(n):
        for d in range(0, 96, 5):
            pts.append((f"champ-{i}", d + i % 3, expected_ndvi(d) + shift + (i % 5 - 2) * 0.01))
    return pts


def test_calibration_attend_30_champs_apres_j60():
    r = calibrate(fake_campaign(12))
    assert r["fields"] == 12 and r["ready"] is False
    assert "Pas encore assez de champs" in report(r)


def test_calibration_propose_la_courbe_reelle_sans_donnees_personnelles():
    r = calibrate(fake_campaign(40, shift=-0.08))
    assert r["ready"] and r["fields"] == 40
    b50 = next(b for b in r["bins"] if b["day"] == 50)
    assert b50["fields"] == 40
    assert abs(b50["gap"] + 0.08) < 0.03, "courbe réelle 0,08 sous l'attendue"
    k50 = next(k for k in r["knots"] if k["day"] == 50)
    assert k50["current"] == 0.7 and abs(k50["proposed"] - 0.62) < 0.03
    out = report(r)
    assert "champ-" not in out, "aucun identifiant de champ dans la sortie"
    assert "SAT_SLOW_GROWTH=1" in out

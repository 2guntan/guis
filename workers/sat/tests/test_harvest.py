"""Surveillance des récoltes non déclarées (spec #53, ADR-0007) : fonction pure, pixels simulés."""
from datetime import date, timedelta

from sat.status import field_status

SOWN = date(2026, 11, 15)
N = 100   # pixels du champ (environ 1 ha)


def scene(day, green=0.7, bare=0, bare_value=0.15, missing=0):
    """Image claire : `bare` pixels dénudés, `missing` pixels masqués (nuage), le reste à `green`."""
    px = {}
    for i in range(N):
        if i < missing:
            continue
        px[f"32628:{i}:0"] = bare_value if i >= N - bare else green
    vals = list(px.values())
    return {"date": (SOWN + timedelta(days=day)).isoformat(), "ndvi": sum(vals) / len(vals), "px": px, "pixels": len(px)}


def grow():
    """Levée puis pic normal jusqu'à J+60."""
    return [scene(5, 0.14), scene(25, 0.30), scene(40, 0.60), scene(50, 0.72), scene(60, 0.73)]


def run(series, day, **kw):
    return field_status(SOWN, series, SOWN + timedelta(days=day), area_ha=1.0, **kw)


def alert(r):
    return next((a for a in r["alerts"] if a["code"] == "undeclared_harvest"), None)


def test_rien_a_signaler_pendant_la_croissance():
    r = run(grow(), 61)
    assert alert(r) is None
    assert r["bare_pct"] == 0


def test_recolte_partielle_de_nuit_20_pour_cent_prematuree():
    r = run(grow() + [scene(65, 0.73, bare=20)], 66)
    a = alert(r)
    assert a and a["early"] is True and a["bare_pct"] == 20 and a["day"] == 65
    assert a["message"].startswith("Récolte prématurée non déclarée : 20 % du champ dénudé")
    assert "cycle de 90 jours" in a["message"] and "à vérifier" in a["message"]
    assert "vol" not in a["message"].lower()
    assert r["bare_pct"] == 20.0


def test_moins_de_15_pour_cent_pas_d_alerte():
    assert alert(run(grow() + [scene(65, 0.73, bare=10)], 66)) is None


def test_moins_de_5_pixels_pas_d_alerte():
    # Petit champ : 20 % mais 4 pixels seulement.
    global N
    old, N = N, 20
    try:
        assert alert(run(grow() + [scene(65, 0.73, bare=4)], 66)) is None
    finally:
        N = old


def test_recolte_a_la_date_normale_non_prematuree():
    s = grow() + [scene(80, 0.5), scene(88, 0.5, bare=60)]
    a = alert(run(s, 90))
    assert a and a["early"] is False
    assert a["message"].startswith("Récolte non déclarée : 60 %")


def test_cycle_de_la_variete():
    s = grow() + [scene(70, 0.6, bare=40)]
    assert alert(run(s, 71, cycle_days=90))["early"] is True        # 70 < 75
    assert alert(run(s, 71, cycle_days=80))["early"] is False       # 70 ≥ 65


def test_recolte_declaree_avant_ou_apres_ferme_l_alerte():
    s = grow() + [scene(85, 0.6, bare=100)]
    before = [{"kind": "harvest_full", "on_date": SOWN + timedelta(days=80)}]
    assert alert(run(s, 86, harvest_events=before)) is None
    late_sync = [{"kind": "harvest_full", "on_date": SOWN + timedelta(days=92)}]
    assert alert(run(s, 93, harvest_events=late_sync)) is None


def test_recolte_partielle_declaree_puis_nouvelle_hausse():
    events = [{"kind": "harvest_partial", "on_date": SOWN + timedelta(days=78)}]
    s = grow() + [scene(80, 0.7, bare=30)]
    assert alert(run(s, 81, harvest_events=events)) is None
    s += [scene(95, 0.7, bare=40)]                                   # +10 points : rien
    assert alert(run(s, 96, harvest_events=events)) is None
    s += [scene(100, 0.7, bare=50)]                                  # +20 points : alerte
    a = alert(run(s, 101, harvest_events=events))
    assert a and a["bare_pct"] == 50


def test_defanage_suspend_l_alerte_jusqu_a_la_recolte_prevue_plus_7_jours():
    events = [{"kind": "haulm_killing", "on_date": SOWN + timedelta(days=80), "planned_on": SOWN + timedelta(days=95)}]
    s = grow() + [scene(85, 0.6, bare=100)]
    assert alert(run(s, 100, harvest_events=events)) is None
    assert alert(run(s, 103, harvest_events=events)) is not None


def test_image_partiellement_masquee():
    # Moitié des pixels sous un nuage : la part est calculée sur les pixels visibles.
    a = alert(run(grow() + [scene(65, 0.73, bare=20, missing=50)], 66))
    assert a and a["bare_pct"] == 40
    # Trop peu de pixels visibles : l'image n'est pas jugée pixel par pixel.
    assert alert(run(grow() + [scene(65, 0.73, bare=20, missing=60)], 66)) is None


def test_champ_indicatif_juge_sur_le_ndvi_moyen():
    s = grow() + [scene(65, 0.73, bare=30)]
    r = field_status(SOWN, s, SOWN + timedelta(days=66), area_ha=0.05)
    assert r["indicative"] and alert(r) is None
    s += [scene(70, 0.2, bare=0)]
    assert alert(field_status(SOWN, s, SOWN + timedelta(days=71), area_ha=0.05))["bare_pct"] == 100


def test_images_anciennes_sans_pixels_ndvi_moyen():
    s = [{k: v for k, v in p.items() if k != "px"} for p in grow()] + [{"date": (SOWN + timedelta(days=70)).isoformat(), "ndvi": 0.18, "pixels": 100}]
    assert alert(run(s, 71))["bare_pct"] == 100


def test_pas_de_double_alerte_avec_la_chute_de_ndvi():
    r = run(grow() + [scene(65, 0.73, bare=40)], 66)
    assert [a["code"] for a in r["alerts"]] == ["undeclared_harvest"]


def test_statuts_pret_a_recolter_puis_recolte():
    s = grow() + [scene(85, 0.33)]
    assert run(s, 86)["status"] == "ready"
    s += [scene(90, 0.2), scene(95, 0.18)]
    assert run(s, 96)["status"] == "harvested"
    # Une seule image nue : pas encore « Récolté ».
    assert run(grow() + [scene(85, 0.2)], 86)["status"] == "ready"

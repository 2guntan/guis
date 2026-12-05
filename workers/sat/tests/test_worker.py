"""Le worker contre une vraie base PostGIS (DATABASE_URL), avec des scènes simulées : réclamer un travail,
écrire la série et le statut, terminer ou échouer le travail, enfiler le recalcul quotidien."""

import os
import uuid
from datetime import date, datetime, timedelta, timezone

import psycopg
import pytest
from psycopg.rows import dict_row

from sat import main

URL = os.environ.get("DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="DATABASE_URL absent : test du worker contre PostGIS ignoré")

SOWN = date(2026, 11, 1)
TODAY = SOWN + timedelta(days=40)


class Item:
    def __init__(self, d):
        self.id = f"S2_{d}"
        self.d = d


@pytest.fixture()
def conn():
    with psycopg.connect(URL, autocommit=True, row_factory=dict_row) as c:
        c.execute("truncate users, sessions, producers, seed_distributions, fields, ndvi_points, field_status, jobs, worker_state restart identity cascade")
        yield c


def add_field(conn, sown=SOWN, side=0.001):
    pid, fid = uuid.uuid4(), uuid.uuid4()
    conn.execute("insert into producers (id, last_name, first_name, consent_at) values (%s, 'Diop', 'Awa', now())", (pid,))
    conn.execute(
        """insert into fields (id, producer_id, sown_on, geom) values (%s, %s, %s,
           st_setsrid(st_makeenvelope(-16.95, 15.05, -16.95 + %s, 15.05 + %s), 4326))""", (fid, pid, sown, side, side))
    return fid


def fake(ndvi_by_day):
    def find(_g, start, end):
        return [Item(SOWN + timedelta(days=d)) for d in ndvi_by_day if start <= SOWN + timedelta(days=d) <= end]

    def read(item, _g):
        v = ndvi_by_day[(item.d - SOWN).days]
        if v == "panne":
            raise OSError("lecture COG impossible")
        return {"date": item.d.isoformat(), "ndvi": v, "cloud_pct": 0 if v is not None else 100, "pixels": 100, "buffered": True,
                "scene_id": item.id, "px": {f"32628:{i}:0": v for i in range(10)} if v is not None else None,
                "ndmi": round(v - 0.3, 4) if v is not None else None}
    return find, read


def test_un_nouveau_contour_est_calcule_et_le_travail_termine(conn):
    fid = add_field(conn)
    job = conn.execute("select * from claim_jobs('test', 5)").fetchone()
    assert job["field_id"] == fid
    find, read = fake({-5: 0.12, 5: 0.13, 20: None, 25: 0.31, 38: 0.55})
    main.run_job(conn, job, today=TODAY, find=find, read=read)
    pts = conn.execute("select scene_date, ndvi from ndvi_points where field_id = %s order by scene_date", (fid,)).fetchall()
    assert len(pts) == 5
    st = conn.execute("select * from field_status where field_id = %s", (fid,)).fetchone()
    assert (st["status"], st["days_since_sowing"], st["last_ndvi"], st["indicative"]) == ("growth", 40, pytest.approx(0.55), False)
    j = conn.execute("select status, result from jobs where id = %s", (job["id"],)).fetchone()
    assert j["status"] == "done"
    assert j["result"]["new_scenes"] == 5


def test_les_scenes_deja_mesurees_ne_sont_pas_relues(conn):
    fid = add_field(conn)
    find, read = fake({5: 0.13, 25: 0.31})
    main.run_job(conn, conn.execute("select * from claim_jobs('test', 5)").fetchone(), today=TODAY, find=find, read=read)
    conn.execute("select enqueue_field(%s)", (fid,))
    seen = []
    find2, _ = fake({5: 0.13, 25: 0.31, 35: 0.5})

    def find_skip(g, a, b):
        skip = {r["d"] for r in conn.execute("select scene_date::text as d from ndvi_points where field_id = %s", (fid,))}
        return [it for it in find2(g, a, b) if it.d.isoformat() not in skip]

    def read2(item, g):
        seen.append(item.d)
        return read(item, g) if (item.d - SOWN).days != 35 else {**read(Item(SOWN + timedelta(days=25)), g), "date": item.d.isoformat(), "ndvi": 0.5}
    main.run_job(conn, conn.execute("select * from claim_jobs('test', 5)").fetchone(), today=TODAY, find=find_skip, read=read2)
    assert seen == [SOWN + timedelta(days=35)]
    assert conn.execute("select count(*) as n from ndvi_points").fetchone()["n"] == 3


def test_toutes_les_scenes_illisibles_le_travail_est_rejoue(conn):
    add_field(conn)
    job = conn.execute("select * from claim_jobs('test', 5)").fetchone()
    find, read = fake({5: "panne", 10: "panne"})
    main.run_job(conn, job, today=TODAY, find=find, read=read)
    j = conn.execute("select status, last_error, run_after > now() as later from jobs where id = %s", (job["id"],)).fetchone()
    assert j["status"] == "queued"
    assert "aucune des 2 scènes" in j["last_error"]
    assert j["later"], "rejoué avec un délai"


def test_une_scene_illisible_n_arrete_pas_le_calcul(conn):
    add_field(conn)
    job = conn.execute("select * from claim_jobs('test', 5)").fetchone()
    find, read = fake({5: "panne", 10: 0.14})
    main.run_job(conn, job, today=TODAY, find=find, read=read)
    assert conn.execute("select status from jobs where id = %s", (job["id"],)).fetchone()["status"] == "done"


def test_un_nouveau_contour_efface_les_anciennes_mesures(conn):
    fid = add_field(conn)
    find, read = fake({5: 0.13})
    main.run_job(conn, conn.execute("select * from claim_jobs('test', 5)").fetchone(), today=TODAY, find=find, read=read)
    conn.execute("update fields set geom = st_setsrid(st_makeenvelope(-16.95, 15.05, -16.948, 15.052), 4326) where id = %s", (fid,))
    assert conn.execute("select count(*) as n from ndvi_points").fetchone()["n"] == 0
    assert conn.execute("select count(*) as n from jobs where status = 'queued'").fetchone()["n"] == 1


def test_petit_champ_suivi_indicatif(conn):
    add_field(conn, side=0.0002)   # ≈ 22 m de côté, 0,05 ha
    find, read = fake({5: 0.13})
    main.run_job(conn, conn.execute("select * from claim_jobs('test', 5)").fetchone(), today=TODAY, find=find, read=read)
    assert conn.execute("select indicative from field_status").fetchone()["indicative"] is True


def test_enfilement_quotidien_une_fois_par_jour(conn):
    add_field(conn)
    add_field(conn)
    conn.execute("update jobs set status = 'done'")
    morning = datetime(2026, 11, 24, 5, tzinfo=timezone.utc)
    assert main.daily(conn, datetime(2026, 11, 24, 2, tzinfo=timezone.utc)) is None, "pas avant l'heure prévue"
    assert main.daily(conn, morning) == 2
    assert main.daily(conn, morning + timedelta(hours=3)) is None, "une seule fois par jour"
    assert main.daily(conn, morning + timedelta(days=1)) == 0, "déjà en attente : rien de plus"


def test_image_claire_sans_pixels_relue_une_fois(conn):
    """Images mesurées avant le NDVI par pixel (spec #53) : relues une fois, puis plus jamais."""
    fid = add_field(conn)
    conn.execute("insert into ndvi_points (field_id, scene_date, ndvi, pixels) values (%s, %s, 0.13, 100)", (fid, SOWN + timedelta(days=5)))
    conn.execute("insert into ndvi_points (field_id, scene_date, ndvi) values (%s, %s, null)", (fid, SOWN + timedelta(days=10)))
    seen = []
    find, read = fake({5: 0.13, 10: None})

    def read2(item, g):
        seen.append((item.d - SOWN).days)
        return read(item, g)
    for _ in range(2):
        skip = main.skip_dates(conn, fid)
        conn.execute("select enqueue_field(%s)", (fid,))
        main.run_job(conn, conn.execute("select * from claim_jobs('test', 5)").fetchone(), today=TODAY,
                     find=lambda g, a, b: [it for it in find(g, a, b) if it.d.isoformat() not in skip], read=read2)
    assert seen == [5], "relue une seule fois ; l'image nuageuse n'est pas relue"
    assert conn.execute("select px is not null as ok from ndvi_points where scene_date = %s", (SOWN + timedelta(days=5),)).fetchone()["ok"]


def test_ndmi_garde_a_cote_du_ndvi(conn):
    fid = add_field(conn)
    find, read = fake({5: 0.13, 20: None, 25: 0.55})
    main.run_job(conn, conn.execute("select * from claim_jobs('test', 5)").fetchone(), today=TODAY, find=find, read=read)
    pts = conn.execute("select ndvi, ndmi, ndmi_read from ndvi_points where field_id = %s order by scene_date", (fid,)).fetchall()
    assert [(p["ndmi"] and round(p["ndmi"], 2), p["ndmi_read"]) for p in pts] == [(-0.17, True), (None, True), (0.25, True)]


def test_image_claire_d_avant_le_ndmi_relue_une_fois(conn):
    """Images mesurées avant le NDMI (spec #58) : relues une fois pour le remplir, puis plus jamais."""
    fid = add_field(conn)
    conn.execute("insert into ndvi_points (field_id, scene_date, ndvi, pixels, px) values (%s, %s, 0.13, 100, '{}')",
                 (fid, SOWN + timedelta(days=5)))
    seen = []
    find, read = fake({5: 0.13})

    def read2(item, g):
        seen.append((item.d - SOWN).days)
        return read(item, g)
    for _ in range(2):
        skip = main.skip_dates(conn, fid)
        conn.execute("select enqueue_field(%s)", (fid,))
        main.run_job(conn, conn.execute("select * from claim_jobs('test', 5)").fetchone(), today=TODAY,
                     find=lambda g, a, b: [it for it in find(g, a, b) if it.d.isoformat() not in skip], read=read2)
    assert seen == [5]
    assert conn.execute("select ndmi from ndvi_points").fetchone()["ndmi"] == pytest.approx(-0.17)


def test_recolte_non_declaree_ecrite_avec_le_cycle_de_la_variete(conn):
    fid = add_field(conn)
    pid = conn.execute("select producer_id from fields where id = %s", (fid,)).fetchone()["producer_id"]
    conn.execute("insert into varieties (name, cycle_days) values ('Précoce', 70) on conflict (name) do update set cycle_days = 70")
    conn.execute("insert into seed_distributions (id, producer_id, variety, quantity_kg) values (%s, %s, 'Précoce', 50)", (uuid.uuid4(), pid))
    assert conn.execute("select field_cycle_days(%s) as n", (fid,)).fetchone()["n"] == 70
    find, read = fake({5: 0.14, 30: 0.4, 45: 0.7, 55: 0.72, 60: 0.12})
    main.run_job(conn, conn.execute("select * from claim_jobs('test', 5)").fetchone(), today=SOWN + timedelta(days=61), find=find, read=read)
    st = conn.execute("select alerts, bare_pct from field_status where field_id = %s", (fid,)).fetchone()
    a = next(x for x in st["alerts"] if x["code"] == "undeclared_harvest")
    assert a["early"] is False, "J+60 ≥ 70 − 15 : pas prématurée pour une variété de 70 jours"
    assert st["bare_pct"] == 100


def test_visite_de_verification_prevue_puis_recolte_declaree(conn):
    """Spec #54 : une récolte non déclarée prévoit une visite de vérification ; la récolte déclarée dans une visite
    (lue par field_harvest_events) fait tomber l'alerte au calcul suivant, que la visite relance."""
    fid = add_field(conn)
    find, read = fake({5: 0.14, 30: 0.4, 45: 0.7, 55: 0.72, 60: 0.12})
    today = SOWN + timedelta(days=61)
    main.run_job(conn, conn.execute("select * from claim_jobs('test', 5)").fetchone(), today=today, find=find, read=read)
    pv = conn.execute("select reason, alert_date from planned_visits where field_id = %s order by reason", (fid,)).fetchall()
    assert [(p["reason"], p["alert_date"]) for p in pv] == [("harvest", None), ("verification", SOWN + timedelta(days=60))]

    vid = uuid.uuid4()
    conn.execute(
        """insert into visits (id, field_id, visited_at, proof, stage, harvest, bags, bag_kg, harvested_on, photo_id)
           values (%s, %s, now(), 'verified', 'dry', 'full', 40, 50, %s, %s)""", (vid, fid, SOWN + timedelta(days=59), uuid.uuid4()))
    assert {p["done_visit_id"] for p in conn.execute("select done_visit_id from planned_visits where field_id = %s", (fid,))} == {vid}
    job = conn.execute("select * from claim_jobs('test', 5)").fetchone()
    assert job and job["field_id"] == fid, "la visite relance le calcul du champ"
    main.run_job(conn, job, today=today, find=find, read=read)
    st = conn.execute("select alerts from field_status where field_id = %s", (fid,)).fetchone()
    assert "undeclared_harvest" not in [a["code"] for a in st["alerts"]]

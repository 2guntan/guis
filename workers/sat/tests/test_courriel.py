"""Courriel d'alertes quotidien (spec #55) contre une vraie base PostGIS, avec un faux serveur d'envoi."""

import os
import uuid
from datetime import datetime, timezone

import psycopg
import pytest
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from sat.courriel import daily_email

URL = os.environ.get("DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="DATABASE_URL absent : test du courriel contre PostGIS ignoré")

NOW = datetime(2027, 1, 20, 6, 0, tzinfo=timezone.utc)
ENV = {"SMTP_HOST": "smtp.exemple.test", "SMTP_FROM": "guis@exemple.test", "GUIS_DOMAIN": "guis.exemple.test"}


def alert(day=65, early=True, date="2027-01-19"):
    return {"code": "undeclared_harvest", "early": early, "bare_pct": 22.4, "day": day, "date": date,
            "message": "Récolte prématurée non déclarée : … à vérifier sur le terrain"}


@pytest.fixture()
def conn():
    with psycopg.connect(URL, autocommit=True, row_factory=dict_row) as c:
        c.execute("truncate users, sessions, producers, fields, field_status, jobs, worker_state, alert_emails restart identity cascade")
        c.execute("insert into worker_state (key, value) values ('daily', '2027-01-20')")
        for phone, role, email in [("221770000001", "coordinator", "president@exemple.test"), ("221770000002", "admin", "admin@exemple.test"),
                                   ("221770000003", "agent", "agent@exemple.test"), ("221770000004", "coordinator", None)]:
            c.execute("insert into users (phone, name, role, password_hash, email) values (%s, 'X', %s, 'x', %s)", (phone, role, email))
        yield c


def add(conn, alerts, last="Diop", village="Mpal", commune="Rao"):
    pid, fid = uuid.uuid4(), uuid.uuid4()
    conn.execute("insert into producers (id, last_name, first_name, village, commune, source) values (%s, %s, 'Awa', %s, %s, 'import')", (pid, last, village, commune))
    conn.execute("insert into fields (id, producer_id, name) values (%s, %s, 'Champ 1')", (fid, pid))
    conn.execute("insert into field_status (field_id, status, alerts) values (%s, 'harvested', %s)", (fid, Jsonb(alerts)))
    return fid


class Outbox:
    def __init__(self, fail=False):
        self.sent, self.fail = [], fail

    def __call__(self, cfg, to, subject, body):
        if self.fail:
            raise OSError("serveur d'envoi injoignable")
        self.sent.append((to, subject, body))


def test_nouvelles_alertes_envoyees_une_fois_aux_admins_et_coordinateurs(conn):
    fid = add(conn, [alert()])
    add(conn, [alert(early=False, day=88)], last="Fall")
    add(conn, [{"code": "ndvi_drop", "message": "Chute de NDVI"}], last="Ndiaye")
    box = Outbox()
    out = daily_email(conn, NOW, env=ENV, send=box)
    assert out == {"alertes": 2, "destinataires": 2, "envoye": True}
    to, subject, body = box.sent[0]
    assert to == ["admin@exemple.test", "president@exemple.test"], "ni agent, ni compte sans adresse"
    assert subject == "Guis : 2 récoltes non déclarées à vérifier, dont 1 prématurée"
    assert body.index("Awa DIOP") < body.index("Awa FALL"), "prématurées d'abord"
    assert "Mpal, commune de Rao" in body
    assert "Récolte prématurée non déclarée : 22 % du champ dénudé le 19/01/2027 (J+65), à vérifier." in body
    assert f"https://guis.exemple.test/champs/{fid}" in body
    assert "https://guis.exemple.test/rapport" in body
    assert "NDIAYE" not in body
    assert " vol" not in body.lower()

    assert daily_email(conn, NOW.replace(hour=9), env=ENV, send=box) is None, "un courriel par jour au plus"
    conn.execute("update worker_state set value = '2027-01-21' where key = 'daily'")
    out = daily_email(conn, NOW.replace(day=21), env=ENV, send=box)
    assert out["envoye"] is False and len(box.sent) == 1, "déjà envoyée : jamais renvoyée"


def test_attend_la_fin_du_calcul_quotidien(conn):
    fid = add(conn, [alert()])
    conn.execute("delete from worker_state")
    assert daily_email(conn, NOW, env=ENV, send=Outbox()) is None, "calcul quotidien pas encore enfilé"
    conn.execute("insert into worker_state (key, value) values ('daily', '2027-01-20')")
    conn.execute("insert into jobs (field_id) values (%s)", (fid,))
    assert daily_email(conn, NOW, env=ENV, send=Outbox()) is None, "des champs restent à calculer"
    assert daily_email(conn, NOW.replace(hour=7), env=ENV, send=Outbox())["envoye"] is True, "trois heures après : part quand même"


def test_alerte_vue_ou_nouvelle_image(conn):
    fid = add(conn, [alert()])
    conn.execute("insert into alert_reviews (field_id, code) values (%s, 'undeclared_harvest')", (fid,))
    assert daily_email(conn, NOW, env=ENV, send=Outbox())["alertes"] == 0, "marquée comme vue : pas envoyée"
    conn.execute("delete from alert_reviews")
    conn.execute("update field_status set alerts = %s where field_id = %s", (Jsonb([alert(date="2027-01-24", day=70)]), fid))
    box = Outbox()
    conn.execute("update worker_state set value = '2027-01-25' where key = 'daily'")
    assert daily_email(conn, NOW.replace(day=25), env=ENV, send=box)["envoye"] is True
    assert "24/01/2027" in box.sent[0][2]


def test_sans_serveur_d_envoi_rien_n_est_envoye(conn):
    add(conn, [alert()])
    logs = []
    out = daily_email(conn, NOW, env={}, send=Outbox(), log=lambda e, f=None, l="info": logs.append(e))
    assert out["envoye"] is False
    assert logs == ["courriel.non_configure"]
    assert conn.execute("select count(*) as n from alert_emails").fetchone()["n"] == 0


def test_serveur_d_envoi_en_panne_nouvel_essai_30_minutes_plus_tard(conn):
    add(conn, [alert()])
    assert daily_email(conn, NOW, env=ENV, send=Outbox(fail=True))["envoye"] is False
    assert conn.execute("select count(*) as n from alert_emails").fetchone()["n"] == 0
    assert daily_email(conn, NOW.replace(minute=10), env=ENV, send=Outbox()) is None
    box = Outbox()
    assert daily_email(conn, NOW.replace(minute=31), env=ENV, send=box)["envoye"] is True
    assert len(box.sent) == 1

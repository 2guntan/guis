"""Courriel d'alertes quotidien (spec 2guntan/guis#55, CONTEXT.md « Courriel d'alertes »).

Chaque matin, une fois le calcul quotidien fini, le worker envoie aux comptes admin et coordinateur actifs qui ont
une adresse les **nouvelles** récoltes non déclarées : une alerte (un champ, la date de son image) déjà envoyée ne
l'est jamais deux fois (`alert_emails`). Un courriel par jour au plus (`worker_state`, clé `email`). Formulation
« à vérifier ». Aucun envoi sans serveur d'envoi configuré (variables SMTP_*), seulement une ligne dans les logs.
"""

from __future__ import annotations

import os
import smtplib
import ssl
from datetime import date, datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Callable, Mapping

import psycopg

RETRY_MINUTES = 30          # serveur d'envoi en panne : nouvel essai 30 minutes plus tard
LATEST_DELAY_HOURS = 3      # calcul quotidien pas fini 3 heures après son début : le courriel part quand même

Sender = Callable[[Mapping[str, str], list[str], str, str], None]


def smtp_config(env: Mapping[str, str]) -> dict | None:
    """Serveur d'envoi réglé sur le VPS (jamais dans git) ; None s'il manque l'hôte ou l'expéditeur."""
    host, sender = env.get("SMTP_HOST", "").strip(), env.get("SMTP_FROM", "").strip()
    if not host or not sender:
        return None
    return {
        "host": host,
        "port": int(env.get("SMTP_PORT", "").strip() or "587"),
        "user": env.get("SMTP_USER", "").strip(),
        "password": env.get("SMTP_PASSWORD", ""),
        "from": sender,
        "tls": (env.get("SMTP_TLS", "").strip() or "starttls").lower(),   # starttls, ssl ou none
    }


def smtp_send(cfg: Mapping[str, str], to: list[str], subject: str, body: str) -> None:
    """Un message par destinataire (personne ne voit l'adresse des autres)."""
    ctx = ssl.create_default_context()
    if cfg["tls"] == "ssl":
        server = smtplib.SMTP_SSL(cfg["host"], int(cfg["port"]), context=ctx, timeout=30)
    else:
        server = smtplib.SMTP(cfg["host"], int(cfg["port"]), timeout=30)
    with server:
        if cfg["tls"] == "starttls":
            server.starttls(context=ctx)
        if cfg["user"]:
            server.login(cfg["user"], cfg["password"])
        for addr in to:
            msg = EmailMessage()
            msg["From"], msg["To"], msg["Subject"] = cfg["from"], addr, subject
            msg.set_content(body)
            server.send_message(msg)


def new_alerts(conn: psycopg.Connection) -> list[dict]:
    """Récoltes non déclarées encore à vérifier (pas marquées comme vues) et jamais envoyées, prématurées d'abord."""
    return conn.execute(
        """select f.id as field_id, f.name as field_name, p.first_name || ' ' || upper(p.last_name) as producer, p.village, p.commune,
                  a.value as alert, (a.value->>'date')::date as alert_date
             from field_status s
             join fields f on f.id = s.field_id
             join producers p on p.id = f.producer_id
             cross join lateral jsonb_array_elements(open_alerts(s.field_id, s.alerts)) a
            where a.value->>'code' = 'undeclared_harvest' and a.value->>'date' is not null
              and not exists (select 1 from alert_emails e where e.field_id = f.id and e.code = 'undeclared_harvest'
                                                             and e.alert_date = (a.value->>'date')::date)
            order by coalesce((a.value->>'early')::boolean, false) desc, p.commune nulls last, p.village nulls last, p.last_name""").fetchall()


def recipients(conn: psycopg.Connection) -> list[str]:
    return [r["email"] for r in conn.execute(
        "select email from users where active and role in ('admin', 'coordinator') and email is not null order by email")]


def _day(d: date) -> str:
    return d.strftime("%d/%m/%Y")


def compose(alerts: list[dict], base_url: str, today: date) -> tuple[str, str]:
    n = len(alerts)
    early = sum(1 for a in alerts if a["alert"].get("early"))
    subject = f"Guis : {n} récolte{'s' if n > 1 else ''} non déclarée{'s' if n > 1 else ''} à vérifier"
    if early:
        subject += f", dont {early} prématurée{'s' if early > 1 else ''}"
    lines = [
        "Bonjour,",
        "",
        f"Le suivi satellite du {_day(today)} voit {'ces champs' if n > 1 else 'ce champ'} en partie dénudé{'s' if n > 1 else ''}"
        " sans récolte déclarée par un agent. Une visite de vérification est prévue pour l'agent de suivi.",
        "",
    ]
    for a in alerts:
        al = a["alert"]
        where = ", ".join(x for x in [a["village"], f"commune de {a['commune']}" if a["commune"] else None] if x)
        what = f"{al.get('bare_pct', 0):.0f} % du champ dénudé le {_day(a['alert_date'])}"
        if al.get("day") is not None:
            what += f" (J+{al['day']})"
        tag = "Récolte prématurée non déclarée" if al.get("early") else "Récolte non déclarée"
        lines += [f"- {a['producer']}{f', {where}' if where else ''}", f"  {tag} : {what}, à vérifier.", f"  {base_url}/champs/{a['field_id']}", ""]
    lines += [f"Rapport de la campagne : {base_url}/rapport", "", "Ce courriel est envoyé chaque matin par Guis quand il y a du nouveau."]
    return subject, "\n".join(lines)


def _state(conn: psycopg.Connection, key: str) -> str | None:
    row = conn.execute("select value from worker_state where key = %s", (key,)).fetchone()
    return row["value"] if row else None


def _set_state(conn: psycopg.Connection, key: str, value: str) -> None:
    conn.execute("""insert into worker_state (key, value) values (%s, %s)
                    on conflict (key) do update set value = excluded.value, updated_at = now()""", (key, value))


def daily_ready(conn: psycopg.Connection, now: datetime, daily_hour: int) -> bool:
    """Le calcul quotidien du jour est fini : enfilé aujourd'hui, plus aucun champ à calculer maintenant
    (les travaux rejoués plus tard n'attendent pas), ou commencé depuis plus de 3 heures."""
    if now.hour < daily_hour or _state(conn, "daily") != now.date().isoformat():
        return False
    if now.hour >= daily_hour + LATEST_DELAY_HOURS:
        return True
    busy = conn.execute("select exists (select 1 from jobs where status = 'running' or (status = 'queued' and run_after <= now())) as b").fetchone()["b"]
    return not busy


def daily_email(conn: psycopg.Connection, now: datetime | None = None, daily_hour: int = 4,
                env: Mapping[str, str] | None = None, send: Sender = smtp_send, log=None) -> dict | None:
    """Envoie le courriel d'alertes du jour s'il est temps et qu'il ne l'a pas déjà été. Rend ce qui a été fait, ou None."""
    now = now or datetime.now(timezone.utc)
    env = os.environ if env is None else env
    log = log or (lambda *_a, **_k: None)
    today = now.date().isoformat()
    if _state(conn, "email") == today or not daily_ready(conn, now, daily_hour):
        return None
    retry = _state(conn, "email_retry")
    if retry and datetime.fromisoformat(retry) > now:
        return None
    alerts = new_alerts(conn)
    to = recipients(conn)
    cfg = smtp_config(env)
    if not alerts or not to or cfg is None:
        _set_state(conn, "email", today)
        out = {"alertes": len(alerts), "destinataires": len(to), "envoye": False}
        if alerts and cfg is None:
            log("courriel.non_configure", {**out, "info": "SMTP_HOST et SMTP_FROM absents : aucun courriel envoyé"}, "warning")
        elif alerts and not to:
            log("courriel.sans_destinataire", {**out, "info": "aucun compte admin ou coordinateur avec une adresse"}, "warning")
        return out
    domain = env.get("GUIS_DOMAIN", "").strip() or "localhost"
    base = env.get("GUIS_PUBLIC_URL", "").strip().rstrip("/") or f"https://{domain}"
    subject, body = compose(alerts, base, now.date())
    try:
        send(cfg, to, subject, body)
    except Exception as e:  # noqa: BLE001 — serveur d'envoi injoignable : nouvel essai plus tard, rien n'est marqué envoyé
        _set_state(conn, "email_retry", (now + timedelta(minutes=RETRY_MINUTES)).isoformat())
        log("courriel.echec", {"error": str(e)[:500], "retry_in_min": RETRY_MINUTES}, "error")
        return {"alertes": len(alerts), "destinataires": len(to), "envoye": False, "erreur": str(e)[:200]}
    with conn.transaction():
        for a in alerts:
            conn.execute("insert into alert_emails (field_id, code, alert_date) values (%s, 'undeclared_harvest', %s) on conflict do nothing",
                         (a["field_id"], a["alert_date"]))
        _set_state(conn, "email", today)
    out = {"alertes": len(alerts), "destinataires": len(to), "envoye": True}
    log("courriel.envoye", out)
    return out

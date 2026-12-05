"""Calibration de la courbe NDVI attendue (spec 2guntan/guis#57).

Compare la courbe réelle des champs suivis (médiane du NDVI par tranche de 5 jours depuis le semis) à la courbe
attendue (`EXPECTED_KNOTS` de sat/status.py, la même que apps/web/lib/expected.ts), quand au moins 30 champs ont
dépassé J+60. Propose de nouveaux points de courbe ; on les reporte à la main dans les deux fichiers, par une
modification relue, puis on active l'alerte « croissance en retard » (SAT_SLOW_GROWTH=1).

Sortie anonyme : des nombres de champs et des NDVI, jamais un nom, un identifiant ou une position.

    docker compose exec sat python -m sat.calibrate [--min-fields 30] [--json]
"""

from __future__ import annotations

import argparse
import json
import os
import statistics
import sys

from .status import EXPECTED_KNOTS, GROWTH_MIN, expected_ndvi

BIN = 5            # tranches de 5 jours
MIN_FIELDS = 30    # champs qui ont dépassé J+60
MIN_PER_BIN = 5    # au-dessous, une tranche n'est pas assez remplie pour conclure
PAST_DAY = 60


def _q(values: list[float], q: float) -> float:
    s = sorted(values)
    i = (len(s) - 1) * q
    lo, hi = int(i), min(int(i) + 1, len(s) - 1)
    return s[lo] + (s[hi] - s[lo]) * (i - lo)


def calibrate(points: list[tuple[str, int, float]], min_fields: int = MIN_FIELDS) -> dict:
    """`points` : (champ, jour depuis le semis, NDVI) des images claires. Rend le nombre de champs mûrs, les tranches
    (jour, champs, médiane, quartiles, attendu, écart) et les points de courbe proposés ; `ready` faux s'il manque des champs."""
    by_field: dict[str, list[tuple[int, float]]] = {}
    for f, d, v in points:
        by_field.setdefault(f, []).append((d, v))
    mature = {f for f, pts in by_field.items() if max(d for d, _ in pts) > PAST_DAY}
    out = {"fields": len(mature), "min_fields": min_fields, "ready": len(mature) >= min_fields, "bins": [], "knots": []}
    if not mature:
        return out
    # Une valeur par champ et par tranche (médiane du champ), pour qu'un champ souvent clair ne pèse pas plus.
    per_bin: dict[int, list[float]] = {}
    for f in mature:
        cells: dict[int, list[float]] = {}
        for d, v in by_field[f]:
            cells.setdefault((d // BIN) * BIN, []).append(v)
        for b, vs in cells.items():
            per_bin.setdefault(b, []).append(statistics.median(vs))
    for b in sorted(per_bin):
        vs = per_bin[b]
        mid = b + BIN / 2
        med = statistics.median(vs)
        out["bins"].append({"day": b, "fields": len(vs), "median": round(med, 3), "p25": round(_q(vs, 0.25), 3),
                            "p75": round(_q(vs, 0.75), 3), "expected": round(expected_ndvi(mid), 3),
                            "gap": round(med - expected_ndvi(mid), 3)})
    full = {x["day"]: x for x in out["bins"] if x["fields"] >= MIN_PER_BIN}
    for d, v in EXPECTED_KNOTS:
        b = (d // BIN) * BIN
        out["knots"].append({"day": d, "current": v, "proposed": full[b]["median"] if b in full else None})
    peak = max((x for x in full.values()), key=lambda x: x["median"], default=None)
    out["peak"] = {"day": peak["day"], "median": peak["median"], "green": peak["median"] >= GROWTH_MIN} if peak else None
    return out


def report(r: dict) -> str:
    lines = [f"Champs qui ont dépassé J+{PAST_DAY} : {r['fields']} (il en faut {r['min_fields']})."]
    if not r["ready"]:
        lines.append("Pas encore assez de champs pour calibrer : relancez plus tard dans la campagne.")
    if r["bins"]:
        lines += ["", "Jour    Champs  Médiane  Quartiles      Attendu  Écart"]
        for b in r["bins"]:
            lines.append(f"J+{b['day']:<5} {b['fields']:>6}  {b['median']:>7.2f}  {b['p25']:.2f} – {b['p75']:.2f}    {b['expected']:>5.2f}  {b['gap']:+.2f}")
    if r["ready"] and r["knots"]:
        lines += ["", "Points de la courbe (sat/status.py EXPECTED_KNOTS et apps/web/lib/expected.ts KNOTS) :"]
        for k in r["knots"]:
            prop = f"{k['proposed']:.2f}" if k["proposed"] is not None else "inchangé (tranche trop peu remplie)"
            lines.append(f"  J+{k['day']:<4} actuel {k['current']:.2f} → proposé {prop}")
        lines += ["", "Reportez les valeurs retenues dans les deux fichiers (relecture), puis réglez SAT_SLOW_GROWTH=1."]
    return "\n".join(lines)


def main() -> None:
    import psycopg

    ap = argparse.ArgumentParser(description="Calibration de la courbe NDVI attendue (spec #57).")
    ap.add_argument("--min-fields", type=int, default=MIN_FIELDS)
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        sys.exit("DATABASE_URL est requis")
    with psycopg.connect(url) as conn:
        rows = conn.execute(
            """select n.field_id::text, (n.scene_date - f.sown_on), n.ndvi
                 from ndvi_points n join fields f on f.id = n.field_id
                 left join field_status s on s.field_id = f.id
                where n.ndvi is not null and f.sown_on is not null and n.scene_date >= f.sown_on - 15
                  and not coalesce(s.indicative, false)""").fetchall()
    r = calibrate([(f, int(d), float(v)) for f, d, v in rows], a.min_fields)
    print(json.dumps(r, ensure_ascii=False, indent=2) if a.json else report(r))


if __name__ == "__main__":
    main()

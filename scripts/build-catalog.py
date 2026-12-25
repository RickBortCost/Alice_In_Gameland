#!/usr/bin/env python3
"""Genera site/catalog.json (10.000 giochi più votati su BoardGameGeek) e site/catalog-more.json (tutti gli altri), in ordine di popolarità.

Uso: python3 -I scripts/build-catalog.py games_detailed_info2025.csv wikidata.json boardgames.csv site
  - CSV:  https://huggingface.co/datasets/mmpa/board_game_analysis
  - JSON: risultato SPARQL di Wikidata con ?b (P2339, ID BoardGameGeek), ?it (nome italiano), ?mn, ?mx (giocatori) e ?age
  - boardgames.csv: titoli che mancano nel primo, con almeno MIN_VOTES voti: solo anno, voto e miniatura
    https://www.kaggle.com/datasets/bwandowando/boardgamegeek-board-games-reviews-jan-2025 (CC BY-NC-SA 4.0)

Riga: [id, nome, anno, minG, maxG, età, minMinuti, maxMinuti, difficoltà, voto, copertina, [altri nomi]]
Copertina: [token, firma miniatura, firma originale, numero, estensione, formato], oppure [token, firma, numero, estensione] per le miniature (vedi coverUrls in catalog.js)
"""
import ast, csv, json, re, sys

LIMIT = 10000
MIN_VOTES = 10
csv.field_size_limit(10**9)
LATIN = re.compile(r"^[\x20-\u024f\u2013\u2014\u2018\u2019]+$")
THUMB = re.compile(r"^https://cf\.geekdo-images\.com/([\w-]+)__thumb/img/([\w=-]+)/fit-in/200x150/filters:strip_icc\(\)/pic(\d+)\.(\w+)$")
ORIG = re.compile(r"^https://cf\.geekdo-images\.com/([\w-]+)__original/img/([\w=-]+)/0x0/filters:format\((\w+)\)/pic(\d+)\.(\w+)$")


MICRO = re.compile(r"^https://cf\.geekdo-images\.com/([\w-]+)__micro/img/([\w=-]+)/fit-in/64x64/filters:strip_icc\(\)/pic(\d+)\.(\w+)$")


def num(v, digits=0):
    try:
        n = float(v)
    except (TypeError, ValueError):
        return None
    if n <= 0:
        return None
    return round(n, digits) if digits else int(n)


def names(v):
    try:
        out = ast.literal_eval(v) if v else []
    except (ValueError, SyntaxError):
        out = [v]
    return out if isinstance(out, list) else [str(out)]


def cover(row):
    t, o = THUMB.match(row["thumbnail"] or ""), ORIG.match(row["image"] or "")
    if not t or not o or t[1] != o[1] or t[3] != o[4] or t[4] != o[5]:
        return None
    return [t[1], t[2], o[2], int(t[3]), t[4], o[3]]


def main(src, wikidata, titles, site):
    italian, facts = {}, {}
    with open(wikidata, encoding="utf-8") as f:
        for b in json.load(f)["results"]["bindings"]:
            facts.setdefault(b["b"]["value"], [num(b.get(k, {}).get("value")) for k in ("mn", "mx", "age")])
            if "it" in b:
                italian.setdefault(b["b"]["value"], b["it"]["value"])
    with open(src, encoding="utf-8", newline="") as f:
        rows = [r for r in csv.DictReader(f) if r["type"] == "boardgame" and r["name"]]
    rows.sort(key=lambda r: -float(r["usersrated"] or 0))
    out = []
    for r in rows:
        seen, alt = {r["name"].casefold()}, []
        for n in [italian.get(r["id"], "")] + names(r["alternate"]):
            n = n.strip()
            if n and LATIN.match(n) and n.casefold() not in seen:
                seen.add(n.casefold()); alt.append(n)
        lo, hi = num(r["minplayers"]), num(r["maxplayers"])
        if lo and hi and hi < lo:
            hi = lo
        out.append([int(r["id"]), r["name"], num(r["yearpublished"]), lo, hi, num(r["minage"]), num(r["minplaytime"]),
                    num(r["maxplaytime"]), num(r["averageweight"], 2), num(r["average"], 1), cover(r), alt])
    known, extra = {r["id"] for r in rows}, []
    with open(titles, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            m, votes = re.match(r"^/boardgame/(\d+)/", r["Link"]), int(float(r["Voters"] or 0))
            if not m or m[1] in known or votes < MIN_VOTES:
                continue
            known.add(m[1])
            c = MICRO.match(r["Thumbnail"] or "")
            lo, hi, age = facts.get(m[1], [None] * 3)
            it = italian.get(m[1], "")
            extra.append((votes, [int(m[1]), r["Title"], num(r["Year"]), lo, hi, age, None, None, None, num(r["AvgRating"], 1),
                                  [c[1], c[2], int(c[3]), c[4]] if c else None, [it] if it and it.casefold() != r["Title"].casefold() else []]))
    extra.sort(key=lambda x: -x[0])
    write(site + "/catalog.json", out[:LIMIT])
    write(site + "/catalog-more.json", out[LIMIT:] + [x[1] for x in extra])


def write(dest, rows):
    with open(dest, "w", encoding="utf-8") as f:
        f.write("[\n" + ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in rows) + "\n]\n")
    print(dest, len(rows), "giochi;", sum(x[8] is None for x in rows), "senza difficoltà")


main(*sys.argv[1:5])

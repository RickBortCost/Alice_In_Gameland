#!/usr/bin/env python3
"""Genera site/catalog.json (giochi più votati su BoardGameGeek, in ordine di popolarità).

Uso: python3 -I scripts/build-catalog.py games_detailed_info2025.csv wikidata.json site/catalog.json
  - CSV:  https://huggingface.co/datasets/mmpa/board_game_analysis
  - JSON: risultato SPARQL di Wikidata con ?b (P2339, ID BoardGameGeek) e ?it (nome italiano)

Riga: [id, nome, anno, minG, maxG, età, minMinuti, maxMinuti, difficoltà, voto, copertina, [altri nomi]]
Copertina: [token, firma miniatura, firma originale, numero, estensione, formato] (vedi coverUrls in catalog.js)
"""
import ast, csv, json, re, sys

LIMIT = 10000
csv.field_size_limit(10**9)
LATIN = re.compile(r"^[\x20-\u024f\u2013\u2014\u2018\u2019]+$")
THUMB = re.compile(r"^https://cf\.geekdo-images\.com/([\w-]+)__thumb/img/([\w=-]+)/fit-in/200x150/filters:strip_icc\(\)/pic(\d+)\.(\w+)$")
ORIG = re.compile(r"^https://cf\.geekdo-images\.com/([\w-]+)__original/img/([\w=-]+)/0x0/filters:format\((\w+)\)/pic(\d+)\.(\w+)$")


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


def main(src, wikidata, dest):
    italian = {}
    with open(wikidata, encoding="utf-8") as f:
        for b in json.load(f)["results"]["bindings"]:
            if "it" in b:
                italian.setdefault(b["b"]["value"], b["it"]["value"])
    with open(src, encoding="utf-8", newline="") as f:
        rows = [r for r in csv.DictReader(f) if r["type"] == "boardgame" and r["name"]]
    rows.sort(key=lambda r: -float(r["usersrated"] or 0))
    out = []
    for r in rows[:LIMIT]:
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
    with open(dest, "w", encoding="utf-8") as f:
        f.write("[\n" + ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in out) + "\n]\n")
    print(len(out), "giochi;", sum(x[10] is None for x in out), "senza copertina;", sum(x[8] is None for x in out), "senza difficoltà")


main(*sys.argv[1:4])

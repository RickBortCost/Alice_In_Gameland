#!/usr/bin/env python3
"""Genera site/expansions.json: espansioni dei giochi del catalogo, dalla più votata.

Uso: python3 -I scripts/build-expansions.py games_detailed_info2025.csv boardgames.csv site
  - legami gioco → espansioni: https://huggingface.co/datasets/mmpa/board_game_analysis
  - voti, anni e copertine:    https://www.kaggle.com/datasets/bwandowando/boardgamegeek-board-games-reviews-jan-2025 (CC BY-NC-SA 4.0)

{"list": [[id, nome, anno, voto, [token, firma, numero, estensione]], …], "base": {"id gioco": [posizioni in list]}}
"""
import ast, csv, json, re, sys

MIN_VOTES = 10
csv.field_size_limit(10**9)
LINK = re.compile(r"^/boardgameexpansion/(\d+)/")
MICRO = re.compile(r"^https://cf\.geekdo-images\.com/([\w-]+)__micro/img/([\w=-]+)/fit-in/64x64/filters:strip_icc\(\)/pic(\d+)\.(\w+)$")


def main(detailed, titles, site):
    known, wanted = {}, set()
    with open(titles, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            m = LINK.match(r["Link"])
            votes = int(float(r["Voters"] or 0)) if m else 0
            if votes < MIN_VOTES or (r["Title"] in known and known[r["Title"]][0] >= votes):
                continue
            c = MICRO.match(r["Thumbnail"] or "")
            year = int(float(r["Year"] or 0)) or None
            known[r["Title"]] = (votes, [int(m[1]), r["Title"], year, round(float(r["AvgRating"]), 1), [c[1], c[2], int(c[3]), c[4]] if c else None])
    for name in ("catalog", "catalog-more"):
        with open(f"{site}/{name}.json", encoding="utf-8") as f:
            wanted |= {str(r[0]) for r in json.load(f)}
    links = {}
    with open(detailed, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            if r["id"] not in wanted or not r["boardgameexpansion"]:
                continue
            try:
                found = [n for n in dict.fromkeys(ast.literal_eval(r["boardgameexpansion"])) if n in known]
            except (ValueError, SyntaxError):
                continue
            if found:
                links[r["id"]] = sorted(found, key=lambda n: -known[n][0])
    order = sorted({n for v in links.values() for n in v}, key=lambda n: (-known[n][0], n))
    pos = {n: i for i, n in enumerate(order)}
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    with open(site + "/expansions.json", "w", encoding="utf-8") as f:
        f.write('{"list":[\n' + ",\n".join(dump(known[n][1]) for n in order) + '\n],"base":{\n' + ",\n".join(f'"{k}":{dump([pos[n] for n in v])}' for k, v in links.items()) + "\n}}\n")
    print(len(order), "espansioni per", len(links), "giochi")


main(*sys.argv[1:4])

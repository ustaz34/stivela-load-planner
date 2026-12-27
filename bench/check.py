#!/usr/bin/env python3
"""Goes through the loads that `loadplan bench --out` has written, without any code of the engine.

    python3 bench/check.py results.json [table.csv]

Reads the problems from the original files and checks for every load: only boxes of the order and
no more of a kind than there are, only allowed ways of standing, all inside the container, no two
in the same place and, with full support, every box with its whole base on the floor or on other
boxes. The filling is worked out anew. Needs numpy.
"""
import collections, csv, json, os, sys
import numpy as np

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data')


def problems(name):
    """The file is a list of numbers: how many problems; for each its number and seed, the
    container, how many kinds; for each kind its number, three edges, each with a mark that says
    whether it may stand upright, and the count."""
    k = int(name[2:])
    with open(os.path.join(DATA, f'thpack{k}.txt' if k <= 7 else f'BR{k}.txt')) as f:
        n = iter([int(float(x)) for x in f.read().split()])
    out = []
    for _ in range(next(n)):
        next(n), next(n)
        size, kinds = (next(n), next(n), next(n)), []
        for _ in range(next(n)):
            next(n)
            edges = [(next(n), next(n)) for _ in range(3)]
            ways = set()
            for up in range(3):
                if edges[up][1]:
                    a, b = (edges[i][0] for i in range(3) if i != up)
                    ways |= {(a, b, edges[up][0]), (b, a, edges[up][0])}
            kinds.append((ways, next(n)))
        out.append((size, kinds))
    return out


def faults(size, kinds, boxes, support):
    used = collections.Counter(int(b[0]) for b in boxes)
    if any(k not in range(len(kinds)) or c > kinds[k][1] for k, c in used.items()):
        yield 'more boxes than ordered'
        return
    if any(tuple(b[4:7]) not in kinds[b[0]][0] for b in boxes):
        yield 'a box stands in a way that is not allowed'
    b = np.array(boxes, dtype=np.int64)
    lo, d = b[:, 1:4], b[:, 4:7]
    hi = lo + d
    if (lo < 0).any() or (hi > np.array(size)).any():
        yield 'a box outside the container'
    common = np.minimum(hi[:, None], hi[None]) - np.maximum(lo[:, None], lo[None])
    np.fill_diagonal(common[..., 0], 0)
    if (common > 0).all(axis=2).any():
        yield 'two boxes in the same place'
    if support:
        # Boxes below do not overlap, so the parts of the base that they carry add up.
        base = np.clip(common[..., 0], 0, None) * np.clip(common[..., 1], 0, None)
        carried = (base * (lo[:, None, 2] == hi[None, :, 2])).sum(axis=1)
        if ((carried < d[:, 0] * d[:, 1]) & (lo[:, 2] > 0)).any():
            yield 'a box without support'


def main():
    with open(sys.argv[1]) as f:
        doc = json.load(f)
    read, bad, sets, rows = {}, 0, collections.OrderedDict(), []
    for p in doc['problems']:
        name = p['set']
        if name not in read:
            read[name] = problems(name)
        size, kinds = read[name][p['problem'] - 1]
        found = list(faults(size, kinds, p['boxes'], doc['support']))
        fill = 100 * sum(b[4] * b[5] * b[6] for b in p['boxes']) / (size[0] * size[1] * size[2])
        if abs(fill - p['fill']) > 1e-6:
            found.append(f"filling {p['fill']} is wrong")
        for what in found:
            print(f"{name} {p['problem']}: {what} ({fill:.3f} %)")
        bad += bool(found)
        sets.setdefault(name, []).append(fill)
        rows.append([name, p['problem'], len(p['boxes']), f'{fill:.4f}'])
    for name, fills in sets.items():
        print(f'{name:>5}  n={len(fills):>3}  {np.mean(fills):.3f} %')
    print(f"  all  {np.mean([np.mean(v) for v in sets.values()]):.3f} %   {doc['seconds']} s, "
          f"{'full support' if doc['support'] else 'no support'}, {len(rows)} loads, {bad} with faults")
    if len(sys.argv) > 2:
        with open(sys.argv[2], 'w', newline='') as f:
            w = csv.writer(f, lineterminator='\n')
            w.writerow(['set', 'problem', 'boxes', 'fill'])
            w.writerows(rows)
    sys.exit(1 if bad else 0)


main()

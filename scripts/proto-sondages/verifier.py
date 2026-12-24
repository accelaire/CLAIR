"""Recoupe chaque score de la base MieuxVoter avec le texte de la notice officielle.

Une hypothèse est vérifiée quand une même zone de la notice (60 lignes) porte,
pour CHAQUE candidat, son nom et le score relevé.
Usage : python3 -I verifier.py <travail> ; écrit <travail>/verif.json
"""
import collections, csv, json, os, re, sys, unicodedata

W = sys.argv[1]
def plat(s): return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn').lower()

polls, meta = collections.defaultdict(dict), {}
for x in csv.DictReader(open(f'{W}/mv/c.csv', encoding='utf8')):
    if x['tour'].startswith('1') and x['fin_enquete'] >= '2026-01-01':
        polls[x['poll_id']][x['surname'] or x['candidat']] = float(x['intentions'])
        meta[x['poll_id']] = x

def nombres(l): return [float(n.replace(',', '.')) for n in re.findall(r'(?<![\d,.])\d{1,2}(?:[.,]\d)?(?![\d])', l)]
cache = {}
def notice(f):
    m = re.match(r'(\d+A?)', f)
    p = m and f'{W}/notices/{m.group(1)}.txt'
    if not p or not os.path.exists(p): return None
    if p not in cache: cache[p] = [(plat(l), nombres(l)) for l in open(p, encoding='utf8', errors='replace')]
    return cache[p]

out = {}
for pid, cands in polls.items():
    L = notice(meta[pid]['filename'])
    if L is None: out[pid] = 'sans-notice'; continue
    pos = {}
    for c, v in cands.items():
        cle = plat(c).split()[-1].split('-')[-1]
        # Nom et score parfois sur des lignes voisines (cellule sur deux lignes) ;
        # un score inférieur à 1 est écrit « <1 % » ou « - » : le nom suffit.
        pos[c] = [i for i, (t, n) in enumerate(L) if cle in t and (v < 1 or any(v in m for _, m in L[max(0, i - 2):i + 3]))]
    if not all(pos.values()): out[pid] = 'absent:' + ','.join(f'{c}={cands[c]:g}' for c in pos if not pos[c]); continue
    ok = any(all(any(d <= i < d + 60 for i in p) for p in pos.values()) for d in sorted({i for p in pos.values() for i in p}))
    out[pid] = 'ok' if ok else 'disperse'
json.dump(out, open(f'{W}/verif.json', 'w'))
print(collections.Counter(v.split(':')[0] for v in out.values()))
par = collections.Counter((meta[p]['nom_institut'], v.split(':')[0]) for p, v in out.items())
for k, n in sorted(par.items()): print(k, n)
for p, v in out.items():
    if v != 'ok': print(p, meta[p]['filename'][:50], v[:170])

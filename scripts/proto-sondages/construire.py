"""Construit les données du prototype /sondages.

Usage : python3 -I construire.py <travail> <sortie.json>
Sources : base MieuxVoter (MIT) recoupée avec les notices de la Commission des
sondages (verif.json), notice YouGov de décembre lue directement, et nsppolls
pour 2022.
"""
import collections, csv, json, os, re, sys

W, SORTIE = sys.argv[1:3]
DEBUT = '2026-09-01'
verif = json.load(open(f'{W}/verif.json'))

def url_notice(num):
    p = f'{W}/notices/{num}.url'
    return open(p).read().strip() if num and os.path.exists(p) else None

enq, cands = {}, {}
for x in csv.DictReader(open(f'{W}/mv/c.csv', encoding='utf8')):
    if not x['tour'].startswith('1') or x['fin_enquete'] < DEBUT: continue
    m = re.match(r'(\d+A?)', x['filename']); num = m and m.group(1)
    e = enq.setdefault(x['filename'], dict(
        id=num or x['filename'], institut=x['nom_institut'], commanditaire=x['commanditaire'], debut=x['debut_enquete'],
        fin=x['fin_enquete'], echantillon=int(float(x['echantillon'])), notice=url_notice(num), verifie=True, hypotheses={}))
    e['hypotheses'].setdefault(x['poll_id'], {})[x['surname']] = float(x['intentions'])
    if verif[x['poll_id']] != 'ok': e['verifie'] = False
    cands[x['surname']] = dict(nom=x['complete_name'], parti=x['parti'])

# YouGov, 9-15 décembre 2026 : absent de la base ouverte. Colonne « Pondérés »,
# la même que celle retenue par la base pour les vagues précédentes.
t = open(f'{W}/notices/10436.txt', encoding='utf8').read()
hyps, cour = {}, None
for l in t.split('\n'):
    if re.search(r'second tour', l, re.I): cour = None
    m = re.search(r'Hypothèse (\d)', l)
    if m: cour = m.group(1)
    for nom, _, pond in re.findall(r'([A-ZÉ][\wÀ-ÿ\-]+(?: [\wÀ-ÿ\-]+){1,3}) - [^%\d]+?\s+(\d+)%\s+(\d+)%', l):
        if not cour: continue
        cle = next((k for k, c in cands.items() if c['nom'].lower() == nom.strip().lower()), None)
        if not cle: sys.exit(f'candidat inconnu : {nom!r}')
        hyps.setdefault(cour, {}).setdefault(cle, float(pond))
enq['yougov'] = dict(id='10436', institut='YouGov', commanditaire='Le HuffPost', debut='2026-12-09', fin='2026-12-15',
                     echantillon=1135, notice=url_notice('10436'), verifie=True, hypotheses=hyps)
for h, p in hyps.items(): print('YouGov H' + h, sum(p.values()), p)

L = sorted(enq.values(), key=lambda e: (e['fin'], e['id']), reverse=True)
for e in L:
    e['hypotheses'] = list(e['hypotheses'].values())
    for h in e['hypotheses']:
        if not 97 <= sum(h.values()) <= 103: print('somme', e['id'], e['institut'], sum(h.values()))

# 2022 : pour chaque enquête, l'hypothèse la plus proche des candidats réels.
R = {'Macron': ('Emmanuel Macron', 27.85), 'Le Pen': ('Marine Le Pen', 23.15), 'Mélenchon': ('Jean-Luc Mélenchon', 21.95),
     'Zemmour': ('Eric Zemmour', 7.07), 'Pécresse': ('Valérie Pécresse', 4.78), 'Jadot': ('Yannick Jadot', 4.63),
     'Lassalle': ('Jean Lassalle', 3.13), 'Roussel': ('Fabien Roussel', 2.28), 'Dupont-Aignan': ('Nicolas Dupont-Aignan', 2.06),
     'Hidalgo': ('Anne Hidalgo', 1.75), 'Poutou': ('Philippe Poutou', 0.77), 'Arthaud': ('Nathalie Arthaud', 0.56)}
P, M = collections.defaultdict(dict), {}
for x in csv.DictReader(open(f'{W}/src22/p.csv', encoding='utf8')):
    if x['tour'] == 'Premier tour' and x['fin_enquete'] >= '2021-11-01':
        k = (x['id'], x['hypothese']); P[k][x['candidat']] = float(x['intentions']); M[k] = (x['nom_institut'], x['fin_enquete'])
noms = {n: k for k, (n, _) in R.items()}
best = {}
for k, p in P.items():
    if 'Valérie Pécresse' not in p: continue
    d = len(set(p) ^ set(noms))
    if k[0] not in best or d < best[k[0]][0]: best[k[0]] = (d, p, M[k])
e22 = [dict(institut=m[0], fin=m[1], hypotheses=[{noms[c]: v for c, v in p.items() if c in noms}]) for d, p, m in best.values()]
json.dump(dict(genere='2026-12-24', scrutin='2027-04-18', debut=DEBUT, candidats=cands, enquetes=L,
               retro=dict(scrutin='2022-04-10', resultats={k: dict(nom=n, score=s) for k, (n, s) in R.items()}, enquetes=e22)),
          open(SORTIE, 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(L), 'enquêtes,', sum(len(e['hypotheses']) for e in L), 'hypothèses ;', len(e22), 'enquêtes 2022 ;', os.path.getsize(SORTIE), 'octets')
print('non vérifiées :', [(e['id'], e['institut']) for e in L if not e['verifie']], 'sans url :', [e['id'] for e in L if not e['notice']])

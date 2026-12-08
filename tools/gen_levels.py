"""Generate original word-connect levels -> game/levels.js
Run: python tools/gen_levels.py  (needs: pip install wordfreq english-words)
"""
import json, random, sys, os
from collections import Counter
from wordfreq import top_n_list, zipf_frequency
import english_words as ew

random.seed(20261208)
BLOCK = set("""ass arse anal anus bitch boob boobs butt cock coon crap cum cunt damn dick dyke fag fags fuck gay homo hell jizz kike nazi negro nigga penis piss porn pube pussy rape raped rapes rapist sex sexy shit slut spic tit tits twat vagina whore wank kill dead drug drugs gun guns nude nudes semen sperm horny bong weed booze die died dies fucking fucked fucker sexual shitty bitches bitchy dildo sexist sexes gook gooks turd turds bondage satan satanic coke racist racists chink chinks wop wops dago dagos jap japs tranny retard retards spaz""".split())

cased = ew.get_english_words_set(['web2', 'gcide'], alpha=True)
lowerdict = {w for w in cased if w.islower()}
top = top_n_list('en', 80000)
dict_words = [w for w in top if w.isalpha() and w.isascii() and 3 <= len(w) <= 7 and w in lowerdict and w not in BLOCK]
dict_words = [w for w in dict_words if not any(b in w for b in ('fuck','shit','cunt','nigg','bitch','slut','whore','dick','cock','porn','rape','penis','pussy','twat','wank'))]
VALID = set(dict_words)                      # accepted as bonus words
THREE = set('''ace act add ado age ago aid aim air ale all and ant any ape apt arc are ark arm art ash ask ate awe axe bad bag ban bar bat bay bed bee beg bet bib bid big bin bit boa bog boo bow box boy bud bug bun bus but buy bye cab can cap car cat cod cog cot cow coy cry cub cue cup cut dab dad day den dew did dig dim din dip doe dog don dot dry dub due dug dye ear eat ebb eel egg ego elf elk elm emu end era eve ewe eye fad fan far fat fax fed fee few fig fin fir fit fix fly foe fog for fox fry fun fur gag gap gas gel gem get gin gnu god got gum gut guy gym had ham has hat hay hen her hew hey hid him hip his hit hog hop hot how hub hue hug hum hut ice icy ill imp ink inn ion ire its ivy jab jam jar jaw jet jig job jog jot joy jug keg key kid kin kit lab lad lag lap law lay lea led leg let lid lie lip lit log lot low mad man map mat may men met mid mix mob mom mop mow mud mug nab nag nap net new nib nil nip nod nor not now nut oak oar oat odd ode off oft oil old one opt orb ore our out owe owl own pad pal pan pat paw pay pea peg pen pep per pet pew pie pig pin pit ply pod pop pot pro pry pub pun pup put rag ram ran rap rat raw ray red rib rid rig rim rip rob rod roe rot row rub rug rum run rut rye sad sag sap sat saw say sea see set sew she shy sin sip sir sit six ski sky sly sob sod son sow soy spa spy sty sub sue sum sun tab tad tag tan tap tar tax tea tee ten the tie tin tip toe ton too top tow toy try tub tug two urn use van vat vet vie vow wad wag war was wax way web wed wet who why wig win wit woe wok won woo wow yak yam yap yaw yea yes yet yew you zap zip zoo'''.split())
NAMES = set('''troy chad seth walt yale beth maya kirk nash mick rand rita rory tate vera carr mack bali otto toby wong jess tara alec neal noel luna gaga brit baba alma milo indy kang cain ming mona nana bach mali howe cass burt elle kemp lori amir dodd chun muir turk xiii conn napa soho mina lulu demi berg wang yang joey nova papa para dell holt hank coca indy viva aint anon prob reps temp meta mono nano lite memo coma cola sync blah whoa gosh ouch boob dyke arse homo pimp slut cunt dope poop dong bong anal crap kung duff eddy dirk sans ting kale grad hash spec typo yuan imam kiwi mojo ammo amen alan ariel arent brett cant carl chang china cole colin corp eric hong irene kelly khan kyle kylie laura ling login manila nope pete peter ross ruth smith stein tony trey wigan slater dover homer torah anime lama mesa semi anti auto turbo ultra inter stupid thug gore corpse abuse slave cult ness tang ding bing natal'''.split())
VALID -= NAMES
COMMON = {w for w in dict_words if (w in THREE if len(w) == 3 else zipf_frequency(w, 'en') >= 3.4) and w not in NAMES}   # used as targets
print('valid', len(VALID), 'common', len(COMMON), file=sys.stderr)

def can_make(word, cnt):
    c = Counter(word)
    return all(cnt[k] >= v for k, v in c.items())

def layout(words, maxdim=11):
    """Greedy crossword placement. returns list of (word,row,col,dir) or None"""
    words = sorted(words, key=lambda w: -len(w))
    grid = {}
    placed = []
    def fits(w, r, c, d):
        dr, dc = (0, 1) if d == 'H' else (1, 0)
        inter = 0
        # cell before / after must be empty
        if (r - dr, c - dc) in grid or (r + dr * len(w), c + dc * len(w)) in grid:
            return -1
        for i, ch in enumerate(w):
            rr, cc = r + dr * i, c + dc * i
            g = grid.get((rr, cc))
            if g:
                if g[0] != ch or d in g[1]:
                    return -1
                inter += 1
            else:
                # side neighbours must be empty
                for sr, sc in ((rr + dc, cc + dr), (rr - dc, cc - dr)):
                    if (sr, sc) in grid:
                        return -1
        return inter
    def put(w, r, c, d):
        dr, dc = (0, 1) if d == 'H' else (1, 0)
        for i, ch in enumerate(w):
            k = (r + dr * i, c + dc * i)
            if k in grid:
                grid[k] = (ch, grid[k][1] + d)
            else:
                grid[k] = (ch, d)
        placed.append((w, r, c, d))
    def bounds(extra=None):
        ks = list(grid.keys())
        if extra:
            ks += extra
        rs = [k[0] for k in ks]; cs = [k[1] for k in ks]
        return min(rs), max(rs), min(cs), max(cs)
    put(words[0], 0, 0, 'H')
    for w in words[1:]:
        best = None
        for (gr, gc), (gch, gd) in list(grid.items()):
            for i, ch in enumerate(w):
                if ch != gch:
                    continue
                for d in ('H', 'V'):
                    if d in gd:
                        continue
                    r, c = (gr, gc - i) if d == 'H' else (gr - i, gc)
                    s = fits(w, r, c, d)
                    if s < 1:
                        continue
                    dr, dc = (0, 1) if d == 'H' else (1, 0)
                    cells = [(r + dr * j, c + dc * j) for j in range(len(w))]
                    r0, r1, c0, c1 = bounds(cells)
                    h, wd = r1 - r0 + 1, c1 - c0 + 1
                    if h > maxdim or wd > maxdim:
                        continue
                    score = s * 10 - abs(h - wd) - (h * wd) / 20 + random.random()
                    if best is None or score > best[0]:
                        best = (score, r, c, d)
        if best:
            put(w, best[1], best[2], best[3])
    r0, r1, c0, c1 = bounds()
    return [(w, r - r0, c - c0, d) for (w, r, c, d) in placed], r1 - r0 + 1, c1 - c0 + 1

# progression: (count, letters, min_targets, max_targets)
PLAN = [(4, 3, 2, 3), (12, 4, 3, 5), (50, 5, 4, 7), (84, 6, 5, 9), (100, 7, 6, 11)]
bases_by_len = {}
for w in dict_words:
    if w in COMMON and len(set(w)) == len(w) or (w in COMMON and len(w) >= 6):
        bases_by_len.setdefault(len(w), []).append(w)

def make_level(base, mn, mx, maxdim, rng):
    """Build one level from a base word; returns dict or None."""
    L = len(base)
    cnt = Counter(base)
    subs = [w for w in sorted(COMMON) if len(w) <= L and can_make(w, cnt)]
    if len(subs) < mn:
        return None
    subs.sort(key=lambda w: (-len(w), -zipf_frequency(w, 'en')))
    chosen = [base] + [w for w in subs if w != base][:mx - 1]
    lay, h, wd = layout(chosen, maxdim=maxdim)
    if len(lay) < mn:
        return None
    placed = {p[0] for p in lay}
    bonus = sorted(w for w in sorted(VALID) if len(w) <= L and can_make(w, cnt) and w not in placed)
    letters = list(base)
    while ''.join(letters) in placed or ''.join(letters) == base:
        rng.shuffle(letters)
    return {'l': ''.join(letters).upper(), 'r': h, 'c': wd,
            'w': [[p[0].upper(), p[1], p[2], p[3]] for p in lay],
            'b': [b.upper() for b in bonus]}

letterset = lambda w: ''.join(sorted(w.lower()))

if '--fix-words' in sys.argv:
    # Remove blocklisted words from shipped puzzles with minimal change:
    #  - blocked bonus words are dropped from the accepted list
    #  - a puzzle with a blocked grid word is rebuilt from the same base word if that base is OK,
    #    otherwise replaced with a new puzzle (same length, unused letter set)
    import datetime
    rng = random.Random(777)
    here = os.path.dirname(__file__)
    def load(name):
        src = open(os.path.join(here, '..', 'game', name)).read()
        return json.loads(src[src.index('=') + 1:].rstrip().rstrip(';'))
    main, dly = load('levels.js'), load('daily.js')
    today_idx = (datetime.date.today() - datetime.date(2026, 1, 1)).days % len(dly)
    blocked = lambda w: w.lower() in BLOCK or w.lower() in NAMES
    bases = {lv['w'][0][0].lower() for lv in main + dly}
    all_sets = {letterset(lv['l']) for lv in main + dly}
    log = []
    def fix(lv, label, mn, mx, maxdim, protect=False):
        nb = [w for w in lv['b'] if not blocked(w)]
        if len(nb) != len(lv['b']):
            log.append(f'{label}: dropped bonus {[w for w in lv["b"] if blocked(w)]}')
            lv['b'] = nb
        bad = [w[0] for w in lv['w'] if blocked(w[0])]
        if not bad:
            return lv
        if protect:
            log.append(f'{label}: is today\'s daily, left unchanged ({bad})'); return lv
        base = lv['w'][0][0].lower()
        if not blocked(base):
            new = make_level(base, mn, mx, maxdim, rng)
            if new and not any(blocked(w[0]) for w in new['w']):
                log.append(f'{label}: rebuilt from {base.upper()} without {bad} -> {[w[0] for w in new["w"]]}')
                return new
        L = len(lv['l'])
        for cand in bases_by_len.get(L, []):
            if cand in bases or letterset(cand) in all_sets:
                continue
            new = make_level(cand, mn, mx, maxdim, rng)
            if new and not any(blocked(w[0]) for w in new['w']):
                bases.add(cand); all_sets.add(letterset(cand))
                log.append(f'{label}: replaced ({bad}) with new puzzle {cand.upper()}')
                return new
        raise SystemExit('no replacement for ' + label)
    LIM = {3: (2, 3), 4: (3, 5), 5: (4, 7), 6: (5, 9), 7: (6, 11)}
    for i, lv in enumerate(main):
        L = len(lv['l']); mn, mx = LIM[L]
        main[i] = fix(lv, f'level {i + 1}', mn, mx, 9 if L <= 5 else 11)
    for i, lv in enumerate(dly):
        dly[i] = fix(lv, f'daily #{i}', 5, 9, 10, protect=(i == today_idx))
    for name, var, data in (('levels.js', 'LEVELS', main), ('daily.js', 'DAILY', dly)):
        with open(os.path.join(here, '..', 'game', name), 'w') as f:
            f.write('// Generated by tools/gen_levels.py - do not edit\nwindow.' + var + '=')
            json.dump(data, f, separators=(',', ':'))
            f.write(';\n')
    print('\n'.join(log) or 'nothing to fix', file=sys.stderr)
    sys.exit(0)

if '--fix-duplicates' in sys.argv:
    # Replace ONLY puzzles whose letter set repeats an earlier one; everything else is kept byte-identical.
    import datetime
    rng = random.Random(4242)
    here = os.path.dirname(__file__)
    def load(name):
        src = open(os.path.join(here, '..', 'game', name)).read()
        return src, json.loads(src[src.index('=') + 1:].rstrip().rstrip(';'))
    _, main = load('levels.js')
    _, dly = load('daily.js')
    today_idx = (datetime.date.today() - datetime.date(2026, 1, 1)).days % len(dly)
    seen = set()
    bases = {lv['w'][0][0].lower() for lv in main + dly}
    all_sets = {letterset(lv['l']) for lv in main + dly}
    def replace(lv, mn, mx, maxdim):
        L = len(lv['l'])
        pool = [w for w in bases_by_len.get(L, []) if w not in bases and letterset(w) not in all_sets]
        if L == 3:  # 3-letter levels: base must be a friendly word with anagram partners
            pool = [w for w in sorted(THREE) if letterset(w) not in all_sets and w not in bases]
            pool.sort(key=lambda w: -zipf_frequency(w, 'en'))
        for base in pool:
            new = make_level(base, mn, mx, maxdim, rng)
            if new:
                bases.add(base); all_sets.add(letterset(base))
                return new, base
        raise SystemExit('no replacement found for ' + lv['l'])
    changed = []
    for i, lv in enumerate(main):
        k = letterset(lv['l'])
        if k in seen:
            L = len(lv['l'])
            mn, mx = {3: (2, 3), 4: (3, 5), 5: (4, 7), 6: (5, 9), 7: (6, 11)}[L]
            main[i], base = replace(lv, mn, mx, 9 if L <= 5 else 11)
            changed.append(f'level {i + 1}: {lv["l"]} -> {base.upper()} {[w[0] for w in main[i]["w"]]}')
        seen.add(letterset(main[i]['l']))
    for i, lv in enumerate(dly):
        k = letterset(lv['l'])
        if k in seen:
            if i == today_idx:
                changed.append(f'daily #{i} is today\'s puzzle - left unchanged')
            else:
                dly[i], base = replace(lv, 5, 9, 10)
                changed.append(f'daily #{i}: {lv["l"]} -> {base.upper()}')
        seen.add(letterset(dly[i]['l']))
    for name, var, data in (('levels.js', 'LEVELS', main), ('daily.js', 'DAILY', dly)):
        with open(os.path.join(here, '..', 'game', name), 'w') as f:
            f.write('// Generated by tools/gen_levels.py - do not edit\nwindow.' + var + '=')
            json.dump(data, f, separators=(',', ':'))
            f.write(';\n')
    print('\n'.join(changed) or 'no duplicates', file=sys.stderr)
    sys.exit(0)

DAILY_ONLY = '--daily-only' in sys.argv  # keep shipped levels.js untouched
levels = []
used_bases = set()
used_sets = set()
if DAILY_ONLY:
    src = open(os.path.join(os.path.dirname(__file__), '..', 'game', 'levels.js')).read()
    _main = json.loads(src[src.index('=') + 1:].rstrip().rstrip(';'))
    used_bases = {lv['w'][0][0].lower() for lv in _main}
    used_sets = {letterset(lv['l']) for lv in _main}
for count, L, mn, mx in ([] if DAILY_ONLY else PLAN):
    pool = [w for w in bases_by_len[L] if w not in used_bases]
    # prefer common bases early: pool already frequency-sorted; sample from top part
    made = 0
    idx = 0
    candidates = pool[:max(count * 12, 400)]
    random.shuffle(candidates)
    candidates.sort(key=lambda w: -zipf_frequency(w, 'en') + random.random() * 1.5)
    for base in candidates:
        if made >= count:
            break
        if letterset(base) in used_sets:
            continue
        cnt = Counter(base)
        subs = [w for w in sorted(COMMON) if len(w) <= L and can_make(w, cnt)]
        if len(subs) < mn:
            continue
        subs.sort(key=lambda w: (-len(w), -zipf_frequency(w, 'en')))
        # ensure base first, then a mix of lengths
        chosen = [base] + [w for w in subs if w != base][:mx - 1]
        lay, h, wd = layout(chosen, maxdim=9 if L <= 5 else 11)
        if len(lay) < mn:
            continue
        placed = {p[0] for p in lay}
        bonus = sorted(w for w in sorted(VALID) if len(w) <= L and can_make(w, cnt) and w not in placed)
        letters = list(base)
        while ''.join(letters) == base or any(''.join(letters[:len(p)]) == p for p in placed if len(p) == len(letters)):
            random.shuffle(letters)
        levels.append({'l': ''.join(letters).upper(), 'r': h, 'c': wd,
                       'w': [[p[0].upper(), p[1], p[2], p[3]] for p in lay],
                       'b': [b.upper() for b in bonus]})
        used_bases.add(base)
        used_sets.add(letterset(base))
        made += 1
    print(f'L={L}: made {made}/{count}', file=sys.stderr)

out = os.path.join(os.path.dirname(__file__), '..', 'game', 'levels.js')
with open(os.devnull if DAILY_ONLY else out, 'w') as f:
    f.write('// Generated by tools/gen_levels.py - do not edit\nwindow.LEVELS=')
    json.dump(levels, f, separators=(',', ':'))
    f.write(';\n')
print('levels', len(levels), file=sys.stderr)

# ---------- Daily puzzle pool (365, mid difficulty, bases not used in main levels) ----------
daily = []
pool = [w for L in (5, 6, 7) for w in bases_by_len.get(L, []) if w not in used_bases and zipf_frequency(w, 'en') >= 3.0]
random.shuffle(pool)
for base in pool:
    if len(daily) >= 365:
        break
    L = len(base)
    cnt = Counter(base)
    subs = [w for w in sorted(COMMON) if len(w) <= L and can_make(w, cnt)]
    if len(subs) < 5 or letterset(base) in used_sets:
        continue
    subs.sort(key=lambda w: (-len(w), -zipf_frequency(w, 'en')))
    chosen = [base] + [w for w in subs if w != base][:8]
    lay, h, wd = layout(chosen, maxdim=10)
    if len(lay) < 5:
        continue
    placed = {p[0] for p in lay}
    bonus = sorted(w for w in sorted(VALID) if len(w) <= L and can_make(w, cnt) and w not in placed)
    letters = list(base)
    while ''.join(letters) == base:
        random.shuffle(letters)
    daily.append({'l': ''.join(letters).upper(), 'r': h, 'c': wd,
                  'w': [[p[0].upper(), p[1], p[2], p[3]] for p in lay],
                  'b': [b.upper() for b in bonus]})
    used_bases.add(base)
    used_sets.add(letterset(base))
dout = os.path.join(os.path.dirname(__file__), '..', 'game', 'daily.js')
with open(dout, 'w') as f:
    f.write('// Generated by tools/gen_levels.py - do not edit\nwindow.DAILY=')
    json.dump(daily, f, separators=(',', ':'))
    f.write(';\n')
print('daily', len(daily), 'bytes', os.path.getsize(dout), file=sys.stderr)

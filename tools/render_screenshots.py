# Render the three dossier screenshots from the REAL board.json + data.js
# (PIL — no browser on this VM; the layout mirrors dashboard/index.html).
# Run: python3 tools/render_screenshots.py <out-dir> <shots-dir>
import json, sys, os
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/tr-v4-out1'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else 'screenshots'

W, H = 1440, 900
BG = (14, 22, 38)
PANEL = (22, 35, 58)
PANEL2 = (18, 30, 50)
LINE = (34, 49, 77)
TEXT = (232, 238, 247)
MUTED = (125, 144, 171)
TEAL = (45, 212, 191)
AMBER = (251, 191, 36)
GREEN = (52, 211, 153)
RED = (248, 113, 113)

F = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
FB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def font(size, bold=False):
    return ImageFont.truetype(FB if bold else F, size)

def wrap(draw, text, fnt, max_w):
    words = text.split()
    lines, cur = [], ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if draw.textlength(t, font=fnt) <= max_w:
            cur = t
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines

def usd(n):
    if n >= 1e9:
        return f'${n/1e9:.2f}B'
    if n >= 1e6:
        return f'${n/1e6:.1f}M'
    if n >= 1e3:
        return f'${n/1e3:.1f}K'
    return f'${round(n)}'

def load():
    board = json.load(open(os.path.join(OUT, 'board.json')))['rows']
    raw = open(os.path.join(OUT, 'data.js')).read()
    data = json.loads(raw[len('window.TOKEN_RADAR = '):-2])
    return board, data

def header(d, title, sub):
    d.rectangle([0, 0, W, 86], fill=PANEL)
    d.text((36, 18), title, font=font(30, True), fill=TEXT)
    d.text((36, 56), sub, font=font(15), fill=MUTED)
    d.text((W - 36, 26), 'TOKEN RADAR v4', font=font(20, True), fill=TEAL, anchor='ra')
    d.text((W - 36, 56), 'Snapshot 2026-11-14 · DefiLlama', font=font(13), fill=MUTED, anchor='ra')

def stat_band(d, y, stats):
    bw = (W - 72 - 5 * 12) // 6
    for i, (v, lbl) in enumerate(stats):
        x = 36 + i * (bw + 12)
        d.rounded_rectangle([x, y, x + bw, y + 78], radius=10, fill=PANEL, outline=LINE)
        d.text((x + 16, y + 12), v, font=font(22, True), fill=TEAL)
        d.text((x + 16, y + 46), lbl, font=font(13), fill=MUTED)

def table(d, y, rows, cols, row_h=44):
    # cols: (x, width, title, align)
    f_h = font(13, True)
    for x, w, title, _ in cols:
        d.text((x, y), title, font=f_h, fill=MUTED)
    d.line([(36, y + 26), (W - 36, y + 26)], fill=LINE, width=2)
    yy = y + 36
    f = font(15)
    fb = font(15, True)
    for ri, r in enumerate(rows):
        if ri % 2 == 0:
            d.rectangle([36, yy - 6, W - 36, yy + row_h - 10], fill=PANEL2)
        for (x, w, _t, al), val, bold in zip(cols, r, [False] * len(cols)):
            pass
        for (x, w, _t, al), (val, is_bold, color) in zip(cols, r):
            fnt = fb if is_bold else f
            if al == 'r':
                d.text((x + w, yy), val, font=fnt, fill=color, anchor='ra')
            else:
                d.text((x, yy), val, font=fnt, fill=color)
        yy += row_h
    return yy

def board_shot(board, data):
    img = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(img)
    header(d, 'Token Radar v4 — the pre-token universe', 'Ranked by implied value · every row carries a costed farm plan')
    agg = sum(r['implied_value_usd'] for r in board)
    stat_band(d, 106, [
        ('758', 'protocols in snapshot'), ('416', 'tokens already trade'),
        ('342', 'pre-token protocols'), ('198', 'rows on the board'),
        ('40', 'on the watchlist'), (usd(agg), 'aggregate implied value'),
    ])
    cols = [(36, 44, '#', 'l'), (88, 300, 'Protocol', 'l'), (396, 170, 'Category', 'l'),
            (574, 130, 'TVL', 'r'), (712, 90, '7d', 'r'), (810, 150, 'Implied value', 'r'),
            (968, 190, '50% range', 'r'), (1166, 110, 'Launch odds', 'r'), (1284, 90, 'Conf.', 'r')]
    top = board[:15]
    trows = []
    for r in top:
        chg = '—' if r['change_7d'] is None else ('+' if r['change_7d'] > 0 else '') + f"{r['change_7d']:.1f}%"
        ccol = TEXT if r['change_7d'] is None else (GREEN if r['change_7d'] > 0 else RED)
        star = ' ★' if r['watchlist'] else ''
        trows.append([
            (str(r['rank']), False, TEXT),
            (r['name'] + star, True, AMBER if r['watchlist'] else TEXT),
            (r['category'] or '—', False, TEXT),
            (usd(r['tvl_usd']), False, TEXT),
            (chg, False, ccol),
            (usd(r['implied_value_usd']), True, TEAL),
            (f"{usd(r['value_low_50'])}–{usd(r['value_high_50'])}", False, TEXT),
            (f"{r['launch_odds']*100:.0f}%", False, TEXT),
            (str(r['confidence']), False, TEXT),
        ])
    y = table(d, 210, trows, cols, row_h=40)
    m = data['m']
    d.text((36, H - 44), f"Method signal-5: peer median ×{m['global_median']} · size slope {m['slope']} · held-out median |log err| {m['pooled_median_abs_log_err']} · conformal 80% ×{2.718281828**m['conformal_q10']:.2f}–×{2.718281828**m['conformal_q90']:.2f} · 198 rows, watchlist 40/40", font=font(13), fill=MUTED)
    return img

def detail_shot(board, data):
    r = board[0]
    snap = json.load(open('/home/hatch/workspace/makefun/token-radar-01-kit-v4/token-radar-01-kit/input/snapshot.json'))
    peers = sorted(
        [(p['slug'], p['mcap_usd'] / p['tvl_usd']) for p in snap['protocols']
         if p['category'] == r['category'] and p['mcap_usd'] and p['mcap_usd'] > 0 and p['tvl_usd'] > 0],
        key=lambda t: -t[1])
    band = r['odds_band'].split(' · ')[0]
    odds_rows = [o for o in data['odds'] if o['band'] == band]
    img = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(img)
    header(d, f"{r['name']} — rank #{r['rank']}", f"{r['category'] or 'Uncategorised'} · {', '.join(r['chains'])} · TVL {usd(r['tvl_usd'])} · listed {r['listed_at'] or 'unknown'}")
    # factor grid
    factors = [
        (f"×{r['category_multiple']}", f"peer multiple ({r['calibration_peers']} peer{'s' if r['calibration_peers'] != 1 else ''})"),
        (f"×{r['size_factor']}", 'size factor'),
        (f"×{r['momentum']}", 'momentum'),
        (f"×{r['maturity']}", 'maturity'),
        (f"×{r['breadth']}", 'breadth'),
        (usd(r['implied_value_usd']), 'implied value'),
    ]
    bw = (W - 72 - 5 * 12) // 6
    for i, (v, lbl) in enumerate(factors):
        x = 36 + i * (bw + 12)
        d.rounded_rectangle([x, 106, x + bw, 106 + 76], radius=10, fill=PANEL, outline=LINE)
        d.text((x + 14, 118), v, font=font(20, True), fill=TEAL)
        d.text((x + 14, 148), lbl, font=font(12), fill=MUTED)
    d.text((36, 200), f"50% conformal range {usd(r['value_low_50'])} – {usd(r['value_high_50'])}  ·  80% range {usd(r['value_low_80'])} – {usd(r['value_high_80'])}  ·  confidence {r['confidence']}/100  ·  launch odds {r['launch_odds']*100:.0f}% ({r['odds_band']}, n={r['odds_n']})", font=font(15), fill=TEXT)
    # integrity strip
    yy = 232
    d.text((36, yy), 'Integrity strip', font=font(15, True), fill=AMBER)
    yy += 28
    for flag in r['integrity']:
        for line in wrap(d, '•  ' + flag, font(14), W - 72):
            d.text((36, yy), line, font=font(14), fill=AMBER)
            yy += 20
    if not r['integrity']:
        d.text((36, yy), '•  No flags: full calibration peers, 7-day change and listing date reported.', font=font(14), fill=AMBER)
        yy += 20
    yy += 8
    d.text((36, yy), 'Farm plan — 4 weeks, net per hour', font=font(15, True), fill=TEAL)
    yy += 30
    f_step = font(14)
    for i, s in enumerate(r['farm_steps'], 1):
        lines = wrap(d, f'{i}. {s}', f_step, W - 72)
        for line in lines:
            d.text((36, yy), line, font=f_step, fill=TEXT)
            yy += 20
        yy += 2
    # calibration peers + launch odds in this age band — fills the frame with proof
    yy += 10
    d.text((36, yy), f"Calibration peers in {r['category']} (tokened, mcap/TVL)", font=font(15, True), fill=AMBER)
    yy += 28
    peer_txt = ', '.join(f"{slug} {ratio:.2f}×" for slug, ratio in peers[:6]) if peers else 'none — category multiple falls back to the global median'
    for line in wrap(d, peer_txt + f"  ·  category multiple used ×{r['category_multiple']} (shrunk toward global ×{data['m']['global_median']})", font(14), W - 72):
        d.text((36, yy), line, font=font(14), fill=TEXT)
        yy += 20
    yy += 8
    d.text((36, yy), f"Launch odds — age band {band} (share of protocols in the band + tier that already record a token)", font=font(15, True), fill=TEAL)
    yy += 28
    tier = r['odds_band'].split(' · ')[1]
    for o in odds_rows:
        mark = '◀ this protocol' if o['tier'] == tier else ''
        d.text((36, yy), f"{o['tier']}: {o['share']*100:.0f}% tokened ({o['tokened']}/{o['total']})  {mark}", font=font(14, True) if o['tier'] == tier else font(14), fill=TEAL if o['tier'] == tier else TEXT)
        yy += 20
    d.rounded_rectangle([36, H - 56, W - 36, H - 16], radius=8, fill=PANEL, outline=LINE)
    d.text((52, H - 46), f"4-week cost ${r['farm_cost_usd_4w']:.2f}  ·  {r['farm_hours_4w']} hours  ·  ${r['farm_cost_per_hour_usd']:.2f}/hour  ·  break-even airdrop value {usd(r['breakeven_usd'])} (if the farm earns 0.1% of supply — a scenario, not a promise)", font=font(14), fill=TEXT)
    return img

def filtered_shot(board, data):
    wl = [r for r in board if r['watchlist']]
    img = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(img)
    header(d, 'Token Radar v4 — Watchlist ★', 'The 40 protocols the house watchlist names · all covered, ranked by implied value')
    # active filter chips
    chips = ['Segment: Watchlist ★', 'Category: all', 'Chain: all', 'Momentum: any', 'Sort: rank']
    x = 36
    for c in chips:
        w = d.textlength(c, font=font(14, True)) + 24
        d.rounded_rectangle([x, 106, x + w, 106 + 34], radius=17, fill=(13, 60, 54), outline=TEAL)
        d.text((x + 12, 113), c, font=font(14, True), fill=TEAL)
        x += w + 10
    cols = [(36, 44, '#', 'l'), (88, 300, 'Protocol', 'l'), (396, 170, 'Category', 'l'),
            (574, 130, 'TVL', 'r'), (712, 90, '7d', 'r'), (810, 150, 'Implied value', 'r'),
            (968, 190, '50% range', 'r'), (1166, 110, 'Launch odds', 'r'), (1284, 90, 'Conf.', 'r')]
    trows = []
    for r in wl[:12]:
        chg = '—' if r['change_7d'] is None else ('+' if r['change_7d'] > 0 else '') + f"{r['change_7d']:.1f}%"
        ccol = TEXT if r['change_7d'] is None else (GREEN if r['change_7d'] > 0 else RED)
        trows.append([
            (str(r['rank']), False, TEXT),
            (r['name'] + ' ★', True, AMBER),
            (r['category'] or '—', False, TEXT),
            (usd(r['tvl_usd']), False, TEXT),
            (chg, False, ccol),
            (usd(r['implied_value_usd']), True, TEAL),
            (f"{usd(r['value_low_50'])}–{usd(r['value_high_50'])}", False, TEXT),
            (f"{r['launch_odds']*100:.0f}%", False, TEXT),
            (str(r['confidence']), False, TEXT),
        ])
    y = table(d, 164, trows, cols, row_h=44)
    d.text((36, H - 44), f"Watchlist 40/40 covered · top watchlist implied value {usd(wl[0]['implied_value_usd'])} ({wl[0]['name']}) · median watchlist implied {usd(sorted(r['implied_value_usd'] for r in wl)[len(wl)//2])}", font=font(13), fill=MUTED)
    return img

def main():
    board, data = load()
    os.makedirs(SHOTS, exist_ok=True)
    for name, fn in (('1-board.png', board_shot), ('2-detail.png', detail_shot), ('3-filtered.png', filtered_shot)):
        img = fn(board, data)
        path = os.path.join(SHOTS, name)
        img.save(path, optimize=True)
        print(name, img.size, os.path.getsize(path), 'bytes')

if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Regenerate the automatic dark theme inside index.html.

Every colour-bearing declaration in the page's <style> blocks gets a mirrored
rule under html[data-theme="dark"], in the same order and with the same
relative specificity, so the light cascade is preserved exactly in dark mode.
Light backgrounds become dark tinted surfaces, dark text becomes light text,
and light borders become dark borders. Brand-dark areas (hero, family card)
and translucent decorations are left as they are.

Run after any CSS change:  python3 tools/build-dark-theme.py  (or: npm run build:dark)
It reads the stylesheets of the dist/portal.css bundle (tools/build.mjs), in order, and rewrites
css/dark-theme.css. css/design-system.css (hand-themed tokens) is not read.
"""
import colorsys
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
INDEX = ROOT / 'index.html'
DARK = 'html[data-theme="dark"]'
OUTPUT = 'css/dark-theme.css'
# fonts.css has no colours; portal-plus.css styles its dark mode with the theme variables.
SKIP_FILES = {OUTPUT, 'css/design-system.css', 'css/fonts.css', 'css/portal-plus.css'}
BUILD = ROOT / 'tools' / 'build.mjs'

BG_PROPS = {'background', 'background-color', 'background-image'}
TEXT_PROPS = {'color', 'fill', 'stroke', '-webkit-text-fill-color', 'caret-color', 'text-decoration-color'}
BORDER_PROPS = {'border', 'border-color', 'border-top', 'border-right', 'border-bottom', 'border-left',
                'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
                'border-inline', 'border-inline-start', 'border-inline-end', 'border-block',
                'border-block-start', 'border-block-end', 'outline', 'outline-color'}
SHADOW_PROPS = {'box-shadow', 'text-shadow'}
ALL_PROPS = BG_PROPS | TEXT_PROPS | BORDER_PROPS | SHADOW_PROPS

COLOR_RE = re.compile(r'#[0-9a-fA-F]{3,8}\b|\b(?:white|black)\b|rgba?\([^)]*\)')


def parse_color(tok):
    t = tok.lower()
    if t == 'white':
        return 1, 1, 1, 1
    if t == 'black':
        return 0, 0, 0, 1
    if t.startswith('rgb'):
        nums = [x.strip() for x in t[t.index('(') + 1:-1].replace('/', ',').split(',') if x.strip()]
        r, g, b = (float(n) / 255 for n in nums[:3])
        a = float(nums[3]) if len(nums) > 3 else 1
        return r, g, b, a
    h = t[1:]
    if len(h) in (3, 4):
        h = ''.join(c * 2 for c in h)
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    a = int(h[6:8], 16) / 255 if len(h) == 8 else 1
    return r, g, b, a


def to_hex(r, g, b, a):
    out = '#' + ''.join(f'{round(max(0, min(1, c)) * 255):02x}' for c in (r, g, b))
    if a < 0.999:
        out += f'{round(a * 255):02x}'
    return out


def hls_of(r, g, b):
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if s < 0.14:            # near-neutral: adopt the portal's blue-grey hue
        h, s = 210 / 360, 0.38
    return h, l, s


def map_bg(tok):
    r, g, b, a = parse_color(tok)
    if a < 0.6:
        return tok                      # translucent decoration — keep
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if l < 0.55:
        return tok                      # already dark (brand areas) — keep
    h, l, s = hls_of(r, g, b)
    l2 = 0.115 + (1 - l) * 0.55
    s2 = min(s, 0.6) * 0.62
    return to_hex(*colorsys.hls_to_rgb(h, l2, s2), a)


def map_text(tok):
    r, g, b, a = parse_color(tok)
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if l >= 0.6:
        return tok                      # light text on brand surfaces — keep
    h, l, s = hls_of(r, g, b)
    l2 = 0.93 - l * 0.55
    s2 = min(s, 0.75) * (0.5 if s < 0.2 else 0.85)
    return to_hex(*colorsys.hls_to_rgb(h, l2, s2), a)


def map_border(tok):
    r, g, b, a = parse_color(tok)
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if l < 0.55 or a < 0.35:
        return tok
    h, l, s = hls_of(r, g, b)
    l2 = 0.2 + (1 - l) * 0.45
    return to_hex(*colorsys.hls_to_rgb(h, l2, min(s, 0.5) * 0.55), a)


def map_shadow(tok):
    r, g, b, a = parse_color(tok)
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if l < 0.5:                         # dark soft shadow -> deeper black shadow
        return to_hex(0, 0, 0, min(0.6, a * 2.6 + 0.08))
    return map_bg(tok) if a >= 0.6 else to_hex(*colorsys.hls_to_rgb(*hls_of(r, g, b)[:1], 0.3, 0.3), a)


def transform(prop, value):
    if prop in BG_PROPS:
        fn = map_bg
    elif prop in TEXT_PROPS:
        fn = map_text
    elif prop in BORDER_PROPS:
        fn = map_border
    else:
        fn = map_shadow
    return COLOR_RE.sub(lambda m: fn(m.group(0)), value)


def map_custom_prop(name, value, sel):
    """Component-scoped colour variables (e.g. --tile, --edge, --accent).

    Root-level variables are the design-system tokens and are themed by hand
    in the design-system block, so they are skipped here.
    """
    if re.match(r'\s*(:root|html)\b', sel) or not re.fullmatch(r'#[0-9a-fA-F]{3,8}', value):
        return None
    r, g, b, a = parse_color(value)
    light = colorsys.rgb_to_hls(r, g, b)[1] > 0.75
    if re.search(r'edge|border|line|ring', name):
        return map_border(value) if light else value
    return map_bg(value) if light else map_text(value)


def dark_selector(sel):
    out = []
    for part in split_top(sel, ','):
        p = part.strip()
        if not p:
            continue
        if p.startswith(':root'):
            out.append(DARK + p[5:])
        elif re.match(r'html(?![\w-])', p):
            out.append(DARK + p[4:])
        else:
            out.append(f'{DARK} {p}')
    return ','.join(out)


def split_top(text, ch):
    parts, depth, cur = [], 0, ''
    for c in text:
        if c in '([':
            depth += 1
        elif c in ')]':
            depth -= 1
        if c == ch and depth == 0:
            parts.append(cur)
            cur = ''
        else:
            cur += c
    parts.append(cur)
    return parts


def parse_block(css, i=0):
    """Return list of nodes: ('rule', selector, decls) or ('at', prelude, children)."""
    nodes = []
    n = len(css)
    while i < n:
        j = css.find('{', i)
        k = css.find('}', i)
        if j == -1 or (k != -1 and k < j):
            return nodes, (k + 1 if k != -1 else n)
        prelude = css[i:j].strip()
        if prelude.startswith('@'):
            if re.match(r'@(media|supports|layer|container)\b', prelude):
                children, i = parse_block(css, j + 1)
                nodes.append(('at', prelude, children))
            else:                       # @keyframes, @font-face… skip balanced block
                depth, p = 0, j
                while p < n:
                    if css[p] == '{':
                        depth += 1
                    elif css[p] == '}':
                        depth -= 1
                        if depth == 0:
                            break
                    p += 1
                i = p + 1
            continue
        end = css.find('}', j)
        nodes.append(('rule', prelude, css[j + 1:end]))
        i = end + 1
    return nodes, i


def emit(nodes):
    out = []
    for node in nodes:
        if node[0] == 'at':
            inner = emit(node[2])
            if inner:
                out.append(f'{node[1]}{{{inner}}}')
            continue
        _, sel, body = node
        decls = []
        for d in split_top(body, ';'):
            if ':' not in d:
                continue
            prop, val = d.split(':', 1)
            prop = prop.strip().lower()
            if prop.startswith('--'):
                new = map_custom_prop(prop, val.strip(), sel)
                if new is None:
                    continue
            elif prop not in ALL_PROPS:
                continue
            else:
                new = transform(prop, val.strip())
            decls.append(f'{prop}:{new}')
        if decls and sel:
            out.append(f'{dark_selector(sel)}{{{";".join(decls)}}}')
    return '\n'.join(out)


def main():
    # index.html loads one bundle (dist/portal.css); tools/build.mjs lists its sheets in order.
    bundle = re.search(r"'dist/portal\.css':\s*\[([^\]]*)\]", BUILD.read_text(encoding='utf-8'))
    sheets = re.findall(r"'(css/[^']+)'", bundle.group(1)) if bundle else []
    if OUTPUT not in sheets:
        sys.exit(f'{OUTPUT} is not in the dist/portal.css bundle (tools/build.mjs)')
    css_parts = [(ROOT / s).read_text(encoding='utf-8') for s in sheets if s not in SKIP_FILES]
    css = re.sub(r'/\*.*?\*/', '', '\n'.join(css_parts), flags=re.S)
    nodes, _ = parse_block(css)
    generated = ('/* AUTO-GENERATED by tools/build-dark-theme.py — do not edit by hand. */\n'
                 + emit(nodes) + '\n')
    (ROOT / OUTPUT).write_text(generated, encoding='utf-8')
    print(f'{OUTPUT}: {generated.count(chr(10))} rules, {len(generated) / 1024:.1f} KiB')


if __name__ == '__main__':
    main()

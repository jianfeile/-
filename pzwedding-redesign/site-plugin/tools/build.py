#!/usr/bin/env python3
"""Builds the pz-wedding-site plugin from src/ into dist/pz-wedding-site (+ zip).

    python3 tools/build.py [--noto /path/to/NotoSerifSC[wght].ttf]

Needs: Pillow (with WebP), beautifulsoup4, fonttools, brotli.
Build-time placeholders in src/*.html use {{name}}; what is left for PHP to fill at
request time is written as %%NAME%%.
"""
import hashlib, io, json, os, re, shutil, sys, zipfile
from bs4 import BeautifulSoup
from PIL import Image, ImageEnhance
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'src')
PHP = os.path.join(ROOT, 'plugin')
OUT = os.path.join(ROOT, 'dist', 'pz-wedding-site')
LANGS = ['fr', 'en', 'zh']
HTML_LANG = {'fr': 'fr', 'en': 'en', 'zh': 'zh-Hans'}

def read(p, mode='r'):
    with open(os.path.join(SRC, p), mode, **({} if 'b' in mode else {'encoding': 'utf-8'})) as f:
        return f.read()

def write(p, data):
    p = os.path.join(OUT, p)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'wb') as f:
        f.write(data if isinstance(data, bytes) else data.encode('utf-8'))

# ---------------------------------------------------------------- images
# key: (widths, webp quality, sizes attribute)
IMG = {
    'hero': ([480, 743], 80, '(max-width:980px) 78vw, 470px'),
    'hero2': ([260, 500], 76, '(max-width:980px) 120px, 190px'),
    's1': ([300], 74, None), 's2': ([300], 74, None), 's3': ([300], 74, None),
    'e1': ([520, 1000], 76, '(max-width:980px) 92vw, 380px'),
    'e2': ([520, 1000], 76, '(max-width:980px) 92vw, 380px'),
    'e3': ([520, 800], 76, '(max-width:980px) 92vw, 380px'),
    'o1': ([360], 74, None), 'o2': ([360], 74, None), 'o3': ([360], 74, None),
    'brk': ([800, 1600], 74, '100vw'),
    'l1': ([500, 800], 76, '(max-width:980px) 250px, 230px'),
    'l2': ([500, 700], 76, '(max-width:980px) 250px, 230px'),
    'l3': ([500, 700], 76, '(max-width:980px) 250px, 230px'),
    'l4': ([500, 700], 76, '(max-width:980px) 250px, 230px'),
    'l5': ([500, 700], 76, '(max-width:980px) 250px, 230px'),
    **{'i%d' % n: ([400, 760], 76, '(max-width:980px) 46vw, 290px') for n in range(1, 8)},
    'r1': ([480, 800], 76, '(max-width:980px) 80vw, 480px'),
    'r2': ([420], 74, None),
    'qr': ([520], 90, None),
}

def grade(im):
    """Same warm grade as the launched version."""
    im = ImageEnhance.Color(im).enhance(0.88)
    im = Image.blend(im, Image.new('RGB', im.size, (246, 228, 210)), 0.07)
    return ImageEnhance.Contrast(im).enhance(1.03)

def build_images():
    info = {}
    for key, (widths, q, sizes) in IMG.items():
        im = Image.open(os.path.join(SRC, 'img-src', key + '.jpg')).convert('RGB')
        if key == 'hero':
            # The hero is shown as a 47:64 portrait arch; crop once here instead of
            # shipping the whole landscape frame (object-position was 26% 50%).
            w = round(im.height * 47 / 64)
            x = round((im.width - w) * 0.26)
            im = im.crop((x, 0, x + w, im.height))
        files = []
        for wpx in widths:
            wpx = min(wpx, im.width)
            r = im.resize((wpx, round(im.height * wpx / im.width)), Image.LANCZOS) if wpx < im.width else im
            if key != 'qr':
                r = grade(r)
            b = io.BytesIO()
            r.save(b, 'WEBP', quality=q, method=6)
            name = 'img/%s-%d.webp' % (key, wpx)
            write('assets/' + name, b.getvalue())
            files.append({'f': name, 'w': r.width, 'h': r.height, 'bytes': b.tell()})
        info[key] = {'files': files, 'sizes': sizes}
    # Share card 1200x630 (JPEG: the most widely supported format for link previews)
    im = Image.open(os.path.join(SRC, 'img-src', 'hero.jpg')).convert('RGB')
    h = round(im.width * 630 / 1200)
    y = (im.height - h) // 2
    og = grade(im.crop((0, y, im.width, y + h)).resize((1200, 630), Image.LANCZOS))
    b = io.BytesIO(); og.save(b, 'JPEG', quality=84, optimize=True, progressive=True)
    write('assets/img/share.jpg', b.getvalue())
    return info

# ---------------------------------------------------------------- fonts
LATIN = ('U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+0160-0161,U+0178,U+017D-017E,U+02C6,U+02DC,'
         'U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2039-203A,U+20AC,U+2122')

def subset_font(src, dst, limits, unicodes=None, text=None):
    f = TTFont(src)
    f = instancer.instantiateVariableFont(f, limits)
    tmp = io.BytesIO(); f.save(tmp); tmp.seek(0); f = TTFont(tmp)  # reload: subsetting a freshly instanced font trips on lazy gvar data
    o = subset.Options()
    o.flavor = 'woff2'
    o.layout_features = ['*']
    o.name_IDs = [1, 2, 3, 4, 6]
    o.notdef_outline = True
    s = subset.Subsetter(o)
    if unicodes:
        s.populate(unicodes=subset.parse_unicodes(unicodes.replace('U+', '')))
    else:
        s.populate(text=text)
    s.subset(f)
    b = io.BytesIO(); f.flavor = 'woff2'; f.save(b)
    write(dst, b.getvalue())
    return b.tell()

def build_fonts(zh_text, noto):
    fs = os.path.join(SRC, 'fonts-src')
    sizes = {}
    sizes['bodoni'] = subset_font(os.path.join(fs, 'bodoni.ttf'), 'assets/fonts/bodoni-moda.woff2', {'opsz': 20, 'wght': (400, 500)}, LATIN)
    sizes['bodoni-i'] = subset_font(os.path.join(fs, 'bodoni-i.ttf'), 'assets/fonts/bodoni-moda-italic.woff2', {'opsz': 20, 'wght': 400}, LATIN)
    sizes['figtree'] = subset_font(os.path.join(fs, 'figtree.ttf'), 'assets/fonts/figtree.woff2', {'wght': (300, 600)}, LATIN)
    cache = os.path.join(fs, 'noto-serif-sc-subset.woff2')
    chars = ''.join(sorted(set(c for c in zh_text if ord(c) > 0x2E7F)))
    stamp = hashlib.sha1(chars.encode()).hexdigest()
    stamp_file = cache + '.sha1'
    if noto and os.path.exists(noto):
        sizes['noto'] = subset_font(noto, 'assets/fonts/noto-serif-sc.woff2', {'wght': (400, 500)}, text=chars)
        shutil.copy(os.path.join(OUT, 'assets/fonts/noto-serif-sc.woff2'), cache)
        open(stamp_file, 'w').write(stamp)
    else:
        if not os.path.exists(cache) or open(stamp_file).read() != stamp:
            sys.exit('Chinese text changed: rerun with --noto <NotoSerifSC[wght].ttf> to rebuild the subset.')
        write('assets/fonts/noto-serif-sc.woff2', open(cache, 'rb').read())
        sizes['noto'] = os.path.getsize(cache)
    for n in ('bodonimoda', 'figtree', 'notoserifsc'):
        write('assets/fonts/OFL-%s.txt' % n, open(os.path.join(fs, 'OFL-%s.txt' % n), 'rb').read())
    return sizes

FONT_CSS = '''@font-face{font-family:"Bodoni Moda";font-style:normal;font-weight:400 500;font-display:swap;src:url(fonts/bodoni-moda.woff2) format("woff2")}
@font-face{font-family:"Bodoni Moda";font-style:italic;font-weight:400;font-display:swap;src:url(fonts/bodoni-moda-italic.woff2) format("woff2")}
@font-face{font-family:"Figtree";font-style:normal;font-weight:300 600;font-display:swap;src:url(fonts/figtree.woff2) format("woff2")}
@font-face{font-family:"Noto Serif SC";font-style:normal;font-weight:400 500;font-display:swap;src:url(fonts/noto-serif-sc.woff2) format("woff2");unicode-range:U+2E80-9FFF,U+F900-FAFF,U+FE30-FE4F,U+FF00-FFEF}
'''

# ---------------------------------------------------------------- html
def frag(html):
    return BeautifulSoup(html, 'html.parser')

def localise(html, lang, t, img):
    """Apply one language to a source template and resolve images."""
    soup = frag(html)
    for e in soup.select('[data-i]'):
        key = e['data-i']; del e['data-i']
        e.clear(); e.append(frag(t[key]))
    for e in soup.select('[data-iaria]'):
        e['aria-label'] = t[e['data-iaria']]; del e['data-iaria']
    for e in soup.select('[data-ialt]'):
        del e['data-ialt']
    for e in soup.select('img'):
        m = re.fullmatch(r'\{\{(\w+)\}\}', e.get('src', ''))
        if not m:
            continue
        key = m.group(1); d = img[key]; big = d['files'][-1]
        e['src'] = '%%A%%' + big['f']
        if len(d['files']) > 1:
            e['srcset'] = ', '.join('%%A%%' + f['f'] + ' %dw' % f['w'] for f in d['files'])
            e['sizes'] = d['sizes']
        e['width'] = big['w']; e['height'] = big['h']
        e['alt'] = t['alt'].get(key, '') if e.get('alt') else ''
        if key == 'hero':
            e['fetchpriority'] = 'high'
            if e.has_attr('loading'): del e['loading']
        else:
            e['decoding'] = 'async'
            if key not in ('hero2',): e['loading'] = 'lazy'
    for e in soup.select('a[href]'):
        m = re.fullmatch(r'\{\{(i\d)\}\}', e['href'])
        if m:
            e['href'] = '%%A%%' + img[m.group(1)]['files'][-1]['f']
    for e in soup.select('.lang a'):
        if e.get('data-l') == lang:
            e['aria-current'] = 'page'
        del e['data-l']
    out = soup.decode(formatter='minimal')
    out = re.sub(r'\{\{([A-Z_]+)\}\}', r'%%\1%%', out)
    left = re.findall(r'\{\{.*?\}\}', out)
    assert not left, left
    return out

def text_of(html):
    return frag(html).get_text(' ', strip=True)

def main():
    noto = sys.argv[sys.argv.index('--noto') + 1] if '--noto' in sys.argv else None
    shutil.rmtree(os.path.join(ROOT, 'dist'), ignore_errors=True)
    os.makedirs(OUT)
    i18n = json.loads(read('i18n.json'))
    privacy = json.loads(read('privacy.json'))
    assert set(i18n['fr']) == set(i18n['en']) == set(i18n['zh']), 'i18n keys differ between languages'

    img = build_images()

    zh_all = json.dumps(i18n['zh'], ensure_ascii=False) + json.dumps(privacy['zh'], ensure_ascii=False) + '中文微信'
    fsz = build_fonts(zh_all, noto)

    # assets with content hashes in the file name (safe to cache for a year)
    css = FONT_CSS + read('site.css')
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    css = re.sub(r'\n\s*\n+', '\n', css).strip() + '\n'
    js = read('site.js')
    css_name = 'site-%s.css' % hashlib.sha1(css.encode()).hexdigest()[:10]
    js_name = 'site-%s.js' % hashlib.sha1(js.encode()).hexdigest()[:10]
    write('assets/' + css_name, css)
    write('assets/' + js_name, js)

    body = read('body.html'); doc = read('doc.html')
    JS_KEYS = ['errName', 'errContact', 'errDate', 'errRate', 'errSend', 'sending', 'waDate', 'waGuests', 'waHead']
    meta = {'css': css_name, 'js': js_name, 'hero': img['hero'], 'langs': {}}
    for l in LANGS:
        t = i18n[l]
        write('pages/home-%s.html' % l, localise(body, l, t, img))
        write('pages/doc-%s.html' % l, localise(doc, l, t, img))
        faq = [{'q': text_of(t['f%dq' % n]), 'a': text_of(t['f%da' % n])} for n in range(1, 5)]
        meta['langs'][l] = {
            'html_lang': HTML_LANG[l], 'title': t['title'], 'desc': t['desc'], 'og_title': t['ogTitle'], 'og_desc': t['ogDesc'],
            'site_desc': t['siteDesc'], 'share_alt': t['alt']['hero'], 'faq': faq, 'offer': text_of(t['o1h']),
            'js': {k: t[k] for k in JS_KEYS},
            'nf': {'title': t['nfTitle'], 'h1': t['nfH1'], 'p': t['nfP'], 'back': t['back']},
            'legal_label': t['ftLegal'], 'instagram_label': t['cIg'], 'lang_label': t['langLabel'],
            'privacy': privacy[l],
        }
    write('pages/meta.json', json.dumps(meta, ensure_ascii=False, separators=(',', ':')))
    write('pages/index.php', '<?php // Silence is golden.\n')
    write('assets/index.php', '<?php // Silence is golden.\n')

    for base, _, files in os.walk(PHP):
        for f in files:
            p = os.path.join(base, f)
            write(os.path.relpath(p, PHP), open(p, 'rb').read())

    z = os.path.join(ROOT, 'dist', 'pz-wedding-site.zip')
    with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED) as zf:
        for base, _, files in os.walk(OUT):
            for f in sorted(files):
                p = os.path.join(base, f)
                zf.write(p, os.path.join('pz-wedding-site', os.path.relpath(p, OUT)))
    tot = sum(f['bytes'] for d in img.values() for f in d['files'])
    print('images: %d files, %d KB | hero %s' % (sum(len(d['files']) for d in img.values()), tot // 1024, [(f['w'], f['bytes'] // 1024) for f in img['hero']['files']]))
    print('fonts (KB):', {k: v // 1024 for k, v in fsz.items()})
    print('css %d B, js %d B, zip %d KB' % (len(css.encode()), len(js.encode()), os.path.getsize(z) // 1024))

if __name__ == '__main__':
    main()

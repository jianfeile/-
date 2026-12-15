#!/usr/bin/env python3
"""Builds the pz-wedding-site plugin from src/ into dist/pz-wedding-site (+ zip).

    python3 tools/build.py [--noto /path/to/NotoSerifSC[wght].ttf]

Needs: Pillow (with WebP), beautifulsoup4, fonttools, brotli.
Build-time placeholders in src/*.html use {{name}}; what is left for PHP to fill at
request time is written as %%NAME%%.
"""
import datetime, hashlib, io, json, os, re, shutil, sys, zipfile
from bs4 import BeautifulSoup, NavigableString
from PIL import Image, ImageDraw, ImageEnhance, ImageFont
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

def write_hashed(p, data):
    """Write an asset under a name that contains a hash of its content
    (assets/img/hero-743.1a2b3c4d.webp) and return the name relative to assets/."""
    base, ext = os.path.splitext(p)
    name = '%s.%s%s' % (base, hashlib.sha1(data).hexdigest()[:8], ext)
    write('assets/' + name, data)
    return name

def write_php(p, text):
    """Generated text is shipped as a PHP file that returns a nowdoc string: the web
    server never serves it as a page, and its content is never executed."""
    assert 'PZWS_FRAGMENT' not in text
    write(p, "<?php\ndefined( 'ABSPATH' ) || exit;\nreturn <<<'PZWS_FRAGMENT'\n" + text + "\nPZWS_FRAGMENT;\n")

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
    **{'i%d' % n: ([400, 760], 76, '(max-width:980px) 46vw, 380px') for n in range(1, 8)},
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
            name = write_hashed('img/%s-%d.webp' % (key, wpx), b.getvalue())
            files.append({'f': name, 'w': r.width, 'h': r.height, 'bytes': b.tell()})
        info[key] = {'files': files, 'sizes': sizes}
    return info

def bodoni(size, wght=500):
    f = ImageFont.truetype(os.path.join(SRC, 'fonts-src', 'bodoni.ttf'), size)
    axes = [a['name'] if isinstance(a['name'], str) else a['name'].decode() for a in f.get_variation_axes()]
    f.set_variation_by_axes([20 if 'ptical' in n else wght for n in axes])
    return f

def spaced(draw, xy, text, font, fill, tracking, anchor_center=True):
    """Draw letter-spaced text centred on xy[0]."""
    widths = [draw.textlength(c, font=font) for c in text]
    total = sum(widths) + tracking * (len(text) - 1)
    x = xy[0] - total / 2
    for c, w in zip(text, widths):
        draw.text((x, xy[1]), c, font=font, fill=fill)
        x += w + tracking

def build_brand():
    """Share card (1200x630 JPEG: the format every link preview accepts) and fallback icons."""
    out = {}
    im = Image.open(os.path.join(SRC, 'img-src', 'brk.jpg')).convert('RGB')
    h = round(im.width * 630 / 1200)
    og = grade(im.crop((0, 0, im.width, h)).resize((1200, 630), Image.LANCZOS))
    shade = Image.new('L', (1, 630), 0)
    for y in range(630):
        shade.putpixel((0, y), int(max(0, (y - 250) / 380) ** 1.4 * 200))
    og = Image.composite(Image.new('RGB', og.size, (28, 26, 24)), og, shade.resize(og.size))
    d = ImageDraw.Draw(og)
    spaced(d, (600, 452), 'PZ WEDDING', bodoni(74), (248, 244, 238), 26)
    f2 = ImageFont.truetype(os.path.join(SRC, 'fonts-src', 'figtree.ttf'), 21)
    f2.set_variation_by_axes([500])
    spaced(d, (600, 556), 'PARIS', f2, (227, 185, 171), 13)
    b = io.BytesIO(); og.save(b, 'JPEG', quality=86, optimize=True, progressive=True)
    out['share'] = write_hashed('img/share.jpg', b.getvalue())
    for size in (32, 180, 192):
        ss = 4
        ic = Image.new('RGB', (size * ss, size * ss), (28, 26, 24))
        d = ImageDraw.Draw(ic)
        f = bodoni(round(size * ss * 0.5))
        box = d.textbbox((0, 0), 'PZ', font=f)
        d.text(((size * ss - (box[2] - box[0])) / 2 - box[0], (size * ss - (box[3] - box[1])) / 2 - box[1]), 'PZ', font=f, fill=(248, 244, 238))
        b = io.BytesIO(); ic.resize((size, size), Image.LANCZOS).save(b, 'PNG', optimize=True)
        out['icon%d' % size] = write_hashed('img/icon-%d.png' % size, b.getvalue())
    return out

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
    return write_hashed(dst, b.getvalue())

def build_fonts(zh_text, noto):
    fs = os.path.join(SRC, 'fonts-src')
    names = {}
    names['bodoni'] = subset_font(os.path.join(fs, 'bodoni.ttf'), 'fonts/bodoni-moda.woff2', {'opsz': 20, 'wght': (400, 500)}, LATIN)
    names['bodoni_i'] = subset_font(os.path.join(fs, 'bodoni-i.ttf'), 'fonts/bodoni-moda-italic.woff2', {'opsz': 20, 'wght': 400}, LATIN)
    names['figtree'] = subset_font(os.path.join(fs, 'figtree.ttf'), 'fonts/figtree.woff2', {'wght': (300, 600)}, LATIN)
    # Noto Serif SC is cut down to exactly the Chinese characters the site uses. The
    # full font (25 MB) is not in the repository: the subset is cached next to its
    # character list and rebuilt with --noto when the Chinese text changes.
    cache = os.path.join(fs, 'noto-serif-sc-subset.woff2')
    chars = ''.join(sorted(set(c for c in zh_text if ord(c) > 0x2E7F)))
    stamp = hashlib.sha1(chars.encode()).hexdigest()
    stamp_file = cache + '.sha1'
    if noto and os.path.exists(noto):
        names['noto'] = subset_font(noto, 'fonts/noto-serif-sc.woff2', {'wght': (400, 500)}, text=chars)
        shutil.copy(os.path.join(OUT, 'assets', names['noto']), cache)
        open(stamp_file, 'w').write(stamp)
    else:
        if not os.path.exists(cache) or open(stamp_file).read() != stamp:
            sys.exit('Chinese text changed: rerun with --noto <NotoSerifSC[wght].ttf> to rebuild the subset.')
        names['noto'] = write_hashed('fonts/noto-serif-sc.woff2', open(cache, 'rb').read())
    for n in ('bodonimoda', 'figtree', 'notoserifsc'):
        write('assets/fonts/OFL-%s.txt' % n, open(os.path.join(fs, 'OFL-%s.txt' % n), 'rb').read())
    return names

def font_css(n):
    u = lambda k: os.path.basename(n[k])
    return ('@font-face{font-family:"Bodoni Moda";font-style:normal;font-weight:400 500;font-display:swap;src:url(fonts/%s) format("woff2")}\n'
            '@font-face{font-family:"Bodoni Moda";font-style:italic;font-weight:400;font-display:swap;src:url(fonts/%s) format("woff2")}\n'
            '@font-face{font-family:"Figtree";font-style:normal;font-weight:300 600;font-display:swap;src:url(fonts/%s) format("woff2")}\n'
            '@font-face{font-family:"Noto Serif SC";font-style:normal;font-weight:400 500;font-display:swap;src:url(fonts/%s) format("woff2");unicode-range:U+2E80-9FFF,U+F900-FAFF,U+FE30-FE4F,U+FF00-FFEF}\n'
            % (u('bodoni'), u('bodoni_i'), u('figtree'), u('noto')))

# ---------------------------------------------------------------- typography
NBSP = '\u00a0'

def typo(text, lang):
    """House typography, applied to visible text only (never to markup)."""
    if lang in ('fr', 'en'):
        text = text.replace("'", '\u2019')
    if lang == 'fr':
        text = re.sub(r' ([:;?!»])', NBSP + r'\1', text)
        text = text.replace('« ', '«' + NBSP)
        text = re.sub(r'(\d) €', r'\1' + NBSP + '€', text)
        text = text.replace('N° ', 'N°' + NBSP)
    return text

def typo_html(html, lang):
    soup = BeautifulSoup(html, 'html.parser')
    typo_soup(soup, lang)
    return soup.decode(formatter='minimal')

def typo_soup(soup, lang):
    for node in list(soup.find_all(string=True)):
        if node.parent.name in ('script', 'style') or type(node) is not NavigableString:
            continue
        new = typo(str(node), lang)
        if new != str(node):
            node.replace_with(NavigableString(new))
    for e in soup.find_all(True):
        for a in ('alt', 'aria-label', 'title'):
            if e.has_attr(a):
                e[a] = typo(e[a], lang)

def typo_deep(v, lang):
    if isinstance(v, str):
        return typo(v, lang)
    if isinstance(v, dict):
        return {k: typo_deep(x, lang) for k, x in v.items()}
    if isinstance(v, list):
        return [typo_deep(x, lang) for x in v]
    return v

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
    for e in soup.select('.offer .no'):
        # "N° 01" is French; English writes "No. 01", Chinese just the number.
        e.string = e.get_text().replace('N° ', {'fr': 'N° ', 'en': 'No. ', 'zh': ''}[lang])
    typo_soup(soup, lang)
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
    brand = build_brand()

    zh_all = json.dumps(i18n['zh'], ensure_ascii=False) + json.dumps(privacy['zh'], ensure_ascii=False) + '中文微信'
    fonts = build_fonts(zh_all, noto)

    # Every generated asset carries a hash of its content in its name, so assets/
    # can be cached for a year (see assets/.htaccess) and a rebuild never serves stale files.
    css = font_css(fonts) + read('site.css')
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    css = re.sub(r'\n\s*\n+', '\n', css).strip() + '\n'
    js = read('site.js')
    css_name = write_hashed('site.css', css.encode())
    js_name = write_hashed('site.js', js.encode())
    write('assets/.htaccess', '# Generated files have a content hash in their name: safe to cache for a year.\n'
          '<IfModule mod_headers.c>\n<FilesMatch "\\.[0-9a-f]{8}\\.(css|js|webp|jpg|png|woff2)$">\n'
          'Header set Cache-Control "public, max-age=31536000, immutable"\n</FilesMatch>\n</IfModule>\n')

    body = read('body.html'); doc = read('doc.html')
    JS_KEYS = ['errName', 'errContact', 'errDate', 'errGuests', 'errRate', 'errSend', 'sending', 'waDate', 'waGuests', 'waHead', 'waSep']
    meta = {'css': css_name, 'js': js_name, 'hero': img['hero'], 'fonts': fonts, 'brand': brand,
            'built': datetime.date.today().isoformat(), 'policy_updated': privacy['updated'], 'langs': {}}
    for l in LANGS:
        t = i18n[l]
        write_php('pages/home-%s.php' % l, localise(body, l, t, img))
        write_php('pages/doc-%s.php' % l, localise(doc, l, t, img))
        faq = [{'q': text_of(t['f%dq' % n]), 'a': text_of(t['f%da' % n])} for n in range(1, 5)]
        pv = dict(privacy[l])
        pv['html'] = pv['html'].replace('{{FMWA}}', t['fmWa'])
        for k in ('html', 'trackers', 'notrackers'):
            pv[k] = typo_html(pv[k], l)
        for k in ('title', 'desc', 'h1', 'mailbox', 'abroad_one', 'abroad_two', 'gmail'):
            pv[k] = typo(pv[k], l)
        m = {
            'title': t['title'], 'desc': t['desc'], 'og_title': t['ogTitle'], 'og_desc': t['ogDesc'],
            'site_desc': t['siteDesc'], 'share_alt': 'PZ Wedding, Paris', 'faq': faq, 'offer': text_of(t['o1h']),
            'js': {k: t[k] for k in JS_KEYS},
            'nf': {'title': t['nfTitle'], 'h1': t['nfH1'], 'p': t['nfP'], 'back': t['back']},
            'legal_label': t['ftLegal'], 'instagram_label': t['cIg'], 'lang_label': t['langLabel'],
        }
        m = typo_deep(m, l)
        m['js']['waSep'] = t['waSep']  # plain spaces in the WhatsApp message
        m['html_lang'] = HTML_LANG[l]
        m['privacy'] = pv
        meta['langs'][l] = m
    write_php('pages/meta.php', json.dumps(meta, ensure_ascii=False, separators=(',', ':')))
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
    print('css %d B, js %d B, zip %d KB' % (len(css.encode()), len(js.encode()), os.path.getsize(z) // 1024))

if __name__ == '__main__':
    main()

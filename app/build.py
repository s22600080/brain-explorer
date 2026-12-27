"""폰 앱에 넣을 파일을 app/android/site에 모은다. 3D 라이브러리와 글꼴까지 담아 인터넷 없이 열린다. 먼저: npm i --prefix app/fonts"""
import re, shutil
from pathlib import Path
HERE = Path(__file__).parent; SITE = HERE / 'android/site'; NM = HERE / 'fonts/node_modules'
shutil.rmtree(SITE, ignore_errors=True); (SITE / 'fonts').mkdir(parents=True)
html = (HERE.parent / 'index.html').read_text('utf-8')
html, a = re.subn(r'<link rel="stylesheet" href="https://fonts\.googleapis\.com[^>]*>', '<link rel="stylesheet" href="fonts/fonts.css"><link rel="stylesheet" href="app.css">', html)
html, b = re.subn(r'<script src="https://cdnjs[^>]*three\.min\.js">', '<script src="three.min.js">', html)
assert (a, b) == (1, 1) and 'https://' not in html, '바깥 주소가 남아 있다'
html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8"><script src="keep.js"></script>', 1)
i = html.rindex('</body>'); html = html[:i] + '<script src="app.js"></script>\n' + html[i:]
(SITE / 'index.html').write_text(html, 'utf-8')
for f in ('app.js', 'app.css', 'privacy.html', 'keep.js'): shutil.copy(HERE / f, SITE)
(SITE / 'privacy.html').write_text((SITE / 'privacy.html').read_text('utf-8').replace('href="../redesign.css"', 'href="redesign.css"'), 'utf-8')
shutil.copy(HERE.parent / 'redesign.css', SITE)
shutil.copy(NM / 'three/build/three.min.js', SITE); shutil.copy(HERE.parent / 'link.js', SITE)
css = ''
for name, ws in (('do-hyeon', (400,)), ('jua', (400,)), ('ibm-plex-sans-kr', (400, 600, 700))):
    src = NM / '@fontsource' / name
    for w in ws:
        rules = (src / f'{w}.css').read_text('utf-8')
        for f in set(re.findall(r'\./files/([\w.-]+\.woff2)', rules)): shutil.copy(src / 'files' / f, SITE / 'fonts' / f)
        css += re.sub(r',\s*url\(\./files/[\w.-]+\.woff\) format\(.woff.\)', '', rules).replace('./files/', '')
(SITE / 'fonts/fonts.css').write_text(css, 'utf-8')
print(sum(p.stat().st_size for p in SITE.rglob('*') if p.is_file()) // 1024, 'KB')

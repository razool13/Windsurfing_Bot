import re,json,glob,sys,html
from pages import CASES
W=lambda t:re.findall(r'\d+(?:[.,]\d+)?|[¼½¾]|[A-Za-zא-ת]+',re.sub(r'["״׳\']','',t))
for m in('gemini-3.8-flash','gemini-3.5-flash-lite'):
    for n,c in CASES.items():
        h=re.sub(r'<p class=x>.*?</p>|<span class=s>.*?</span>',' ',' '.join(c['pages']));src=W(html.unescape(re.sub(r'<[^>]+>',' ',h)))
        for f in sorted(glob.glob(f'{sys.argv[1]}/{m}_{n}_*.json')):
            o=json.load(open(f));got=W(' '.join(o['source_lines']));g=list(got);miss=[]
            for w in src:
                if w in g:g.remove(w)
                else:miss.append(w)
            print(m[7:],n,f"{len(src)-len(miss)}/{len(src)}",'missing',miss,'extra',g)

import json,os,io,random
from pages import CASES
from playwright.sync_api import sync_playwright
from PIL import Image,ImageFilter
import numpy as np
d=os.getcwd();F=lambda n,f,w:f"@font-face{{font-family:{n};font-weight:{w};src:url(file://{d}/fonts/{f}/files/{f}-hebrew-{w}-normal.woff2)}}"
css=F('frank','frank-ruhl-libre',400)+F('frank','frank-ruhl-libre',700)+F('hand','gveret-levin',400)+F('assistant','assistant',400)+F('assistant','assistant',700)
base="body{margin:0;width:1000px;background:#f3ecdd;color:#2a2420;font-size:27px;line-height:1.42;padding:70px;box-sizing:border-box;min-height:1380px}h1{font-size:50px;margin:0 0 14px}h2{font-size:30px;margin:12px 0 2px}p{margin:9px 0}.c{columns:2}.two{columns:2;column-gap:50px;font-size:24px}.t{background:#e6dcc4;padding:14px}.x{font-size:19px;color:#786}.i{font-style:italic}.s{position:relative;color:#5b3517}.s:after{content:'';position:absolute;inset:-12px -18px;background:#4d2a12;border-radius:45% 55% 40% 60%}.hand{font-size:39px;line-height:1.35;background:#fffef6 repeating-linear-gradient(transparent 0 51px,#b9cbe0 51px 53px)}"
rnd=np.random.default_rng(7);random.seed(7)
def photo(im):
    W,H=im.size;o=Image.new('RGB',(W+160,H+160),(92,70,54));j=lambda:random.randint(15,75)
    dst=[(j(),j()),(W+160-j(),j()),(W+160-j(),H+160-j()),(j(),H+160-j())];src=[(0,0),(W,0),(W,H),(0,H)]
    A=[];B=[]
    for (x,y),(u,v) in zip(dst,src):A+=[[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]];B+=[u,v]
    k=np.linalg.solve(np.array(A,float),np.array(B,float));w=im.transform(o.size,Image.PERSPECTIVE,k,Image.BICUBIC,fillcolor=(92,70,54))
    a=np.asarray(w,float);h,wd=a.shape[:2];y,x=np.mgrid[0:h,0:wd];light=1.05-.42*(x/wd)*(.4+.6*y/h);a=a*light[...,None]*np.array([1.0,.96,.86])+rnd.normal(0,7,a.shape)
    return Image.fromarray(a.clip(0,255).astype('uint8')).filter(ImageFilter.GaussianBlur(.9))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium');pg=b.new_page(viewport={'width':1000,'height':1380})
    for n,c in CASES.items():
        for i,h in enumerate(c['pages']):
            f=c['font'];open('t.html','w').write(f"<meta charset=utf-8><style>{css}{base}body{{font-family:{f},'Liberation Serif',serif}}</style><body class='{c.get('cls','')} {f if f=='hand' else ''}' dir={'ltr' if c.get('ltr') else 'rtl'}>{h}")
            open('t.html','a').close();s0=open('t.html').read();open('t.html','w').write(s0.replace('1½','<bdi dir=ltr>1½</bdi>'));pg.goto(f'file://{d}/t.html');pg.evaluate('document.fonts.ready');pg.wait_for_timeout(200);photo(Image.open(io.BytesIO(pg.screenshot(full_page=True))).convert('RGB')).save(f'img/{n}_{i}.jpg',quality=72)
    b.close()
fs=sorted(os.listdir('img'));t=[Image.open('img/'+f).resize((560,760)) for f in fs];s=Image.new('RGB',(560*4,1520))
[s.paste(x,(560*(i%4),760*(i//4))) for i,x in enumerate(t)];s.save('sheet.png');print(fs)

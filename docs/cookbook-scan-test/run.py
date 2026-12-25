import sys,json,base64,re,os,time,urllib.request,urllib.error
from pages import CASES
S=lambda **p:{'type':'object','properties':p,'required':list(p)}
st={'type':'string'};ns={'type':'string','nullable':True};nn={'type':'number','nullable':True};A=lambda x:{'type':'array','items':x}
SCHEMA=S(source_lines=A(st),title=st,servings=ns,ingredients=A(S(group=ns,name=st,amount=ns,original_amount=ns,uncertain={'type':'boolean'})),
 steps=A(S(method={'type':'string','enum':['sous_vide','smoke','grill','bake','cook','general']},text=st,temperature_c=nn,target_internal_c=nn,thickness_cm=nn,heat=ns,vessel=ns,timers=A(S(label=st,minutes_min={'type':'number'},minutes_max={'type':'number'})))),notes=A(st),uncertain=A(st))
PROMPT='''These photos show ONE recipe, in page order. Extract it completely, in Hebrew.
1. source_lines: first transcribe every line of the recipe verbatim in its original language, including headings, tips and notes. Ignore page numbers and teasers for other recipes.
2. ingredients: one entry per ingredient; split lines that hold several. group = sub-heading such as "לבצק". amount = in Hebrew, metric for lb/oz (keep cups and spoons). original_amount = as printed.
3. steps: in order. Keep EVERY detail in text: temperatures, times, sizes, repetitions, warnings. Convert Fahrenheit to Celsius, rounded. Fill the numeric fields only from the source. timers: one entry for EVERY duration printed in the step, with a short Hebrew label. A range such as 3-4 minutes is minutes_min 3, minutes_max 4; never average. Alternatives (boneless 15, bone-in 25) are separate timers. A fixed duration has min = max. Start a new step whenever the action, vessel or duration changes, and keep steps short. heat only if the source states a heat level. method: cook = stovetop cooking in a pot or pan (heat and vessel as printed), bake = oven, general = no heat (mixing, chilling, resting).
   Write ranges low to high (8-10, not 10-8). Keep references to other pages of the book, such as (ראו עמוד 68), in the ingredient, step or note where they appear. ingredients holds only the printed ingredient list; if a step uses something not listed, add it with original_amount null and name ending in (מתוך ההוראות).
4. notes: tips, storage, substitutions, equipment.
5. Never invent or guess. If something is missing, null. If it is covered, smudged or unreadable, null, uncertain=true, and describe it in uncertain, and in the step text write [לא קריא].
6. Finally compare your result with source_lines and make sure nothing was dropped.'''
def call(model,name):
    parts=[{'inline_data':{'mime_type':'image/jpeg','data':base64.b64encode(open(f'img/{name}_{i}.jpg','rb').read()).decode()}} for i in range(len(CASES[name]['pages']))]+[{'text':PROMPT}]
    body=json.dumps({'contents':[{'role':'user','parts':parts}],'generationConfig':{'responseMimeType':'application/json','responseSchema':SCHEMA}}).encode()
    for t in range(5):
        try:
            r=urllib.request.Request(f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',body,{'Content-Type':'application/json'})
            j=json.load(urllib.request.urlopen(r,timeout=240));c=j['candidates'][0];return json.loads(''.join(p.get('text','') for p in c['content']['parts'] if not p.get('thought'))),j.get('usageMetadata')
        except urllib.error.HTTPError as e:
            m=e.read().decode();print('  HTTP',e.code,m[:500].replace('\n',' '))
            if e.code not in(429,500,503) or t==4:raise SystemExit(1)
            time.sleep(30*(t+1))
def score(n,o):
    c=CASES[n];miss=[];tot=0
    for name,am in c['ing']:
        tot+=1
        if not any(re.search(name,i['name']) and any(re.search(a,f"{i['amount']} {i['original_amount']} {i['name']}") for a in am) for i in o['ingredients']):miss.append(f'ING {name} {am}')
    txt=json.dumps(o['ingredients'],ensure_ascii=False)+json.dumps(o['steps'],ensure_ascii=False)+json.dumps(o['notes'],ensure_ascii=False)
    for m in c['must']:
        tot+=1
        if not re.search(m,txt):miss.append('FACT '+m)
    if c.get('serv'):
        tot+=1
        if not re.search(c['serv'],str(o['servings'])):miss.append(f"SERV {o['servings']}")
    bad=[x for x in c.get('never',[]) if re.search(x,txt+o['title'])]
    if c.get('stained'):
        f=[i for i in o['ingredients'] if 'פטה' in i['name']]
        if any(i['amount'] and re.search(r'\d',i['amount']) for i in f) or not any(i['uncertain'] for i in f):bad.append(f'feta guessed/unflagged {f}')
        if any(s['temperature_c'] for s in o['steps']):bad.append('oven temp guessed')
    if c.get('cook') and not any(s['method']=='cook' for s in o['steps']):bad.append('no cook step')
    extra=len(o['ingredients'])-len(c['ing'])
    return tot,miss,bad,extra
if __name__=='__main__':
    model,runs=sys.argv[1],int(sys.argv[2]);T=M=0
    for n in (sys.argv[3].split(',') if len(sys.argv)>3 else CASES):
        for r in range(runs):
            t0=time.time();o,u=call(model,n);json.dump(o,open(f'out/{model}_{n}_{r}.json','w'),ensure_ascii=False,indent=1)
            t,m,b,x=score(n,o);T+=t;M+=len(m);print(f"{n} #{r}: {t-len(m)}/{t}  {time.time()-t0:.0f}s  extra_ing={x} tokens={u.get('totalTokenCount')}",'MISS',m,'BAD',b,flush=True)
    print(model,'TOTAL',T-M,'/',T)

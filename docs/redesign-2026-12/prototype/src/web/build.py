# python build.py : the phone app's data and logic (phone/, a copy of ../parts) + the web layout = ../project/Web.dc.html
import re,json,os,sys
os.chdir(os.path.dirname(os.path.abspath(__file__)))
R=lambda f:open(f,encoding='utf-8').read()
src=R('phone/build.py'); src=src[:src.index("R=lambda f")]
exec(src)  # icons, logo, av, pic, svg, sub
def eye(k,label,hint=''):
    return f'''<div class="col" style="gap: 6px"><label for="f-{k.replace('.','-')}"><b>{label}</b></label><div style="position: relative"><input id="f-{k.replace('.','-')}" class="inp" type="{{{{ {k}.type }}}}" autocomplete="off" value="{{{{ {k}.v }}}}" onChange="{{{{ {k}.on }}}}" style="padding-right: 54px"><button class="ib" aria-label="{{{{ {k}.l }}}}" onClick="{{{{ {k}.go }}}}" style="position: absolute; right: 4px; top: 3px"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="{{{{ {k}.d }}}}"></path></svg></button></div>{'<span class="sub">'+hint+'</span>' if hint else ''}</div>'''
def fld(k,label,hint='',x=''):
    i='f-'+k.replace('.','-')
    return f'<div class="col" style="gap: 6px"><label for="{i}"><b>{label}</b></label><input id="{i}" class="inp" autocomplete="off" value="{{{{ {k}.v }}}}" onChange="{{{{ {k}.on }}}}" {x}>'+(f'<span class="sub">{hint}</span>' if hint else '')+'</div>'
def jr(l):
    return f'''<sc-for list="{{{{ {l} }}}}" as="r"><div class="jr" style="aspect-ratio: {{{{ r.a }}}}; max-width: {{{{ r.m }}}}"><sc-for list="{{{{ r.t }}}}" as="k"><div class="jk" style="flex: {{{{ k.f }}}} 1 0"><sc-for list="{{{{ k.p }}}}" as="t"><div class="{{{{ t.cls }}}}" data-pid="{{{{ t.id }}}}" style="flex: {{{{ t.f }}}} 1 0"><button class="op" aria-label="{{{{ t.lab }}}}" onClick="{{{{ t.tap }}}}" onPointerDown="{{{{ t.down }}}}" onPointerUp="{{{{ t.up }}}}" onPointerLeave="{{{{ t.up }}}}" onPointerCancel="{{{{ t.up }}}}"><img class="{{{{ t.dev }}}}" src="{{{{ t.src }}}}" alt="{{{{ t.alt }}}}" draggable="false" style="object-position: {{{{ t.pos }}}}; transform: scale({{{{ t.z }}}}); transform-origin: {{{{ t.pos }}}}; animation-delay: {{{{ t.dl }}}}"></button><button class="tkb" aria-label="{{{{ t.tl }}}}" aria-pressed="{{{{ t.on }}}}" onClick="{{{{ t.tog }}}}"><span class="{{{{ t.tk }}}}">{svg('check',16,'stroke-width: 3.2')}</span></button><button class="{{{{ t.hc }}}}" aria-label="{{{{ t.hl }}}}" aria-pressed="{{{{ t.fav }}}}" onClick="{{{{ t.heart }}}}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="{IC['heart']}"></path></svg></button><sc-if value="{{{{ t.v }}}}"><span class="vt num"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" style="width: 13px; height: 13px; fill: currentColor"><path d="{IC['play']}"></path></svg>{{{{ t.v }}}}</span></sc-if></div></sc-for></div></sc-for></div></sc-for>'''
base=sub
def sub2(t):
    def m(x):
        a=x.group(1).split('|'); k=a[0]
        if k=='eye': return eye(*a[1:])
        if k=='fld': return fld(*a[1:])
        if k=='jr': return jr(a[1])
        if k=='pt':  # a print that carries its own place in percent
            v=a[1]; c=a[2] if len(a)>2 else ''
            return f'<span class="print drop" style="left: {{{{ {v}.x }}}}%; top: {{{{ {v}.y }}}}%; width: {{{{ {v}.w }}}}%; aspect-ratio: .84; transform: rotate({{{{ {v}.r }}}}deg); animation-delay: {{{{ {v}.dl }}}}"><span class="pic"><img class="dev" src="{{{{ {v}.src }}}}" alt="" style="object-position: {{{{ {v}.pos }}}}; animation-delay: {{{{ {v}.dl2 }}}}"></span></span>'
        return x.group(0)
    return base(re.sub(r'\[\[([^\]]+)\]\]',m,t))
css=R('phone/head.html'); css=css[css.index('<style>')+7:css.index('</style>')].strip('\n')
rm='@media (prefers-reduced-motion:reduce)'
head,tail=css[:css.index(rm)],css[css.index(rm):]
sh=R('phone/b5-sheets.html'); mk='<div class="scr" style="padding: 4px 18px 22px; gap: 14px; flex: 0 1 auto">'
inner=sh[sh.index(mk):sh.index('<sc-if value="{{ al.on }}"')]
inner=re.sub(r'<button class="btn grow" onClick="\{\{ iv.share \}\}">.*?</button>','<button class="btn grow" onClick="{{ w.copyCode }}">[[ic|qr|20]]{{ w.codeL }}</button>',inner)
inner=inner.replace('width: 122px; height: 122px','width: 150px; height: 150px')
html=R('web.html').replace('@@DRAWER@@',inner)
html=sub2(html)
html=re.sub(r'(<sc-for (?:(?!hint-)[^>])*)>',r'\1 hint-placeholder-count="3">',html)
html=re.sub(r'(<sc-if (?:(?!hint-)[^>])*)>',r'\1 hint-placeholder-val="{{ false }}">',html)
js=R('phone/s1.js')+R('phone/s2.js'); js=js.replace('/*ICONS*/',json.dumps(IC)).replace('class Component extends DCLogic','class Phone extends DCLogic')
for a,b in [
 ("Tap the heart on a photo","Click the heart on a photo"),("'Tap to try '","'Try '"),("on your phone'","on this computer'"),("on your phone.'","on this computer.'"),("Tap to see just those","See just those"),("Tap a photo to choose it first","Choose a photo first"),
 ("'Tap the first day. Leave it empty if you are not sure.'","'Pick the first day. Leave it empty if you are not sure.'"),("'Now tap the last day, or go on for a one-day event.'","'Now pick the last day, or stop here for a one-day event.'"),("'Tap any day to start over.'","'Pick any day to start over.'"),
 ("Opens your phone\\'s share menu","Link copied. Only people in this event can open it"),("Opens your phone's share menu","Link copied"),("This phone stops getting notifications.","This browser stops getting notifications."),
 ("Save to your phone","Download at full size"),("s: 'It goes for everyone in '","s: (n === 1 ? 'It goes' : 'They go') + ' for everyone in '"),(", and the full-size file moves to the bin in '",", and the full-size ' + (n === 1 ? 'file moves' : 'files move') + ' to the bin in '"),("Tap to see 212 photos","See 212 photos"),("Tap photos","Choose photos"),("Only when the app is closed","Only when InFrame is closed")]:
    if a not in js: print('NOT FOUND:',a)
    js=js.replace(a,b)
js+=R('web.js')
out='''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>InFrame web app</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Sora:wght@600;700;800&display=swap" rel="stylesheet">
<style>
'''+head+R('web.css')+tail+'''
</style>
</helmet>
'''+html+'''
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"scheme":{"editor":"enum","options":["pop","night","clean"],"default":"pop"},"$preview":{"width":1440,"height":1100}}'>
'''+js+'''
</script>
</body>
</html>
'''
open('../project/Web.dc.html','w',encoding='utf-8',newline='\n').write(out); print('Web',len(out))
bad=re.findall(r'\[\[[^\]]{1,40}\]\]',out.split('<script type="text/x-dc"')[0]); print('left over:',bad[:5]) if bad else None

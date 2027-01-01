import re,json,sys
IC=dict(
 back='M15 5l-7 7 7 7',next='M9 5l7 7-7 7',down='M5 9l7 7 7-7',x='M6 6l12 12M18 6L6 18',check='M5 12.5l4.5 4.5L19 7.5',plus='M12 5v14M5 12h14',
 heart='M12 20.5S3.5 15.6 3.5 9.4A4.7 4.7 0 0 1 12 6.8a4.7 4.7 0 0 1 8.500 2.600C20.500 15.600 12 20.500 12 20.500z',
 save='M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14',share='M12 15V4M8 7.500L12 3.500l4 4M6 12v7.500h12V12',trash='M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13M10.500 11v5.500M13.500 11v5.500',
 info='M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.500M12 7.700h.01',more='M5.500 12h.01M12 12h.01M18.500 12h.01',
 prints='M8 8h12v12H8zM4 16V4h12M8 16.500l3.500-3.500 3 3 2-2 3.500 3.500',me='M4 8.500V6a2 2 0 0 1 2-2h2.500M15.500 4H18a2 2 0 0 1 2 2v2.500M20 15.500V18a2 2 0 0 1-2 2h-2.500M8.500 20H6a2 2 0 0 1-2-2v-2.500M8.500 13.500q3.500 3.500 7 0M9.500 9.500h.01M14.500 9.500h.01',
 users='M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20a6.500 6.500 0 0 1 13 0M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500a6.500 6.500 0 0 1 3.500 5.500',
 user='M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500a7.500 7.500 0 0 1 15 0',invite='M10 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 20a7 7 0 0 1 12.500-4.300M18.500 13v7M15 16.500h7',
 gear='M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
 qr='M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.500v2.500M20 14v.01M20 20h-3M14 20v-.01',link='M10 14a4 4 0 0 0 6 .3l3-3a4 4 0 0 0-5.700-5.700L12 7M14 10a4 4 0 0 0-6-.3l-3 3a4 4 0 0 0 5.700 5.700L12 17',
 mail='M3.500 6h17v12.500h-17zM4 7l8 6 8-6',cal='M4 6h16v14H4zM4 10.500h16M8.500 3.500V7M15.500 3.500V7',trip='M8 7.500V5a1.500 1.500 0 0 1 1.500-1.500h5A1.500 1.500 0 0 1 16 5v2.500M4 7.500h16V20H4zM8.500 7.500V20M15.500 7.500V20',
 play='M7.500 5v14l11.500-7z',pause='M8.500 5.500v13M15.500 5.500v13',video='M3.500 6.500h11v11h-11zM14.500 10.500l6-3v9l-6-3',cam='M4 8h3.500L9 5.500h6L16.500 8H20v11.500H4zM12 16.500a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400z',
 pic='M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 17M15.500 9h.01',cloud='M7 18.500a4.300 4.300 0 0 1-.4-8.600 5.700 5.700 0 0 1 11-.4A4.500 4.500 0 0 1 17 18.500H7z',folder='M3.500 6h6l2 2.500h9V19h-17z',
 bell='M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 20.500a2 2 0 0 0 4 0',up='M12 19V5M6 11l6-6 6 6',out='M10 4H5v16h5M14.500 8l4 4-4 4M18 12H9.500',eye='M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
 eyeoff='M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.500 3.500l17 17',edit='M4 20l1-4.500L16.500 4 20 7.500 8.500 19 4 20zM14 6.500l3.500 3.500',sort='M7.500 5v14M4 15.500L7.500 19l3.500-3.500M16.500 19V5M13 8.500L16.500 5 20 8.500',
 wifi='M2.500 9.500a14 14 0 0 1 19 0M5.700 13a9.200 9.200 0 0 1 12.600 0M8.900 16.400a4.500 4.500 0 0 1 6.200 0M12 19.700h.01',alert='M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.500v5.500M12 16.300h.01',
 again='M4.500 12a7.500 7.500 0 1 0 2.400-5.500M4.500 4v4.500H9',lock='M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',clock='M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.500V12l3 2',
 trophy='M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6',phone='M7 3.500h10v17H7zM11 17.500h2',server='M4 5h16v5.500H4zM4 13.500h16V19H4zM7.500 7.700h.01M7.500 16.200h.01',
 ringic='M8.500 18a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM15.500 18a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM7 4.500h3',cake='M4 20h16M5.500 20v-8h13v8M5.500 15.500c2 1.500 4.300 1.500 6.500 0 2.200 1.500 4.500 1.500 6.500 0M12 12V8.500M12 5.500v.01',palm='M12 21c.5-5 .5-8-1-12M11 9c-3-3-6-2-7.500.5M11 9C9.500 5 6.500 4 4.500 5M11 9c1-4 4-5.500 7-4M11 9c3.500-1.500 7-.5 8 3',star='M12 4l2.400 5 5.600.7-4.100 3.800 1.100 5.500-5-2.800-5 2.800 1.100-5.500L4 9.700 9.600 9z',
 half='M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 3v18')
def svg(n,sz=None,extra=''):
    st=''
    if sz: st+=f'width: {sz}px; height: {sz}px;'
    st+=extra
    return f'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"'+(f' style="{st}"' if st else '')+f'><path d="{IC[n]}"></path></svg>'
LG={
'A':'<rect width="48" height="48" rx="14" fill="var(--p)"></rect><path d="M12 19.500v-3.500a4 4 0 0 1 4-4h3.500M28.500 12H32a4 4 0 0 1 4 4v3.500M36 28.500V32a4 4 0 0 1-4 4h-3.500M19.500 36H16a4 4 0 0 1-4-4v-3.500" fill="none" stroke="var(--pt)" stroke-width="3.600" stroke-linecap="round"></path><circle cx="20" cy="21.500" r="1.900" fill="var(--pt)"></circle><circle cx="28" cy="21.500" r="1.900" fill="var(--pt)"></circle><path d="M18.800 26.500q5.200 5 10.400 0" fill="none" stroke="var(--pt)" stroke-width="3" stroke-linecap="round"></path>',
'B':'<rect width="48" height="48" rx="14" fill="var(--p)"></rect><g transform="rotate(-8 24 24)"><rect x="12" y="9" width="24" height="30" rx="4" fill="#FFFFFF"></rect><rect x="15" y="12" width="18" height="18" rx="2.500" fill="var(--a)"></rect><circle cx="24" cy="21" r="6.600" fill="var(--at)"></circle><path d="M20.900 22.200q3.100 3.100 6.200 0" fill="none" stroke="var(--a)" stroke-width="1.900" stroke-linecap="round"></path><circle cx="21.900" cy="19.200" r="1.100" fill="var(--a)"></circle><circle cx="26.100" cy="19.200" r="1.100" fill="var(--a)"></circle></g>',
'C':'<rect width="48" height="48" rx="14" fill="var(--p)"></rect><circle cx="24" cy="24" r="14.500" fill="none" stroke="var(--pt)" stroke-width="3"></circle><circle cx="24" cy="24" r="10" fill="var(--pt)"></circle><circle cx="20.700" cy="20.800" r="1.300" fill="var(--p)"></circle><circle cx="27.300" cy="20.800" r="1.300" fill="var(--p)"></circle><path d="M19 25.200q2.200 3.600 4.200 3.300 2.600-.4 5.800-4.300" fill="none" stroke="var(--p)" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"></path>'}
def logo(sz,k):
    return f'<svg viewBox="0 0 48 48" role="img" aria-label="InFrame logo" style="width: {sz}px; height: {sz}px; flex: none; display: block">{LG[k]}</svg>'
def av(v,sz,x=''):
    fs=max(12,round(int(sz)*.4))
    return f'<span class="av" style="width: {sz}px; height: {sz}px; font-size: {fs}px;{x}"><sc-if value="{{{{ {v}.src }}}}"><img src="{{{{ {v}.src }}}}" alt=""></sc-if><sc-if value="{{{{ {v}.ini }}}}"><span>{{{{ {v}.ini }}}}</span></sc-if></span>'
def pic(v,st='',cls='pic',alt=True):
    a=f'{{{{ {v}.alt }}}}' if alt else ''
    return f'<span class="{cls}" style="{st}"><img src="{{{{ {v}.src }}}}" alt="{a}" style="object-position: {{{{ {v}.pos }}}}; transform: scale({{{{ {v}.z }}}}); transform-origin: {{{{ {v}.pos }}}}"></span>'
def rows(l):
    return f'''<sc-for list="{{{{ {l} }}}}" as="r" hint-placeholder-count="3"><div style="display: flex; gap: 3px; height: {{{{ r.h }}}}px; margin-bottom: 3px"><sc-for list="{{{{ r.t }}}}" as="t" hint-placeholder-count="2"><button class="tile" data-pid="{{{{ t.id }}}}" aria-label="{{{{ t.lab }}}}" style="width: {{{{ t.w }}}}px; height: {{{{ r.h }}}}px" onClick="{{{{ t.tap }}}}" onPointerDown="{{{{ t.down }}}}" onPointerUp="{{{{ t.up }}}}" onPointerLeave="{{{{ t.up }}}}" onPointerCancel="{{{{ t.up }}}}"><span class="{{{{ t.inC }}}}"><img class="{{{{ t.dev }}}}" src="{{{{ t.src }}}}" alt="{{{{ t.alt }}}}" style="object-position: {{{{ t.pos }}}}; transform: scale({{{{ t.z }}}}); transform-origin: {{{{ t.pos }}}}; animation-delay: {{{{ t.dl }}}}"></span><sc-if value="{{{{ t.v }}}}"><span style="position: absolute; right: 8px; bottom: 8px; display: flex; align-items: center; gap: 4px; padding: 4px 9px 4px 6px; border-radius: 99px; background: rgba(12,6,8,.62); color: #FFFFFF; font-size: 12px; font-weight: 700"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" style="width: 13px; height: 13px; fill: currentColor"><path d="{IC['play']}"></path></svg>{{{{ t.v }}}}</span></sc-if><sc-if value="{{{{ t.fav }}}}"><svg class="pop" viewBox="0 0 24 24" aria-hidden="true" style="position: absolute; left: 9px; bottom: 9px; width: 20px; height: 20px; fill: #FFFFFF; filter: drop-shadow(0 1px 3px rgba(0,0,0,.6))"><path d="{IC['heart']}"></path></svg></sc-if><sc-if value="{{{{ t.pick }}}}"><span class="{{{{ t.tk }}}}">{svg('check',15,'stroke-width:3.200')}</span></sc-if></button></sc-for></div></sc-for>'''
def sub(t):
    def m(x):
        a=x.group(1).split('|'); k=a[0]
        if k=='ic': return svg(a[1],a[2] if len(a)>2 and a[2] else None,a[3] if len(a)>3 else '')
        if k=='logo': return ''.join(f'<sc-if value="{{{{ lg{q} }}}}">{logo(a[1],q)}</sc-if>' for q in 'ABC')
        if k=='lg': return logo(a[2],a[1])
        if k=='av': return av(a[1],a[2],a[3] if len(a)>3 else '')
        if k=='pic': return pic(a[1],a[2] if len(a)>2 else '',a[3] if len(a)>3 else 'pic')
        if k=='rows': return rows(a[1])
        if k=='sw': return f'<span class="{{{{ {a[1]} }}}}"><i></i></span>'
        raise Exception(x.group(0))
    return re.sub(r'\[\[([^\]]+)\]\]',m,t)
import os,subprocess
R=lambda f:open(f,encoding='utf-8').read()
body=''.join(R(f) for f in sorted(os.listdir('.')) if f.startswith('b') and f.endswith('.html'))
js=''.join(R(f) for f in sorted(os.listdir('.')) if f.startswith('s') and f.endswith('.js'))
js=js.replace('/*ICONS*/',json.dumps(IC))
o=R('head.html')+sub(body)+'''</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"scheme":{"editor":"enum","options":["pop","night","clean"],"default":"pop"},"$preview":{"width":390,"height":844}}'>
'''+js+'''</script>
</body>
</html>
'''
with open('../chk.js','w',encoding='utf-8',newline='\n') as fh: fh.write('class DCLogic{}\n'+js)
if subprocess.run(['node','--check','../chk.js']).returncode: raise SystemExit('script has a syntax error, Main left as it was')
T='../Main.tmp.html'
with open(T,'w',encoding='utf-8',newline='\n') as fh: fh.write(o)
import time
for _ in range(20):
    try: os.replace(T,'../project/Main.dc.html'); break
    except PermissionError: time.sleep(.2)
else: raise SystemExit('could not move the build into place')
print(len(o))

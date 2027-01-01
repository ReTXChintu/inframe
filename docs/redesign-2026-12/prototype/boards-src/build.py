# builds Brand and Notifications from the .src files here: fills in @@TOKENS@@
import re,sys,os
H=os.path.dirname(os.path.abspath(__file__));P=os.path.join(H,'..','project')
main=open(os.path.join(P,'Main.dc.html'),encoding='utf-8').read()
looks='\n'.join(re.search(r'^\.t-%s\{--bg.*$'%k,main,re.M).group(0) for k in('pop','night','clean'))
print_g='<g transform="rotate(-8 24 24)"><rect x="12" y="9" width="24" height="30" rx="4" fill="#FFFFFF"></rect><rect x="15" y="12" width="18" height="18" rx="2.5" fill="var(--a)"></rect><circle cx="24" cy="21" r="6.6" fill="var(--at)"></circle><path d="M20.9 22.2q3.1 3.1 6.2 0" fill="none" stroke="var(--a)" stroke-width="1.9" stroke-linecap="round"></path><circle cx="21.9" cy="19.2" r="1.1" fill="var(--a)"></circle><circle cx="26.1" cy="19.2" r="1.1" fill="var(--a)"></circle></g>'
plate='<rect width="48" height="48" rx="14" fill="var(--p)"></rect>'
G={'A':'<path d="M12 19.5v-3.500a4 4 0 0 1 4-4h3.500M28.500 12H32a4 4 0 0 1 4 4v3.500M36 28.500V32a4 4 0 0 1-4 4h-3.500M19.500 36H16a4 4 0 0 1-4-4v-3.500" fill="none" stroke="var(--pt)" stroke-width="3.6" stroke-linecap="round"></path><circle cx="20" cy="21.5" r="1.9" fill="var(--pt)"></circle><circle cx="28" cy="21.5" r="1.9" fill="var(--pt)"></circle><path d="M18.800 26.500q5.200 5 10.400 0" fill="none" stroke="var(--pt)" stroke-width="3" stroke-linecap="round"></path>',
'B':print_g,
'C':'<circle cx="24" cy="24" r="14.5" fill="none" stroke="var(--pt)" stroke-width="3"></circle><circle cx="24" cy="24" r="10" fill="var(--pt)"></circle><circle cx="20.7" cy="20.8" r="1.3" fill="var(--p)"></circle><circle cx="27.3" cy="20.8" r="1.3" fill="var(--p)"></circle><path d="M19 25.200q2.200 3.600 4.200 3.300 2.600-.4 5.800-4.300" fill="none" stroke="var(--p)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"></path>'}
def logo(m):
    k,s=m.group(1),m.group(2)
    return f'<svg viewBox="0 0 48 48" aria-hidden="true" style="width: {s}px; height: {s}px; flex: none; display: block">{plate}{G[k]}</svg>'
for n in ('Brand','Notifications'):
    f=os.path.join(H,n+'.src.html')
    if not os.path.exists(f): continue
    t=open(f,encoding='utf-8').read().replace('@@LOOKS@@',looks).replace('@@PRINT@@',print_g)
    def head(m):
        k,x=m.group(2),m.group(1);w=x=='W'
        return f'<div class="row" style="gap: 8px">@@LOGOB22@@<span style="font-size: 12.5px; font-weight: 700; color: {"#FFFFFF" if w else "var(--sub)"}; white-space: nowrap">InFrame, {{{{ {k}.when }}}}</span><span class="grow"></span><span class="vt">{{{{ {k}.v }}}}</span></div>'
    t=re.sub(r'@@([HW])_(\w+?)@@',head,t)
    t=re.sub(r'@@A_(\w+?)@@',lambda m:f'<div class="row" style="gap: 8px"><sc-for list="{{{{ {m.group(1)}.acts }}}}" as="a" hint-placeholder-count="1"><button class="{{{{ a.cls }}}}" onClick="{{{{ a.tap }}}}"><sc-if value="{{{{ a.did }}}}" hint-placeholder-val="{{{{ false }}}}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" style="stroke-width: 3"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg></sc-if>{{{{ a.l }}}}</button></sc-for></div>',t)
    for i in range(4):
        for name,body in re.findall(r'^@def (\w+) (.*)$',t,re.M): t=t.replace('@@'+name+'@@',body)
    t=re.sub(r'^@def .*\n','',t,flags=re.M)
    t=re.sub(r'@@LOGO([ABC])(\d+)@@',logo,t)
    assert '@@' not in t,re.findall(r'@@\w+',t)[:5]
    assert '\u2014' not in t
    open(os.path.join(P,n+'.dc.html'),'w',encoding='utf-8',newline='\n').write(t)

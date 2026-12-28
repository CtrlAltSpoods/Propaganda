"""Builds the Propaganda logo and icon as SVG. Lettering is drawn here, so no font is needed."""
import math, sys, os
RED,DRED,MUS,CRM,CHA='#d6332a','#8f1f1d','#e9b23c','#f3e3c0','#2c2a2b'
OUT=sys.argv[1] if len(sys.argv)>1 else '.'
# --- lettering: glyphs on a 100-high grid (y down), heavy stems, slit counters
def rr(x0,y0,x1,y1,tl=0,tr=0,br=0,bl=0):
    p=[]
    for cx,cy,r,a in((x0+tl,y0+tl,tl,180),(x1-tr,y0+tr,tr,270),(x1-br,y1-br,br,0),(x0+bl,y1-bl,bl,90)):
        for i in range(13 if r else 1):
            t=math.radians(a+90*i/12); p.append((cx+r*math.cos(t),cy+r*math.sin(t)))
    return p
W=58;S=22;c0,c1=S,W-S
G={
'P':(W,[rr(0,0,W,63,0,20,20,0)[:-1]+[(S,63),(S,100),(0,100)],rr(c0,19,c1,44,0,5,5,0)]),
'R':(W+1,[rr(0,0,W,60,0,20,12,0)[:-1]+[(43,60),(W+2,100),(W-22,100),(26,63),(S,63),(S,100),(0,100)],rr(c0,19,c1,43,0,5,5,0)]),
'O':(W,[rr(0,0,W,100,20,20,20,20),rr(c0,19,c1,81,5,5,5,5)]),
'D':(W,[rr(0,0,W,100,0,20,20,0),rr(c0,19,c1,81,0,5,5,0)]),
'A':(66,[[(19,0),(47,0),(66,100),(43.5,100),(41,82),(25,82),(22.5,100),(0,100)],[(33,26),(38.6,65),(27.4,65)]]),
'N':(62,[[(0,0),(22,0),(41,50),(41,0),(62,0),(62,100),(40,100),(21,50),(21,100),(0,100)]]),
'G':(W,[rr(0,0,W,100,20,20,0,20)[:26]+[(W,36),(c1,36)]+rr(c0,19,c1,81,5,5,5,5)[13:26][::-1]+rr(c0,19,c1,81,5,5,5,5)[0:13][::-1]+rr(c0,19,c1,81,5,5,5,5)[39:52][::-1]+[(c1,81),(c1,64),(31,64),(31,47),(W,47),(W,100)]+rr(0,0,W,100,20,20,0,20)[27:]]),
}
# wedge: height grows linearly with x, letters grow with it
X0,X1,H0,H1=0,1660,280,790
SK=(H1-H0)/(X1-X0)
word='PROPAGANDA'; gap=7; pad=.13
adv=[]; u=0
for i,ch in enumerate(word):
    k=0
    if i:
        pr=word[i-1]+ch
        k={'PA':-11,'DA':-5,'AG':-4,'GA':-3,'AN':-1}.get(pr,0)
        u+=gap+k
    adv.append(u); u+=G[ch][0]
L=u
xs,xe=X0+62,X1-58
hs=lambda x:H0+SK*(x-X0)
def mp(u,v):
    x=(hs(xs)*(hs(xe)/hs(xs))**(u/L)-H0)/SK+X0
    h=hs(x); return x,(v/100-.5)*h*(1-2*pad)
def path(poly,off):
    q=[]
    for a,b in zip(poly,poly[1:]+poly[:1]):
        for i in range(6): q.append(mp(off+a[0]+(b[0]-a[0])*i/6,a[1]+(b[1]-a[1])*i/6))
    return 'M'+'L'.join('%.1f %.1f'%p for p in q)+'Z'
letters=' '.join(path(p,o) for ch,o in zip(word,adv) for p in G[ch][1])
wedge=f'M{X0} {-H0/2}L{X1} {-H1/2}L{X1} {H1/2}L{X0} {H0/2}Z'
def chair():
    """Kitchen chair, 400 x 860, someone peering through the back."""
    sil='''<path d="M28 60Q200 -18 372 60L366 450H34Z"/><path d="M10 442H390L424 548H-24Z"/>
    <path d="M-8 540H62L52 860H4ZM338 540H408L396 860H348Z"/><path d="M40 640H360V684H40Z"/>'''
    art=f'''<path fill="{CHA}" d="M60 100H340V330H60Z"/>
    <path fill="{RED}" d="M22 62Q200 -20 378 62L374 142Q200 78 26 142Z"/>
    <path fill="{RED}" d="M26 142V105H85L88 450H34ZM315 105H374V142L366 450H312Z"/>
    <path fill="{RED}" d="M60 292H340V372H60Z"/>
    <path fill="{DRED}" d="M316 141Q346 144 374 142L366 450H312Z"/>
    <path fill="{DRED}" d="M44 640H356V684H44Z"/>
    <path fill="{RED}" d="M-6 540H62L52 860H6Z"/><path fill="{DRED}" d="M338 540H406L394 860H348Z"/>
    <path fill="{RED}" d="M12 442H388L412 510H-12Z"/><path fill="{DRED}" d="M-12 510H412V552H-12Z"/>
    <g fill="{CRM}"><path d="M98 196L188 214Q186 268 144 268Q100 266 98 196Z"/><path d="M302 196L212 214Q214 268 256 268Q300 266 302 196Z"/></g>
    <g fill="{CHA}"><circle cx="160" cy="236" r="19"/><circle cx="274" cy="232" r="19"/></g>'''
    return sil,art
def svg(vb,body,w,h): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="{w}" height="{h}">{body}</svg>'
sil,art=chair()
# megaphone in wedge space: bell sits on the wedge's left end
mega_s='M-300 -46L-14 -180H34V180H-14L-300 46Z'
mega=f'''<path fill="{CHA}" d="M-300 -46L0 -160V160L-300 46Z"/><path fill="{CRM}" d="M-232 -72L-196 -86V86L-232 72Z"/>
<path fill="{CHA}" d="M-14 -180H34V180H-14Z"/>'''
T='translate(730 420) rotate(-3)'
C='translate(120 130)'
disc=(330,520,400)
KEY=f'fill="{CRM}" stroke="{CRM}" stroke-width="44" stroke-linejoin="round"'
arm=f'<path d="M462 588Q515 600 562 540" fill="none" stroke="{CHA}" stroke-width="62"/>'
# fist gripping the megaphone from below, in page space
fist=f'''<g transform="translate(572 474) rotate(-3)"><path fill="{CHA}" d="M-14 -10H14V60H-14Z"/>
<rect x="-52" y="-6" width="104" height="100" rx="26" fill="{CRM}" stroke="{CHA}" stroke-width="12"/>
<path d="M-50 27H18M-50 58H18" stroke="{CHA}" stroke-width="10" stroke-linecap="round"/></g>'''
body=f'''<g {KEY}><circle cx="{disc[0]}" cy="{disc[1]}" r="{disc[2]}"/><g transform="{T}"><path d="{wedge}"/><path d="{mega_s}"/></g><g transform="{C}">{sil}</g></g>
<circle cx="{disc[0]}" cy="{disc[1]}" r="{disc[2]}" fill="{MUS}"/>
<g transform="{T}"><path d="{wedge}" fill="{RED}"/><path fill="{CRM}" fill-rule="evenodd" d="{letters}"/></g>
{arm}<g transform="{C}">{art}</g>
<g transform="{T}">{mega}</g>{fist}'''
logo=svg('-120 -110 2580 1180',body,2580,1180)
open(f'{OUT}/propaganda-logo.svg','w').write(logo)
icon=svg('0 0 1024 1024',f'''<defs><clipPath id="c"><rect width="1024" height="1024" rx="180"/></clipPath></defs><g clip-path="url(#c)"><rect width="1024" height="1024" fill="{MUS}"/>
<g transform="translate(512 92) scale(2.3) translate(-200 0)">{art}</g></g>''',1024,1024)
open(f'{OUT}/propaganda-icon.svg','w').write(icon)

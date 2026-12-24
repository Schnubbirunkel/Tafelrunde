"""Draws the demo crypt and writes the matching walls (client/public/demo, server/demo-map.json)."""
import json, math, random
import cairocffi as cairo, numpy as np
from PIL import Image, ImageFilter
random.seed(7); np.random.seed(7)
G, W, H = 70, 30, 20
rooms = [(2,13,6,5),(8,15,5,1),(13,11,9,7),(17,8,1,3),(13,2,9,6),(3,3,7,6),(10,5,3,1),(22,14,2,1),(24,12,5,6),(22,5,2,1),(24,3,4,5)]
floor = {(x,y) for a,b,w,h in rooms for x in range(a,a+w) for y in range(b,b+h)}
doors = [((8,15),'v',''),((13,15),'v',''),((17,11),'h',''),((13,5),'v','lock'),((24,14),'v',''),((22,5),'v','secret')]
pillars = [(15,13),(19,13),(15,16),(19,16),(15,4),(19,4)]
# ---- walls: merge the edges between floor and rock
hs, vs = {}, {}
for x,y in floor:
    if (x,y-1) not in floor: hs.setdefault(y,set()).add(x)
    if (x,y+1) not in floor: hs.setdefault(y+1,set()).add(x)
    if (x-1,y) not in floor: vs.setdefault(x,set()).add(y)
    if (x+1,y) not in floor: vs.setdefault(x+1,set()).add(y)
walls=[]
def runs(s):
    s=sorted(s); a=p=s[0]
    for v in s[1:]:
        if v!=p+1: yield a,p+1; a=v
        p=v
    yield a,p+1
for y,s in hs.items(): walls += [{'pts':[[a*G,y*G],[b*G,y*G]]} for a,b in runs(s)]
for x,s in vs.items(): walls += [{'pts':[[x*G,a*G],[x*G,b*G]]} for a,b in runs(s)]
for (x,y),d,k in doors:
    walls.append({'pts':[[x*G,y*G],[x*G,(y+1)*G]] if d=='v' else [[x*G,y*G],[(x+1)*G,y*G]],'door':'secret' if k=='secret' else 'door',**({'lock':True} if k=='lock' else {})})
for x,y in pillars:
    a,b,c,e=(x+.28)*G,(y+.28)*G,(x+.72)*G,(y+.72)*G; walls.append({'pts':[[a,b],[c,b],[c,e],[a,e],[a,b]]})
json.dump({'w':W*G,'h':H*G,'size':G,'walls':walls},open('server/demo-map.json','w'),separators=(',',':'))
# ---- picture
S=cairo.ImageSurface(cairo.FORMAT_ARGB32,W*G,H*G); c=cairo.Context(S)
def rgb(h,a=1): c.set_source_rgba(int(h[1:3],16)/255,int(h[3:5],16)/255,int(h[5:7],16)/255,a)
rgb('#1b2224'); c.paint()
for _ in range(5200): # rock hatching
    x,y=random.uniform(0,W*G),random.uniform(0,H*G); a=random.choice([.7,.85,-.6])+random.uniform(-.2,.2); l=random.uniform(8,26); rgb('#3a4648' if random.random()<.4 else '#101617',.35); c.set_line_width(random.uniform(.8,2)); c.move_to(x,y); c.line_to(x+math.cos(a)*l,y+math.sin(a)*l); c.stroke()
tones=['#8d8776','#878170','#938c7a','#7f7a6b','#8a8578','#96907f']
for x,y in floor:
    X,Y=x*G,y*G; rgb('#4c4a42'); c.rectangle(X,Y,G,G); c.fill()
    k=random.random(); parts=[(0,0,1,1)] if k<.4 else [(0,0,.5,1),(.5,0,.5,1)] if k<.6 else [(0,0,1,.5),(0,.5,1,.5)] if k<.8 else [(0,0,.5,.5),(.5,0,.5,.5),(0,.5,1,.5)]
    for a,b,w,h in parts:
        x0,y0,x1,y1=X+a*G+2,Y+b*G+2,X+(a+w)*G-2,Y+(b+h)*G-2; r=5; rgb(random.choice(tones)); c.new_sub_path(); c.arc(x1-r,y0+r,r,-math.pi/2,0); c.arc(x1-r,y1-r,r,0,math.pi/2); c.arc(x0+r,y1-r,r,math.pi/2,math.pi); c.arc(x0+r,y0+r,r,math.pi,1.5*math.pi); c.close_path(); c.fill_preserve(); rgb('#ffffff',.09); c.set_line_width(1.2); c.stroke()
        if random.random()<.24:
            rgb('#3f3c35',.75); c.set_line_width(1.4); px,py=random.uniform(x0+4,x1-4),y0+2; c.move_to(px,py)
            for _ in range(5): px+=random.uniform(-9,9); py+=(y1-y0)/5.5; c.line_to(min(max(px,x0),x1),py)
            c.stroke()
def rr(x,y,w,h,r): c.new_sub_path(); c.arc(x+w-r,y+r,r,-math.pi/2,0); c.arc(x+w-r,y+h-r,r,0,math.pi/2); c.arc(x+r,y+h-r,r,math.pi/2,math.pi); c.arc(x+r,y+r,r,math.pi,1.5*math.pi); c.close_path()
# stairs up at the entrance
for i in range(5): v=['#a9a28e','#99927f','#878170','#736e60','#5d594e'][i]; rgb(v); c.rectangle((2+i*.36)*G,14*G,.36*G,3*G); c.fill(); rgb('#2b2a26',.6); c.rectangle((2+i*.36)*G,14*G,3,3*G); c.fill()
# runner in the hall and dais with altar in the chapel
rgb('#5e2a2c',.88); c.rectangle(17.08*G,11.1*G,.84*G,6.8*G); c.fill(); rgb('#b08a4a',.8); c.set_line_width(3); c.rectangle(17.14*G,11.16*G,.72*G,6.68*G); c.stroke()
rgb('#a39c88'); rr(15.6*G,2.15*G,3.8*G,2.1*G,10); c.fill_preserve(); rgb('#3a372f'); c.set_line_width(3); c.stroke()
rgb('#5a564b'); rr(16.4*G,2.45*G,2.2*G,.9*G,6); c.fill_preserve(); rgb('#26241f'); c.stroke(); rgb('#7b1f1f',.7); c.arc(17.3*G,2.9*G,15,0,7); c.fill(); c.arc(17.65*G,3.05*G,8,0,7); c.fill()
# ritual circle
cx,cy=17.5*G,5.9*G; rgb('#8e2321',.85); c.set_line_width(4)
for r in (1.45*G,1.22*G): c.new_sub_path(); c.arc(cx,cy,r,0,7); c.stroke()
pts=[(cx+1.22*G*math.cos(-math.pi/2+i*4*math.pi/7),cy+1.22*G*math.sin(-math.pi/2+i*4*math.pi/7)) for i in range(8)]; c.set_line_width(2.6); c.move_to(*pts[0]); [c.line_to(*p) for p in pts[1:]]; c.stroke()
for i in range(14): a=i*math.pi/7; x,y=cx+1.335*G*math.cos(a),cy+1.335*G*math.sin(a); c.move_to(x-4,y-5); c.line_to(x+4,y+random.choice([-3,5])); c.line_to(x-2,y+5); c.stroke()
def sarc(x,y,w,h,open_=False):
    rgb('#000000',.3); rr(x+5,y+6,w,h,8); c.fill(); rgb('#6f6a5d'); rr(x,y,w,h,8); c.fill_preserve(); rgb('#2c2a24'); c.set_line_width(3); c.stroke(); rgb('#1a1916' if open_ else '#8b8574'); rr(x+8,y+8,w-16,h-16,6); c.fill()
    if not open_: rgb('#4d493e'); c.set_line_width(3); mx,my=x+w/2,y+h/2; v=h>w; L=(h if v else w)*.3; (c.move_to(mx,my-L),c.line_to(mx,my+L),c.move_to(mx-12,my-L*.4),c.line_to(mx+12,my-L*.4)) if v else (c.move_to(mx-L,my),c.line_to(mx+L,my),c.move_to(mx-L*.4,my-12),c.line_to(mx-L*.4,my+12)); c.stroke()
for i,(x,y) in enumerate([(3.6,3.4),(5.9,3.4),(8.2,3.4),(3.6,6.6),(5.9,6.6),(8.2,6.6)]): sarc(x*G,y*G,.85*G,1.8*G,i==4)
c.save(); c.translate(7.1*G,7.9*G); c.rotate(.5); rgb('#8b8574'); rr(-20,-55,46,104,6); c.fill_preserve(); rgb('#2c2a24'); c.set_line_width(3); c.stroke(); c.restore()
# flooded corner of the ossuary
rgb('#24454a',.93); c.move_to(29*G,18*G); c.line_to(29*G,15*G); c.curve_to(27.6*G,14.9*G,27.9*G,16*G,27*G,16.2*G); c.curve_to(26*G,16.4*G,26.2*G,17.3*G,25.4*G,18*G); c.close_path(); c.fill_preserve(); rgb('#7fb0ae',.4); c.set_line_width(3); c.stroke()
for i in range(7): rgb('#a5cfca',.23); c.set_line_width(2); x,y=random.uniform(26.8,28.4)*G,random.uniform(16.6,17.7)*G; c.new_sub_path(); c.arc(x,y,random.uniform(8,20),.3,2.2); c.stroke()
def bone(x,y,a,l=20):
    c.save(); c.translate(x,y); c.rotate(a); rgb('#d9d0b4'); c.set_line_width(5); c.set_line_cap(1); c.move_to(-l/2,0); c.line_to(l/2,0); c.stroke()
    for s in (-1,1):
        for t in (-1,1): c.arc(s*l/2,t*3,3.6,0,7); c.fill()
    c.restore()
def skull(x,y,r=9): rgb('#e2d9bd'); c.arc(x,y,r,0,7); c.fill(); c.rectangle(x-r*.5,y+r*.6,r,r*.6); c.fill(); rgb('#26231c'); c.arc(x-r*.38,y+1,r*.26,0,7); c.fill(); c.arc(x+r*.38,y+1,r*.26,0,7); c.fill()
for _ in range(70):
    x,y=random.uniform(24.3,28.7)*G,random.uniform(12.2,13.5)*G; (skull if random.random()<.42 else lambda a,b: bone(a,b,random.uniform(0,3)))(x,y)
for x,y in [(14,17.4),(21.3,11.6),(6.6,16.9),(4.9,5.9),(20.6,7.3)]: bone(x*G,y*G,random.uniform(0,3))
# hidden library
for x in (24.15,25.45,26.75):
    rgb('#4a3323'); c.rectangle(x*G,3.06*G,1.15*G,.5*G); c.fill(); u=x*G+4
    while u<(x+1.1)*G-6: w=random.uniform(5,11); rgb(random.choice(['#7a2f2b','#33554f','#8a6a34','#3d4467','#6b5a48'])); c.rectangle(u,3.12*G,w,.38*G); c.fill(); u+=w+1
rgb('#5c4028'); rr(25.2*G,5.2*G,1.7*G,1.05*G,5); c.fill_preserve(); rgb('#2b1c11'); c.set_line_width(3); c.stroke(); rgb('#ddd2b0'); c.rectangle(25.5*G,5.4*G,34,44); c.fill(); c.rectangle(26.1*G,5.55*G,38,28); c.fill()
for _ in range(120): # rubble
    x,y=random.choice(list(floor)); rgb(random.choice(['#5b574b','#6f6a5c','#4a463c'])); c.arc((x+random.choice([.06,.94])+random.uniform(-.04,.08))*G,(y+random.random())*G,random.uniform(1.5,5),0,7); c.fill()
for x,y in pillars:
    rgb('#000000',.35); c.rectangle((x+.32)*G,(y+.34)*G,.5*G,.5*G); c.fill(); rgb('#5f5b50'); c.rectangle((x+.24)*G,(y+.24)*G,.52*G,.52*G); c.fill_preserve(); rgb('#25231e'); c.set_line_width(3); c.stroke(); rgb('#a29b88'); c.arc((x+.5)*G,(y+.5)*G,.19*G,0,7); c.fill()
# outline and contact shadow
im=Image.frombuffer('RGBA',(W*G,H*G),bytes(S.get_data()),'raw','BGRA',0,1).convert('RGB')
m=Image.new('L',im.size,0); px=np.zeros((H*G,W*G),np.uint8)
for x,y in floor: px[y*G:(y+1)*G,x*G:(x+1)*G]=255
m=Image.fromarray(px); sh=np.asarray(m.filter(ImageFilter.GaussianBlur(17)),np.float32)/255; a=np.asarray(im,np.float32)
k=np.where(px>0,np.clip((sh-.5)*2,0,1)*.62+.38,1)[...,None]; n=np.asarray(Image.fromarray((np.random.rand(H*G//6,W*G//6)*255).astype(np.uint8)).resize(im.size,3),np.float32)/255
n2=np.asarray(Image.fromarray((np.random.rand(H//2,W//2)*255).astype(np.uint8)).resize(im.size,3),np.float32)/255; a=a*k*(.88+.12*n+.0)[...,None]*(.84+.3*n2)[...,None]
im=Image.fromarray(np.clip(a,0,255).astype(np.uint8)); S2=cairo.ImageSurface(cairo.FORMAT_ARGB32,*im.size); c=cairo.Context(S2); c.set_line_cap(cairo.LINE_CAP_SQUARE)
for w,col in ((13,'#0e1213'),(5,'#59615c')):
    for q in walls:
        if len(q['pts'])==2 and not q.get('door') or q.get('door')=='secret': rgb(col); c.set_line_width(w); c.move_to(*q['pts'][0]); c.line_to(*q['pts'][1]); c.stroke()
for q in walls:
    if q.get('door')=='door': (x0,y0),(x1,y1)=q['pts']; rgb('#2a1a0e'); c.set_line_width(17); c.set_line_cap(cairo.LINE_CAP_BUTT); c.move_to(x0,y0); c.line_to(x1,y1); c.stroke(); rgb('#8a5c31'); c.set_line_width(10); c.move_to(x0,y0); c.line_to(x1,y1); c.stroke()
o=Image.frombuffer('RGBA',im.size,bytes(S2.get_data()),'raw','BGRa',0,1); im=im.convert('RGBA'); im.alpha_composite(o); im.convert('RGB').save('client/public/demo/gruft.webp',quality=86); print(len(walls))

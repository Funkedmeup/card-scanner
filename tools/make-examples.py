import random,json,sys,glob,os
import numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter
H,W=64,224
CH='0123456789/ABCDGHLMPRSTVWXY'
FACES=glob.glob('ttf/*.ttf');FAV=[f for f in FACES if any(k in f for k in('cabin','hammersmith','gudea','molengo','lato','carme','istok','rosario','mukta','hind'))]
BG=[Image.open(f).convert('RGB').copy() for f in glob.glob('bg/*.jpg')]
NUM=[]
for sid,_,t,y,code,l,_s in json.load(open('/home/claude/card-scanner/cards.json')):
    for n,_ in l:
        if n[0].isdigit():
            if not n.isdigit() or not t: continue
            NUM.append(f'{int(n):03d}/{t:03d}' if y>=2020 else f'{int(n)}/{t}')
        elif all(c in CH for c in n) and len(n)>=3: NUM.append(n+(f'/{n[:2]}{t}' if n[:2] in('TG','GG') else ''))
F={}
def font(f,s):
    k=(f,s)
    if k not in F: F[k]=ImageFont.truetype(f,s)
    return F[k]
NAMES='Makura Tami,PLANETA Igarashi,Mugi Hamada,kurumitsu,kawayoo,5ban Graphics,Hitoshi Ariga,Ken Sugimori,Mitsuhiro Arita,AKIRA EGAWA,sowsow,Naoki Saito,Teeziro,DOM,GOSSAN'.split(',')
def PEN(im):
    d=ImageDraw.Draw(im);o=d.rectangle
    def r(b,**k):
        if b[2]>b[0] and b[3]>b[1]: o(b,**k)
    d.rectangle=r;return d
def color(): return tuple(random.randint(0,255) for _ in range(3))
EVO=[]
for f in sorted(glob.glob('/home/claude/look/NolanAmblard_Pokemon-Card-Scanner/evolutionsCardsImages/*.png')):
    n=int(''.join(c for c in os.path.basename(f) if c.isdigit()))
    if n%4!=3: # every fourth is kept for the exam
        im=Image.open(f).convert('RGB').resize((1320,1840),Image.LANCZOS);EVO.append((n,im.crop((820,1640,1320,1840))))
def real(): # real print from clean scans; the number is centred near (.862,.9585) of the card
    S=2;w,h=W*S,H*S;n,im=random.choice(EVO);cap=random.uniform(11,26);z=cap*S/20.5;cw,ch=w/z,h/z
    cx,cy=1138-820,1763-1640;x0=cx-cw*random.uniform(.25,.75);y0=cy-ch*random.uniform(.25,.75);bg=Image.new('RGB',(500+800,200+400),color());bg.paste(im,(400,200));p=bg.crop((int(x0+400),int(y0+200),int(x0+400+cw),int(y0+200+ch))).resize((w,h),Image.BICUBIC)
    if random.random()<.5: p=Image.blend(p,Image.new('RGB',p.size,color()),random.uniform(0,.45))
    return p,f'{n}/108',(cx-x0)*z-40,(cy-y0)*z,80,cap
def sample():
    if random.random()<.16: im,txt,x,cy,tw,cap=real();return camera(im,txt,x,cy,tw,cap,False)
    S=2;w,h=W*S,H*S
    r=random.random()
    if r<.55:
        b=random.choice(BG);x,y=random.randint(0,320-W),random.randint(0,192-H);im=b.crop((x,y,x+W,y+H)).resize((w,h),Image.BICUBIC)
        if random.random()<.5: im=im.filter(ImageFilter.GaussianBlur(random.uniform(1,12)))
        if random.random()<.5: im=Image.blend(im,Image.new('RGB',im.size,color()),random.uniform(.2,.75))
    else:
        c1=color();c2=tuple(max(0,min(255,c+random.randint(-70,70))) for c in c1);n=Image.effect_noise((random.randint(2,14),random.randint(2,8)),120).resize((w,h),Image.BICUBIC);im=Image.composite(Image.new('RGB',(w,h),c1),Image.new('RGB',(w,h),c2),n)
    d=PEN(im);lum=np.asarray(im.convert('L')).mean()
    neg=random.random()<.12
    face=random.choice(FAV if random.random()<.6 else FACES);cap=random.uniform(11,29);size=int(cap*S*1.42)
    txt=random.choice(NUM)
    if random.random()<.35: a,b=random.randint(0,299),random.randint(10,299);txt=f'{a:03d}/{b:03d}' if random.random()<.6 else f'{a}/{b}'
    shear=random.uniform(.1,.28) if random.random()<.75 else 0
    style=random.random()
    if style<.45: ink,halo=(random.randint(0,45),)*3,(random.randint(200,255),)*3
    elif style<.72: ink,halo=(random.randint(0,60),)*3,None
    elif style<.92: ink,halo=(random.randint(200,255),)*3,None
    else: ink,halo=(random.randint(210,255),)*3,(random.randint(0,50),)*3
    old=random.random()<.5 # older cards: dark print on a flat mid-tone, a bar just above, a border just below
    if old:
        base=tuple(random.randint(60,235) for _ in range(3));base=base if max(base)>120 else (200,90,60);im=Image.blend(im,Image.new('RGB',im.size,base),random.uniform(.8,.97));d=PEN(im);k=random.uniform(.12,.5);ink,halo=tuple(int(c*k) for c in base),None;shear=0 if random.random()<.75 else shear;txt=random.choice(NUM) if random.random()<.5 else f'{random.randint(1,150)}/{random.randint(50,214)}'
        if random.random()<.15: ink=(245,)*3
    if halo is None and not old:
        il=ink[0]
        if abs(il-lum)<75: im=Image.blend(im,Image.new('RGB',im.size,(255-il,)*3),random.uniform(.45,.75));d=PEN(im)
    def put(t,x,cy,sz,sh,ink,halo,f=face,track=0):
        ft=font(f,max(6,int(sz)));L=Image.new('L',(w,h),0);D=ImageDraw.Draw(L)
        if track:
            X=x
            for c in t: D.text((X,cy),c,font=ft,fill=255,anchor='lm');X+=ft.getlength(c)+track
            tw=X-x
        else: D.text((x,cy),t,font=ft,fill=255,anchor='lm');tw=ft.getlength(t)
        if sh: L=L.transform((w,h),Image.AFFINE,(1,sh,-sh*cy,0,1,0),Image.BILINEAR)
        if halo:
            k=random.choice((3,5,5,7));G=L.filter(ImageFilter.MaxFilter(k)).filter(ImageFilter.GaussianBlur(random.uniform(.3,1.6)));G=G.point(lambda v:min(255,int(v*1.35)));im.paste(halo,(0,0),G)
        im.paste(ink,(0,0),L);return tw
    ft=font(face,size);track=random.uniform(-.04,.06)*size if random.random()<.4 else 0;tw=ft.getlength(txt)+track*len(txt)
    cy=random.randint(int(cap*S*.75),h-int(cap*S*.75));x=random.randint(6,max(7,int(w-tw-10)))
    it=ink,halo
    # neighbours, as printed around the number
    if random.random()<.6 or neg: put('Illus. '+random.choice(NAMES),random.randint(-30,60),cy-cap*S*random.uniform(1.6,2.3),size*random.uniform(.8,1.05),shear or .15,*it)
    if random.random()<.6 or neg: put(random.choice(('©2025 Pokémon / Nintendo / Creatures / GAME FREAK','©1995, 96, 98 Nintendo, Creatures, GAMEFREAK. ©1999 Wizards.','©2022 Pokémon / Nintendo','weakness ×2   resistance −30','retreat   ×2')),random.randint(-60,200),cy+cap*S*random.uniform(1.5,2.4),size*random.uniform(.55,.8),0,*it)
    d=PEN(im)
    if old:
        if random.random()<.75: y0=cy-cap*S*random.uniform(.95,1.5);d.rectangle((random.randint(-50,60),y0-random.randint(4,12),x+tw*random.uniform(.6,1.3),y0),fill=ink if random.random()<.7 else color())
        if random.random()<.75: d.rectangle((0,cy+cap*S*random.uniform(.8,1.5),w,h),fill=random.choice(((235,215,60),(240,200,90),(200,200,205),(60,60,60),color())))
        if random.random()<.5: X0=x+tw+cap*S*random.uniform(.6,2.2);d.rectangle((X0,0,w,h),fill=random.choice(((235,215,60),(240,200,90),(200,200,205),color())))
    if (random.random()<.6 or neg) and not old: # regulation mark and set code boxes
        bx=x-random.randint(6,16);bh=cap*S*random.uniform(1.2,1.6);bc,tc=((235,)*3,(25,)*3) if random.random()<.75 else ((25,)*3,(235,)*3)
        bw=cap*S*random.uniform(2.2,2.8);d.rounded_rectangle((bx-bw,cy-bh/2,bx,cy+bh/2),4,fill=bc,outline=tc);put(random.choice(('WHT','BLK','PRE','SSP','OBF','PAL','SVI','SCR'))+' EN',bx-bw+6,cy,cap*S*.8,0,tc,None);d=PEN(im)
        if random.random()<.8: q=bx-bw-8;d.rounded_rectangle((q-cap*S*.9,cy-bh/2,q,cy+bh/2),4,fill=bc,outline=tc);put(random.choice('DEFGHI'),q-cap*S*.7,cy,cap*S*1.2,0,tc,None);d=PEN(im)
    if not neg:
        if random.random()<.12: # code and number on one plain line
            pass
        put(txt,x,cy,size,shear,ink,halo,track=track);d=PEN(im)
        if random.random()<.7:
            sx,z=x+tw+cap*S*random.uniform(.5,.9),cap*S*random.uniform(.35,.5);k=random.randint(0,2);o=halo
            P=[(sx-z,cy),(sx,cy-z),(sx+z,cy),(sx,cy+z)] if k==0 else [(sx+z*(1 if i%2==0 else .45)*np.sin(i*np.pi/5),cy-z*(1 if i%2==0 else .45)*np.cos(i*np.pi/5)) for i in range(10)]
            if k==2: d.ellipse((sx-z,cy-z,sx+z,cy+z),fill=ink,outline=o)
            else: d.polygon(P,fill=ink,outline=o)
    if random.random()<.3: ly=random.randint(0,h);d.line((0,ly,w,ly+random.randint(-14,14)),fill=color(),width=random.randint(2,10))
    return camera(im,txt,x,cy,tw,cap,neg)
def camera(im,txt,x,cy,tw,cap,neg):
    # camera: tilt, blur, glare, light, noise
    S=2;w,h=W*S,H*S
    a=random.gauss(0,2.2);dy=random.uniform(-.03,.03);cx=x+tw/2
    sq=1/random.uniform(.74,1.08) if random.random()<.6 else 1;c,s=np.cos(np.radians(a)),np.sin(np.radians(a));im=im.transform((w,h),Image.AFFINE,(c*sq,s,cx-c*sq*cx-s*cy,-s+dy,c,cy+s*cx-c*cy-dy*cx),Image.BICUBIC,fillcolor=color())
    im=im.resize((W,H),Image.BOX if random.random()<.5 else Image.BICUBIC)
    b=random.choice((0,random.uniform(.2,.9),random.uniform(.4,1.5)))
    if b: im=im.filter(ImageFilter.GaussianBlur(b))
    if random.random()<.2:
        n=random.randint(3,6);K=np.zeros((5,5));
        if random.random()<.5: K[2,:]=1
        else: K[:,2]=1
        im=im.filter(ImageFilter.Kernel((5,5),(K/K.sum()).ravel().tolist()))
    if random.random()<.4: z=random.uniform(.42,.8);im=im.resize((int(W*z),int(H*z)),Image.BILINEAR).resize((W,H),Image.BICUBIC)
    A=np.asarray(im).astype(np.float32)
    if random.random()<.25: gx=np.linspace(0,1,W)[None,:,None];gy=np.linspace(0,1,H)[:,None,None];p=random.uniform(0,1.4);g=np.exp(-((gx+gy*random.uniform(-1,1)-p)/random.uniform(.05,.3))**2);A=A+(255-A)*g*random.uniform(.1,.6)
    A=(A*random.uniform(.45,1.1)+random.uniform(-10,25))+np.random.normal(0,random.uniform(0,9),A.shape)
    g=np.clip(A@np.array([.3,.59,.11],np.float32),0,255).astype(np.uint8);return g,('' if neg else txt),cy/S,cap
if __name__=='__main__':
    n,seed,out=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3];random.seed(seed);np.random.seed(seed);X=np.zeros((n,H,W),np.uint8);T=[];Y=np.zeros((n,2),np.float32)
    for i in range(n): X[i],t,Y[i,0],Y[i,1]=sample();T.append(t)
    np.savez(out,X=X,Y=Y,T=np.array(T))

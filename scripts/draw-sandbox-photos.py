# SB1: desenează imaginile anunțurilor de test (fără fotografii, persoane sau sigle). Rulează într-un folder temporar;
# octeții rezultați se pun, în base64, în src/lib/partner-api/sandbox-photos.server.ts.
from PIL import Image, ImageDraw, ImageFont
import random
W,H=1200,800
NAVY=(21,36,50); GOLD=(201,162,75); CREAM=(246,241,230); SKY1=(214,228,240); SKY2=(244,238,226)
F=lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',s)
def base():
    im=Image.new('RGB',(W,H)); d=ImageDraw.Draw(im)
    for y in range(H):
        t=y/H; d.line([(0,y),(W,y)],fill=tuple(int(SKY1[i]*(1-t)+SKY2[i]*t) for i in range(3)))
    d.ellipse((930,90,1050,210),fill=(236,205,130))
    return im,d
def tag(d):
    d.rounded_rectangle((40,40,196,96),14,fill=NAVY)
    d.text((118,68),'Test',font=F(30),fill=CREAM,anchor='mm')
    d.text((W-40,H-34),'Imagine fictivă · mediu de test Partner API',font=F(18),fill=(255,255,255),anchor='rm')
def ground(d,col,y=600):
    d.rectangle((0,y,W,H),fill=col)
def tree(d,x,y,s=1.0):
    d.rectangle((x-7*s,y-70*s,x+7*s,y),fill=(110,84,60))
    d.ellipse((x-55*s,y-190*s,x+55*s,y-55*s),fill=(92,140,110))
    d.ellipse((x-38*s,y-215*s,x+30*s,y-120*s),fill=(112,160,126))
# apartment
im,d=base(); ground(d,(88,112,104)); d.rectangle((0,640,W,H),fill=(70,84,96)); 
for bx,bw,bh,col in [(120,230,330,(196,205,214)),(820,250,390,(204,196,184))]:
    d.rectangle((bx,600-bh,bx+bw,600),fill=col)
    for r in range(bh//60-1):
        for c in range(bw//56):
            d.rectangle((bx+18+c*56,600-bh+24+r*60,bx+48+c*56,600-bh+60+r*60),fill=(150,170,190))
d.rectangle((400,150,780,600),fill=CREAM); d.rectangle((400,150,780,172),fill=NAVY)
for r in range(6):
    for c in range(4):
        x=428+c*88; y=200+r*62
        d.rectangle((x,y,x+60,y+42),fill=(118,150,180)); d.rectangle((x,y+42,x+60,y+48),fill=GOLD if (r+c)%3==0 else (200,192,176))
d.rectangle((556,530,624,600),fill=NAVY); d.rectangle((540,520,640,530),fill=GOLD)
tree(d,330,612,0.9); tree(d,860,625,0.8)
for x in range(60,W,160): d.rectangle((x,716,x+80,724),fill=(230,230,230))
tag(d); im.save('apartment.jpg',quality=80,optimize=True,progressive=False)
# house
im,d=base(); ground(d,(120,156,112),590); d.polygon([(0,590),(300,520),(700,560),(1200,500),(1200,590)],fill=(140,172,128))
d.rectangle((380,360,820,620),fill=CREAM); d.polygon([(340,370),(600,190),(860,370)],fill=(150,74,58)); d.rectangle((700,220,744,300),fill=(126,62,50))
d.rectangle((560,470,640,620),fill=NAVY); d.ellipse((622,540,634,552),fill=GOLD)
for x in (420,690):
    d.rectangle((x,420,x+100,510),fill=(118,150,180)); d.line((x+50,420,x+50,510),fill=CREAM,width=6); d.line((x,465,x+100,465),fill=CREAM,width=6)
d.ellipse((565,270,635,340),fill=(118,150,180))
d.polygon([(560,620),(640,620),(720,800),(480,800)],fill=(206,196,176))
tree(d,220,640,1.3); tree(d,980,650,1.5)
for x in range(0,W,60): d.rectangle((x+10,690,x+18,760),fill=(240,236,226)) if not 470<x<730 else None
d.rectangle((0,712,470,720),fill=(240,236,226)); d.rectangle((740,712,W,720),fill=(240,236,226))
tag(d); im.save('house.jpg',quality=80,optimize=True)
# land
im,d=base(); d.polygon([(0,430),(260,340),(520,410),(820,320),(1200,400),(1200,520),(0,520)],fill=(150,176,170))
d.rectangle((0,480,W,H),fill=(128,164,110))
d.polygon([(230,560),(880,520),(1080,700),(160,760)],fill=(168,196,128),outline=None)
pts=[(230,560),(880,520),(1080,700),(160,760)]
for i in range(4):
    a,b=pts[i],pts[(i+1)%4]
    n=14
    for k in range(n):
        if k%2==0:
            x1=a[0]+(b[0]-a[0])*k/n; y1=a[1]+(b[1]-a[1])*k/n; x2=a[0]+(b[0]-a[0])*(k+1)/n; y2=a[1]+(b[1]-a[1])*(k+1)/n
            d.line((x1,y1,x2,y2),fill=CREAM,width=6)
for (x,y) in pts:
    d.rectangle((x-5,y-60,x+5,y),fill=NAVY); d.polygon([(x+5,y-60),(x+52,y-46),(x+5,y-32)],fill=GOLD)
tree(d,90,560,1.0); tree(d,1120,540,1.1); tree(d,1010,500,0.7)
d.polygon([(560,800),(700,800),(650,705),(600,707)],fill=(206,196,176))
tag(d); im.save('land.jpg',quality=80,optimize=True)

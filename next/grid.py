# grid.py: enlarge a part of a design sheet and draw model units over it.  name img cx gy k flip x0 x1 y0 y1 zoom
from PIL import Image, ImageDraw, ImageFont
import sys
F=ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf',15)
def grid(name,img,cx,gy,k,flip,x0,x1,y0,y1,zoom,step=5):
    im=Image.open(img).convert('RGB'); X=lambda u:cx+(-u if flip else u)*k; Y=lambda v:gy-v*k
    l,r=sorted((X(x0),X(x1))); t,b=Y(y1),Y(y0)
    c=im.crop((int(l),int(t),int(r),int(b))).resize((int((r-l)*zoom),int((b-t)*zoom)),Image.LANCZOS); d=ImageDraw.Draw(c,'RGBA')
    import math
    for u in range(math.ceil(x0/step)*step,math.floor(x1/step)*step+1,step):
        x=(X(u)-int(l))*zoom; d.line((x,0,x,c.height),fill=(255,0,0,150 if u%10==0 else 60),width=1); d.text((x+2,1),str(u),fill=(200,0,0,255),font=F)
    for v in range(math.ceil(y0/step)*step,math.floor(y1/step)*step+1,step):
        y=(Y(v)-int(t))*zoom; d.line((0,y,c.width,y),fill=(0,0,255,150 if v%10==0 else 60),width=1); d.text((1,y+1),str(v),fill=(0,0,200,255),font=F)
    c.save('g/'+name+'.png'); print(name,c.size)
if __name__=='__main__':
    # front view: her right (+z) is on the left of the picture, so it is flipped
    grid('n_front_top','nm_a.png',298,1165,6.08,1,-22,22,84,146,4)
    grid('n_front_low','nm_a.png',298,1165,6.08,1,-26,26,-3,92,2.9)
    grid('n_front_head','nm_a.png',298,1165,6.08,1,-18,18,134,180,5)
    grid('n_side_head','nm_a.png',1249,1165,6.08,0,-32,22,116,180,4)
    grid('n_back_top','nm_b.png',264,1165,6.08,0,-24,24,84,146,3.8)
    grid('n_side','nm_a.png',1249,1165,6.08,0,-30,22,60,146,3)

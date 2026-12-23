# Sheet | render | both on top of each other. usage: cmp(out, view, (a0,a1), (y0,y1), zoom, shot)
from PIL import Image, ImageDraw
import os
NAGI={'front':('nm_a.png',298,1165,6.08,0),'q':('nm_a.png',808,1165,6.08,1),'side':('nm_a.png',1269,1165,6.08,2),'back':('nm_b.png',264,1165,6.08,3),'left':('nm_b.png',738,1165,6.08,4),'bq':('nm_b.png',1205,1165,6.08,5)}
SETS={'nagi':NAGI}
def cut(im,cx,gy,k,a0,a1,y0,y1,z):
    box=(cx+a0*k,gy-y1*k,cx+a1*k,gy-y0*k); W=int((a1-a0)*z);H=int((y1-y0)*z)
    return im.transform((W,H),Image.EXTENT,box,Image.BICUBIC)
def cmp(out,view,a,y,z=8,shot='nagi.png',sheet='nagi',w=300,h=620,tall=200,cy=88,sc=2.4,over=True,step=0,pic=None):
    f,cx,gy,k,i=SETS[sheet][view]; S=Image.open(f).convert('RGB'); R=Image.open('shots/'+shot).convert('RGB'); K=h/tall*sc
    A=cut(S,cx,gy,k,*a,*y,z); B=cut(R,(i+.5)*w*sc,h/2*sc+cy*K,K,*a,*y,z); L=[A,B]+([Image.blend(A,B,.5)] if over else [])
    g=Image.new('RGB',(sum(x.width for x in L)+8*(len(L)-1),A.height),'#d0f')
    x=0
    for q in L:
        if step:
            d=ImageDraw.Draw(q)
            t=-(-a[0]//step)*step
            while t<=a[1]: d.line([((t-a[0])*z,0),((t-a[0])*z,q.height)],fill=(255,0,0) if t==0 else (255,150,150)); d.text(((t-a[0])*z+1,0),str(int(t)),fill=(200,0,0)); t+=step
            t=-(-y[0]//step)*step
            while t<=y[1]: d.line([(0,(y[1]-t)*z),(q.width,(y[1]-t)*z)],fill=(150,150,255)); d.text((0,(y[1]-t)*z),str(int(t)),fill=(0,0,220)); t+=step
        g.paste(q,(x,0)); x+=q.width+8
    g.save('g/'+out+'.png'); return g.size

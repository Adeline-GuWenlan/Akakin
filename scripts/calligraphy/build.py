"""Places the glyphs in their squares and writes the SVG files. Needs numpy, scikit-image and opencv, and no scan: fits/ has the strokes.

    python3 scripts/calligraphy/build.py src/client/table/calligraphy
"""
import sys
from pathlib import Path
import numpy as np,cv2,draw,glyphs as G
# glyph: strokes, units per pixel of the scan, width of the strokes against the scan, shift of the middle
GLYPHS={
 'east':(G.dong,19.2,1.0,(0,0),'東'),
 'south':(G.nan,19.3,1.0,(0,0),'南'),
 'west':(G.xi,21.2,.97,(0,0),'西'),
 'north':(G.bei_b,14.6,1.0,(0,0),'北'),
 'furiten-shin':(G.zhen,18.0,1.06,(0,0),'振'),
 'furiten-cho':(G.cho_a,19.4,1.0,(0,0),'聴'),
}
FLOOR={'east':21,'south':20,'west':23,'north':24,'furiten-shin':19,'furiten-cho':17}   # least half pressure of a small glyph
# Strokes that stand close together get less.
CLOSE={'south':('dian1','dian2','h1','h2','top'),'furiten-shin':('h1','link','h2','heng2'),'furiten-cho':('wl','wt','wr','wi1','wi2','wb','e_s1','e_s2'),'east':('mid','low','top','left')}
def floor(name,key,q):
    f=np.full(len(q),FLOOR[name]*(.74 if key in CLOSE.get(name,()) else 1.));m=q[:,2].max()
    if len(q)>4:                              # thin ends stay thin
        for e,i in ((0,(0,1,2)),(-1,(-1,-2,-3))):
            if q[e,2]<.55*m: f[list(i)]*=(.45,.7,.88)
    return f
def strokes(name,small=False,source=None,k=None):
    f,k0,weight,shift,_=GLYPHS[name];k=k or k0;g=(source or f)()
    P=np.concatenate(list(g.values()))[:,:2];lo,hi=P.min(0),P.max(0)
    h=cv2.convexHull(P.astype(np.float32));m=cv2.moments(h);c=np.array([m['m10'],m['m01']])/m['m00'];mid=.6*(lo+hi)/2+.4*c
    out=[]
    for key,s in g.items():
        q=s.copy();q[:,:2]=(q[:,:2]-mid)*k+512+np.array(shift);q[:,2]*=k*weight
        if small: q[:,2]=(q[:,2]**3+floor(name,key,q)**3)**(1/3)
        out.append(q)
    return out
def picture(name,small=False,**kw): return draw.raster(strokes(name,small,**kw),draw.nib(aspect=.76) if small else None)
def svg(d,title,height=1024): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 {height}" fill="currentColor"><path d="{d}"/></svg>\n'
if __name__=='__main__':
    out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
    for small in (False,True):
        both=''
        for n,(*_,ch) in GLYPHS.items():
            im=picture(n,small);ys,xs=np.nonzero(im);p=draw.outline(im,err=1.2)
            tail='-small' if small else '';(out/f'{n}{tail}.svg').write_text(svg(draw.d(p),ch))
            print(n+tail,'contours',len(p),'curves',sum(map(len,p)),'ink x',xs.min()//4,xs.max()//4,'y',ys.min()//4,ys.max()//4,'black %.1f%%'%(100*(im>0).mean()))
            if n.startswith('furiten'):
                both+=draw.d([[c+np.array([0,(960 if n.endswith('cho') else 0)]) for c in s] for s in p])
        (out/f'furiten{"-small" if small else ""}.svg').write_text(svg(both,'振聴',1984))

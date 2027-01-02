"""From strokes (x, y, pressure) to outlines: a nib with two sharp ends is swept along each stroke; the edge of the union becomes Bezier curves."""
import numpy as np,cv2
from skimage.measure import find_contours
Z=4   # raster samples per unit of the 1024 square
def nib(theta=.55,aspect=.62,tip=1.08):
    x=np.linspace(-1,1,17);a,b=tip/np.sqrt(1),1
    k=np.sqrt(aspect);L,B=tip/k,k*1.04
    up=np.c_[x*L,-B*(1-np.abs(x)**2.3)];lo=np.c_[x[::-1]*L,B*(1-np.abs(x[::-1])**2.3)]
    p=np.r_[up,lo[1:-1]];c,s=np.cos(theta),np.sin(theta);return p@np.array([[c,s],[-s,c]])
def catmull(P,k=12):
    P=np.asarray(P,float);A=np.r_[2*P[:1]-P[1:2],P,2*P[-1:]-P[-2:-1]];t=(np.arange(k)/k)[None,:,None]
    a,b,c,d=A[:-3,None],A[1:-2,None],A[2:-1,None],A[3:,None]
    q=.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t**2+(3*b-a-3*c+d)*t**3);return np.r_[q.reshape(-1,P.shape[1]),P[-1:]]
def raster(strokes,N=None,size=1024):
    """strokes: lists of (x,y,r) in units of the square"""
    N=nib() if N is None else N
    im=np.zeros((size*Z,size*Z),np.uint8);sh=4;f=1<<sh
    for s in strokes:
        q=catmull(s);q[:,2]=np.maximum(q[:,2],.5)
        poly=[(q[i,:2]+q[i,2]*N)*Z-.5 for i in range(len(q))]
        for a,b in zip(poly[:-1],poly[1:]):
            h=cv2.convexHull(np.round(np.r_[a,b]*f).astype(np.int32));cv2.fillConvexPoly(im,h,255,cv2.LINE_8,sh)
    # ink runs into the narrowest notches, and single hairs do not stand out
    k=lambda r:cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*int(r*Z)+1,)*2)
    im=np.pad(im,80);im=cv2.morphologyEx(im,cv2.MORPH_CLOSE,k(1.2));return im[80:-80,80:-80]
# --- Bezier fitting (Schneider 1990)
def _bez(c,t): t=t[:,None];return (1-t)**3*c[0]+3*(1-t)**2*t*c[1]+3*(1-t)*t*t*c[2]+t**3*c[3]
def _gen(p,u,t1,t2):
    b0,b1,b2,b3=(1-u)**3,3*u*(1-u)**2,3*u*u*(1-u),u**3
    A1,A2=t1*b1[:,None],t2*b2[:,None];c11,c12,c22=(A1*A1).sum(),(A1*A2).sum(),(A2*A2).sum()
    d=p-(p[0]*(b0+b1)[:,None]+p[-1]*(b2+b3)[:,None]);x1,x2=(A1*d).sum(),(A2*d).sum();det=c11*c22-c12*c12
    L=np.hypot(*(p[-1]-p[0]))
    a1,a2=((x1*c22-x2*c12)/det,(c11*x2-c12*x1)/det) if abs(det)>1e-9 else (0,0)
    if a1<1e-3*L or a2<1e-3*L or a1>3*L or a2>3*L: a1=a2=L/3
    return np.array([p[0],p[0]+t1*a1,p[-1]+t2*a2,p[-1]])
def _unit(v): return v/max(np.hypot(*v),1e-9)
def _fit(p,t1,t2,err,out):
    if len(p)<=2: L=np.hypot(*(p[-1]-p[0]))/3;out.append(np.array([p[0],p[0]+t1*L,p[-1]+t2*L,p[-1]]));return
    s=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))];u=s/s[-1]
    for _ in range(6):
        c=_gen(p,u,t1,t2);q=_bez(c,u);e=((q-p)**2).sum(1);i=int(e.argmax())
        if e[i]<err**2: out.append(c);return
        d1=3*((1-u)**2)[:,None]*(c[1]-c[0])+6*((1-u)*u)[:,None]*(c[2]-c[1])+3*(u*u)[:,None]*(c[3]-c[2])
        d2=6*(1-u)[:,None]*(c[2]-2*c[1]+c[0])+6*u[:,None]*(c[3]-2*c[2]+c[1])
        den=(d1*d1).sum(1)+((q-p)*d2).sum(1);u=np.clip(np.where(np.abs(den)>1e-9,u-((q-p)*d1).sum(1)/np.where(den==0,1,den),u),0,1)
    i=min(max(i,1),len(p)-2);w=min(6,i,len(p)-1-i);w=max(w,1);tc=_unit(p[i-w]-p[i+w]);_fit(p[:i+1],t1,tc,err,out);_fit(p[i:],-tc,t2,err,out)
def outline(im,err=.9,corner=38):
    """contours of a raster as lists of cubic segments, in units of the square"""
    g=cv2.GaussianBlur(np.pad(im,4).astype(np.float32),(0,0),3.2);paths=[]
    for c in find_contours(g,127.5):
        p=(c[:,::-1]-4+.5)/Z
        if len(p)<30: continue
        area=.5*np.sum(p[:-1,0]*p[1:,1]-p[1:,0]*p[:-1,1])
        if abs(area)<14: continue
        p=p[:-1];n=len(p);d=10;
        a=p-np.roll(p,d,0);b=np.roll(p,-d,0)-p;ang=np.degrees(np.abs(np.arctan2(a[:,0]*b[:,1]-a[:,1]*b[:,0],(a*b).sum(1))))
        cs=[i for i in range(n) if ang[i]>corner and ang[i]==max(ang[(i+np.arange(-d,d+1))%n])]
        cs=[c for j,c in enumerate(cs) if j==0 or c-cs[j-1]>3] or [0]
        segs=[]
        for j,i in enumerate(cs):
            k=cs[(j+1)%len(cs)];k=k if k>i else k+n;q=p[np.arange(i,k+1)%n];w=min(5,len(q)-1)
            if len(cs)==1 and ang[i]<=corner: t=_unit(q[1+2]-q[-1-3]);_fit(q,t,-t,err,segs)
            else: _fit(q,_unit(q[w]-q[0]),_unit(q[-1-w]-q[-1]),err,segs)
        paths.append(segs)
    return paths
def d(paths):
    f=lambda v:('%.1f'%v).rstrip('0').rstrip('.').replace('-0','0') if abs(v)<.05 else ('%.1f'%v).rstrip('0').rstrip('.')
    return ''.join('M'+f(s[0][0][0])+' '+f(s[0][0][1])+''.join('C'+' '.join(f(x)+' '+f(y) for x,y in c[1:]) for c in s)+'Z' for s in paths)
def place(strokes,box=None,size=900,centre=(512,512)):
    """scale and move strokes of a crop into the square"""
    P=np.concatenate([np.array(s)[:,:2] for s in strokes]);lo,hi=P.min(0),P.max(0);k=size/max(hi-lo) if box is None else box;m=(lo+hi)/2
    return [[((x-m[0])*k+centre[0],(y-m[1])*k+centre[1],r*k) for x,y,r in s] for s in strokes],k

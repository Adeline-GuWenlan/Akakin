"""Finds the course and the pressure of every stroke: a brush whose picture, blurred like the scan, looks like the scan.
usage: fit.py FOLDER_OF_SCANS FOLDER_FOR_PICTURES GLYPH...   writes fits/GLYPH.json, and the ink beside what the brush explains as a picture.
Needs numpy, scipy, opencv and torch; about 15 seconds for a glyph on one processor."""
import sys,json
from pathlib import Path
import numpy as np,torch,cv2,ink
from strokes import S
torch.manual_seed(0);torch.set_num_threads(1)
Q=3                         # samples per pixel
def resample(p,step=2.0):
    p=np.array(p,float);t=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]
    from scipy.interpolate import PchipInterpolator
    n=max(3,int(round(t[-1]/step))+1);u=np.linspace(0,t[-1],n)
    return np.c_[PchipInterpolator(t,p[:,0])(u),PchipInterpolator(t,p[:,1])(u)]
def dense(P,k=3):
    """Catmull-Rom through the points (x,y,r)"""
    A=torch.cat([2*P[:1]-P[1:2],P,2*P[-1:]-P[-2:-1]]);t=torch.arange(k,dtype=P.dtype)/k
    a,b,c,d=A[:-3,None],A[1:-2,None],A[2:-1,None],A[3:,None];t=t[None,:,None]
    q=.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t**2+(3*b-a-3*c+d)*t**3)
    return torch.cat([q.reshape(-1,P.shape[1]),P[-1:]])
def nearest(X,seg,K=14):
    """The segments that can matter for each sample"""
    a,b=seg;m=(a[:,:2]+b[:,:2])/2
    return torch.cat([torch.cdist(x,m).topk(min(K,len(m)),largest=False).indices for x in X.split(20000)])
def sdf(X,seg,I):
    a,b=seg[0][I],seg[1][I];ab=b[...,:2]-a[...,:2];ap=X[:,None]-a[...,:2]
    t=((ap*ab).sum(-1)/(ab*ab).sum(-1).clamp_min(1e-6)).clamp(0,1)
    d=(ap-t[...,None]*ab).pow(2).sum(-1).add(1e-9).sqrt()-(a[...,2]+t*(b[...,2]-a[...,2]))
    return d.min(1).values
def warp(nib):
    th,a=nib[0],torch.sigmoid(nib[1]);c,s=torch.cos(th),torch.sin(th)
    k=a.sqrt();R=torch.stack([torch.stack([c,s]),torch.stack([-s,c])])
    return torch.stack([R[0]*k,R[1]/k])          # long axis shrinks, short axis grows
def fit(n,scans,out,steps=200):
    rgb=ink.crop(n,scans);al=ink.alpha(rgb);h,w=al.shape
    T=torch.tensor(al,dtype=torch.float32)
    P0={k:torch.tensor(resample(v),dtype=torch.float32) for k,v in S[n].items()}
    par={k:torch.cat([p,torch.full((len(p),1),-.3)],1).clone().requires_grad_() for k,p in P0.items()}
    ls=torch.tensor(-.9,requires_grad=True);nib=torch.tensor([.8,.4],requires_grad=True)
    yy,xx=np.mgrid[0:h*Q,0:w*Q];X=torch.tensor(np.c_[(xx.ravel()+.5)/Q,(yy.ravel()+.5)/Q],dtype=torch.float32)
    allp=torch.cat([dense(torch.cat([p,p[:,:1]*0],1))[:,:2] for p in P0.values()])
    near=torch.cat([torch.cdist(x,allp).min(1).values for x in X.split(8000)]);mask=(near<3.2).reshape(h*Q,w*Q)
    M=torch.nn.functional.avg_pool2d(mask[None,None].float(),Q)[0,0]
    act=torch.nonzero((near<4.0))[:,0];Xa=X[act]
    def act_r(q): return torch.cat([q[:,:2],torch.nn.functional.softplus(q[:,2:]*2)/2*1.0+.05],1)
    I=None
    def segs():
        d=[dense(act_r(q)) for q in par.values()];return torch.cat([a[:-1] for a in d]),torch.cat([a[1:] for a in d])
    def render():
        nonlocal I
        W=warp(nib);s=[torch.cat([v[:,:2]@W.T,v[:,2:]],1) for v in segs()];Xw=Xa@W.T
        if I is None or i%60==0: I=nearest(Xw.detach(),[v.detach() for v in s])
        d=sdf(Xw,s,I)
        im=torch.zeros(h*Q*w*Q).index_put((act,),torch.sigmoid(-d/.09)).reshape(1,1,h*Q,w*Q)
        s=ls.exp()*Q;g=torch.arange(-3*Q,3*Q+1).float();g=torch.exp(-g**2/2/s**2);g=g/g.sum()
        im=torch.nn.functional.conv2d(im,g.view(1,1,1,-1),padding=(0,3*Q));im=torch.nn.functional.conv2d(im,g.view(1,1,-1,1),padding=(3*Q,0))
        return torch.nn.functional.avg_pool2d(im,Q)[0,0]
    opt=torch.optim.Adam([{'params':list(par.values()),'lr':.05},{'params':[ls],'lr':.01},{'params':[nib],'lr':.01}])
    sch=torch.optim.lr_scheduler.CosineAnnealingLR(opt,steps,.005)
    i=0
    for i in range(steps):
        im=render();l=((im-T)**2*M).sum()
        reg=0
        for k,q in par.items():
            reg=reg+.006*((q[:,:2]-P0[k])**2).sum()
            d=q[1:]-q[:-1];
            if len(q)>2:
                dd=d[1:]-d[:-1];reg=reg+.05*(dd[:,:2]**2).sum()+.05*(dd[:,2]**2).sum()
            reg=reg+.02*((d[:,:2].norm(dim=1)-d[:,:2].norm(dim=1).mean().detach())**2).sum()
        opt.zero_grad();(l+reg).backward();opt.step();sch.step()
    im=render().detach().numpy();e=((im-al)**2*M.numpy()).sum()/((al**2)*M.numpy()).sum()
    strokes={k:act_r(q).detach().numpy().round(3).tolist() for k,q in par.items()}
    json.dump({'strokes':strokes,'nib':[float(nib[0]),float(torch.sigmoid(nib[1]))],'blur':float(ls.exp()),'unexplained':float(e)},open(Path(__file__).with_name('fits')/f'{n}.json','w'))
    z=8;f=lambda a:cv2.resize((255*(1-a)).clip(0,255).astype(np.uint8),None,fx=z,fy=z,interpolation=cv2.INTER_CUBIC)
    np.savez(f'{out}/ink_{n}.npz',ink=al*M.numpy())
    cv2.imwrite(f'{out}/fit_{n}.png',np.hstack([f(al*M.numpy()),f(im)]))
    print(n,'nib',[round(float(nib[0])*57.3),round(float(torch.sigmoid(nib[1])),2)],'blur',round(float(ls.exp()),2),'unexplained ink',round(100*float(e),2),'%',flush=True)
if __name__=='__main__':
    for n in sys.argv[3:]: fit(n,*sys.argv[1:3])

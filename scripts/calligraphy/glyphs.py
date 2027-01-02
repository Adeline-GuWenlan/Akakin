"""The six glyphs and their candidates as strokes in the units of their scans. Everything that is not in a scan is done here, and only here."""
import json
from pathlib import Path
import numpy as np
def load(n): return {k:np.array(v) for k,v in json.load(open(Path(__file__).with_name('fits')/f'{n}.json'))['strokes'].items() if k[0]!='_'}
def smooth(p,rounds=3):
    """takes the tremble out that the grain of the scan puts in; ends and corners stay"""
    p=p.copy()
    if len(p)<4: return p
    for n in range(rounds):
        d=np.diff(p[:,:2],axis=0);a=np.arctan2(d[:,1],d[:,0]);turn=np.degrees(np.abs((np.diff(a)+np.pi)%(2*np.pi)-np.pi))
        w=.35*np.exp(-(turn/34)**2)[:,None];m=(p[:-2]+p[2:])/2-p[1:-1];m[:,2]*=(n<3);p[1:-1]+=w*m
    return p
def finish(g,rounds=4): return {k:smooth(v,rounds=rounds) for k,v in g.items()}
def soft(g,*ends):
    """(stroke, end, factor): a stroke that runs into another one presses less there, so that the corner has one tip and not two"""
    for k,end,f in ends:
        v=g[k]=g[k].copy();i=[-1,-2,-3] if end else [0,1,2]
        for j,w in zip(i,(f,(1+f)/2,(3+f)/4)): v[j,2]*=w
    return g
def move(p,dx=0,dy=0,sx=1,sy=1,at=(0,0),r=1):
    q=np.array(p,float);q[:,0]=(q[:,0]-at[0])*sx+at[0]+dx;q[:,1]=(q[:,1]-at[1])*sy+at[1]+dy;q[:,2]*=r;return q
def level(p,ys,to,r=1):
    """moves heights: ys -> to, piecewise linear, so that single strokes get longer and their ends keep their form"""
    q=np.array(p,float);q[:,1]=np.interp(q[:,1],ys,to)+np.where(q[:,1]<ys[0],q[:,1]-ys[0],0)+np.where(q[:,1]>ys[-1],q[:,1]-ys[-1],0);q[:,2]*=r;return q
def ease(g,top,gamma=1.):
    """less pressure: the thickest place gets the half width `top`"""
    m=max(v[:,2].max() for v in g.values());o={}
    for k,v in g.items(): v=v.copy();v[:,2]=top*(v[:,2]/m)**gamma;o[k]=v
    return o
def join(g,*pairs):
    """(stroke, end, stroke, end): both strokes meet in one place of the brush, so the corner has one tip"""
    for a,ea,b,eb in pairs:
        ia,ib=-ea,-eb;m=(g[a][ia]+g[b][ib])/2;m[2]=max(g[a][ia,2],g[b][ib,2])*.78
        for k,i in ((a,ia),(b,ib)): g[k]=g[k].copy();g[k][i]=m
    return g
def dong(): return join(soft(finish(load('dong')),('spur',0,.6),('top',1,.7)),('left',1,'low',0))
def nan(): return join(soft(finish(load('nan')),('spur',0,.6),('spur',1,.75),('shu',1,.7)),('right',1,'hook',1))
def xi():
    g=join(soft(finish(load('xi')),('spur',0,.6),('spur',1,.8),('left',0,.5)),('right',1,'hook',1),('left',1,'low',0))
    k=g.pop('knob')[:,1].mean();v=g['left'];n=np.exp(-((v[:,1]-k)/1.6)**2)   # the lump at the lower left is a press of the brush
    v[:,2]+=.16*n;v[:,0]-=.2*n;return g
def zhen(): return join(soft(finish(load('zhen')),('pie',0,.5),('ti',1,.6)),('shu',1,'hook',1),('shu2',1,'up',0))
def bei_a(): return soft(finish(load('bei'),8),('heng',1,.45),('ti',1,.5))
def bei_b(): return ease(bei_a(),1.32,.9)
def bei_c():
    """from the upper half of 背: every stroke longer by its own measure, the hook lower and turned up, the left part lower than the right"""
    g=finish(load('bei_t'));o={}
    o['shu1']=level(g['shu1'],[6,13,20],[9,20,32]);o['heng']=move(g['heng'],0,9.3)
    o['ti']=level(g['ti'],[9.5,26.3],[17,40.5]);o['ti'][:,0]=(g['ti'][:,0]-26)*.98+25.6
    o['shu2']=level(g['shu2'],[2.5,9,13,18.4],[2.5,17,28,38.6]);o['pie']=move(g['pie'],0,7.2)
    o['hook']=move(g['hook'],0,20.2);return join(o,('shu2',1,'hook',1))
def er():
    g=finish(load('ling'));t=g['ti']   # its upper end ran into 令 and would run into 罒 here
    g['ti']=np.array([p for p in t if p[0]<19.5]+[[21.3,24.4,.28]])
    soft(g,('left',0,.6),('shu',1,.6));return {'e_'+k:v for k,v in g.items()}
def right(n,up):
    """十罒心 of 聽 or 德, without the level stroke between 罒 and 心, which closes up by `up`"""
    g=finish(load(n));g.pop('yi')
    for k in ('d1','wo','hook','d2','d3'): g[k]=move(g[k],0,-up)
    return join(soft(g,('wr',1,.6),('wspur',0,.6)),('wl',1,'wb',0))
def box(g): P=np.concatenate(list(g.values()));return P[:,0].min(),P[:,1].min(),P[:,0].max(),P[:,1].max()
def fitbox(g,x0,y0,x1,y1):
    a,b,c,d=box(g);sx,sy=(x1-x0)/(c-a),(y1-y0)/(d-b);return {k:move(v,x0-a,y0-b,sx,sy,(a,b)) for k,v in g.items()}
def cho_a(): return {**er(),**fitbox(right('ting',3.2),23.6,5,50.5,44.5)}
def cho_b(): return {**er(),**fitbox(right('de',3.0),24.0,4.5,51.5,45)}
def cho_c():
    """十 and 罒 of 聽, 心 of 德, which has the wider bow"""
    a=right('ting',0);b=right('de',0);w={k:a[k] for k in ('shu','heng','wl','wt','wr','wspur','wi1','wi2','wb')}
    w=fitbox(w,23.8,5,47.5,28.6);h=fitbox({k:b[k] for k in ('d1','wo','hook','d2','d3')},23.4,29.6,51.5,45)
    return {**er(),**w,**h}

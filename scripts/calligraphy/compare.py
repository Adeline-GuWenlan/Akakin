"""How much of the ink of the scan the finished outlines explain: outline -> scan scale -> blur of the scan -> compare.
usage: compare.py FOLDER_FOR_PICTURES, the one that fit.py has filled"""
import sys,json
from pathlib import Path
import numpy as np,cv2,draw,glyphs as G
Z=draw.Z
for n,f in (('dong',G.dong),('nan',G.nan),('xi',G.xi),('zhen',G.zhen),('bei',G.bei_a)):
    ink=np.load(f'{sys.argv[1]}/ink_{n}.npz')['ink'];b=json.load(open(Path(__file__).with_name('fits')/f'{n}.json'))['blur'];h,w=ink.shape;k=1024/max(h,w)
    im=draw.raster([v*k for v in f().values()]).astype(np.float32)/255
    s=int(round(k*Z*100))/100;im=cv2.GaussianBlur(im,(0,0),b*s);m=cv2.resize(im,(max(h,w),)*2,interpolation=cv2.INTER_AREA)[:h,:w]
    print(n,'unexplained ink %.1f%%'%(100*((m-ink)**2).sum()/(ink**2).sum()),'correlation %.3f'%np.corrcoef(m.ravel(),ink.ravel())[0,1])

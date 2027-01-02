"""How much ink is in each pixel of a scan. The paper is estimated around each place, in the red channel, where seals and ruling lines nearly vanish."""
from pathlib import Path
import numpy as np, cv2
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
FILES={'thousand':'qianziwen.jpg','cranes':'ruihe.jpg'}   # names in the folder of the scans; SOURCES.md says where they are from
# name: scan, box in the scan (pixels), how many pixels become one
W=5554; X2=W-1860*2; X1=W-1860; Y=538
def b(i,x0,y0,x1,y1): o=W-1860*(i+1); return (o+x0,y0-i*Y,o+x1,y1-i*Y)
CROPS={
 'dong':('thousand',b(1,1488,640,1548,700)),
 'xi':('thousand',b(1,1492,692,1552,752)),
 'nan':('thousand',b(1,256,956,314,1014)),
 'bei_t':('thousand',b(1,1490,850,1550,915)),
 'zhen':('thousand',b(1,978,544,1034,604)),
 'ling':('thousand',b(1,104,960,160,1016)),
 'de':('thousand',b(0,700,414,760,474)),
 'bei':('cranes',(4984,1328,5110,1428),2),   # 瑞鶴圖; scaled down by 2, to the scale of the other scan
 'ting':('thousand',b(0,594,158,650,214)),
}
def crop(n,scans):
    f,box,*k=CROPS[n]; im=Image.open(Path(scans)/FILES[f]).convert('RGB').crop(box)
    return np.asarray(im.reduce(k[0]) if k else im).astype(np.float32)
def alpha(rgb):
    r=rgb[...,0]; k=15
    paper=cv2.GaussianBlur(cv2.morphologyEx(cv2.medianBlur(r.astype(np.uint8),3),cv2.MORPH_CLOSE,np.ones((k,k),np.uint8)).astype(np.float32),(0,0),6)
    paper=paper-np.median((paper-r)[(paper-r)<25])
    a=np.clip(1-r/paper,0,1); 
    full=np.percentile(a,99.3); return np.clip((a-0.04)/(full-0.04),0,1)

# folds the normalisation into the weights and writes them in the order the phone reads them
import torch,numpy as np,sys
from net import *
m=Net();m.load_state_dict(torch.load(sys.argv[1] if len(sys.argv)>1 else 'net.pt'));m.eval();out=[]
def fold(c,b):
    s=b.weight/(b.running_var+b.eps).sqrt();return c.weight*s[:,None,None,None],b.bias-b.running_mean*s
with torch.no_grad():
    w,b=fold(m.c,m.b);out+=[w[:,0].permute(1,2,0).reshape(-1),b]
    for s in m.l:
        w,b=fold(s.d,s.bd);out+=[w[:,0].permute(1,2,0).reshape(-1),b];w,b=fold(s.p,s.bp);out+=[w[:,:,0,0].t().reshape(-1),b]
    out+=[m.o.weight[:,:,0,0].t().reshape(-1),m.o.bias]
a=torch.cat([x.reshape(-1) for x in out]).detach().numpy().astype(np.float32);a.tofile('/home/claude/card-scanner/number.bin');print(len(a),'numbers',a.nbytes//1024,'KB')

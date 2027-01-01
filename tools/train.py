import torch,numpy as np,glob,time,sys,json,random
from net import *
torch.set_num_threads(2);torch.manual_seed(0);random.seed(0)
m=Net();E0=0
if len(sys.argv)>3: m.load_state_dict(torch.load(sys.argv[3]))
print(sum(p.numel() for p in m.parameters()),'weights')
EP,LR=int(sys.argv[1]),float(sys.argv[2]);fs=sorted(glob.glob('d*.npz'));X=[];Y=[];T=[]
for f in fs:
    try: z=np.load(f)
    except Exception: continue
    X.append(z['X']);Y.append(z['Y']);T+=list(z['T'])
X=torch.from_numpy(np.concatenate(X));Y=torch.from_numpy(np.concatenate(Y));N=len(X)-600;B=32;steps=EP*(N//B);print(len(X),'samples',steps,'steps',flush=True)
op=torch.optim.AdamW(m.parameters(),lr=LR,weight_decay=1e-3);sch=torch.optim.lr_scheduler.OneCycleLR(op,LR,total_steps=steps,pct_start=.15);C={c:i+1 for i,c in enumerate(CH)}
enc=[[C[c] for c in t] for t in T]
def greedy(l): # T C
    p=l.argmax(-1).tolist();o='';q=0
    for i in p:
        if i and i!=q: o+=CH[i-1]
        q=i
    return o
def rows(y): return (y/8-.5).round().long().clamp(0,7)
def test():
    m.eval();ok=n=fp=nn_=0
    with torch.no_grad():
        for i in range(N,N+600,100):
            o=m(norm(X[i:i+100,None].float())).permute(0,2,3,1);r=rows(Y[i:i+100,0])
            for k in range(100):
                t=T[i+k]
                if t: n+=1;ok+=greedy(o[k,r[k]])==t
                else: nn_+=1;fp+=max(len(greedy(o[k,j])) for j in range(8))>=4
    m.train();return f'read {ok}/{n}, false reads {fp}/{nn_}'
t0=time.time();st=0
for e in range(EP):
    P=torch.randperm(N)
    for b in range(0,N-B+1,B):
        I=P[b:b+B];x=X[I,None].float()
        if random.random()<.5: x=x*random.uniform(.7,1.2)
        o=m(norm(x)).log_softmax(1).permute(0,2,3,1) # N 8 T C
        y=Y[I,0];cap=Y[I,1];r=rows(y);has=torch.tensor([bool(T[i]) for i in I])
        s=o[torch.arange(len(I)),r];L=[enc[i] for i in I.tolist()];ln=torch.tensor([len(a) for a in L]);tg=torch.tensor([c for a in L for c in a])
        ctc=F.ctc_loss(s.permute(1,0,2),tg,torch.full((len(I),),s.shape[1]),ln,reduction='none',zero_infinity=True);loss=(ctc/ln.clamp(min=1)).clamp(max=20).mean()
        c=(torch.arange(8)*8+4)[None].float();far=((c-y[:,None]).abs()>cap[:,None]*.95)|~has[:,None];bl=-o[...,0];loss=loss+.5*(bl*far[...,None]).sum()/(far.sum()*o.shape[2]+1)*4
        op.zero_grad();loss.backward();nn.utils.clip_grad_norm_(m.parameters(),2);op.step();sch.step();st+=1
        if st%100==0: print(st,f'{loss.item():.3f}',f'{time.time()-t0:.0f}s',flush=True)
        if st%250==0: print('   ',test(),flush=True);torch.save(m.state_dict(),'net.pt')
print('final',test());torch.save(m.state_dict(),'net.pt')

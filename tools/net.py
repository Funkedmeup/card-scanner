import torch,torch.nn as nn,torch.nn.functional as F
CH='0123456789/ABCDGHLMPRSTVWXY'
class Sep(nn.Module):
    def __init__(s,a,b,k=(3,3),st=(1,1)):
        super().__init__();p=(k[0]//2,k[1]//2);s.d=nn.Conv2d(a,a,k,st,p,groups=a,bias=False);s.bd=nn.BatchNorm2d(a);s.p=nn.Conv2d(a,b,1,bias=False);s.bp=nn.BatchNorm2d(b);s.r=a==b and st==(1,1)
    def forward(s,x): y=F.relu(s.bp(s.p(F.relu(s.bd(s.d(x))))));return x+y if s.r else y
class Net(nn.Module): # vertical step 8, horizontal step 2
    def __init__(s):
        super().__init__();s.c=nn.Conv2d(1,16,5,2,2,bias=False);s.b=nn.BatchNorm2d(16)
        s.l=nn.Sequential(Sep(16,32),Sep(32,48,(3,3),(2,1)),Sep(48,64),Sep(64,96,(3,3),(2,1)),Sep(96,96,(3,7)),Sep(96,96,(3,7)));s.o=nn.Conv2d(96,len(CH)+1,1)
    def forward(s,x): return s.o(s.l(F.relu(s.b(s.c(x)))))
def norm(x): # x: N 1 H W, 0-255; each pixel against its surroundings
    f=lambda t:F.avg_pool2d(t,25,1,12,count_include_pad=False);m=f(x);v=f(x*x)-m*m;return (x-m)/(v.clamp(min=0).sqrt()+8)

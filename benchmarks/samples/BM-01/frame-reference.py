"""Independent BM-01 planar reference; NumPy and Gauss-integrated Hermite beam curvature.
Run: python benchmarks/samples/BM-01/frame-reference.py
Does not import the production code or overwrite expected answers.
"""
import json
import numpy as np
from numpy.polynomial.legendre import leggauss
xy=np.array([(0,0),(2500,0),(4000,0),(4100,0),(4500,0),(4600,0),(6100,0),(6400,0),(9000,0),(12000,0),(12000,3000),(15000,3000),(18000,3000),(9000,-1800),(9000,-1900),(9000,-2200),(9000,-2300),(9000,-3300),(9000,-4500),(12000,-4500)],float)
E=28.3e6*0.006894757293168; eps=1.59/1200
K=np.zeros((60,60)); F=np.zeros(60); elems=[]
def section(d,t): return np.pi/4*(d*d-(d-2*t)**2),np.pi/64*(d**4-(d-2*t)**4)
s8=section(219.075,8.1788);s6=section(168.275,7.112);s4=section(114.3,6.0198)
for i,(a,b) in enumerate([(j,j+1) for j in range(12)]+[(8,13)]+[(j,j+1) for j in range(13,19)]):
 d=xy[b]-xy[a]; L=np.linalg.norm(d); c,s=d/L
 R=np.array([[c,s,0],[-s,c,0],[0,0,1]])
 T=np.zeros((6,6)); T[:3,:3]=T[3:,3:]=R
 A,I=s8 if i<7 else s6 if i<12 else s4
 if i==6: A,I=2/(1/s8[0]+1/s6[0]),2/(1/s8[1]+1/s6[1])
 f=10 if i in (3,14) else 5 if i in (2,4,13,15) else 1
 ba=np.array([-1/L,0,0,1/L,0,0]); k=E*A*f*L*np.outer(ba,ba); p=E*A*f*eps*L*ba
 for g,w in zip(*leggauss(4)):
  t=(g+1)/2
  bcurv=np.array([0,(-6+12*t)/L**2,(-4+6*t)/L,0,(6-12*t)/L**2,(-2+6*t)/L])
  k+=E*I*f*np.outer(bcurv,bcurv)*w*L/2
 ix=np.r_[np.arange(a*3,a*3+3),np.arange(b*3,b*3+3)]
 K[np.ix_(ix,ix)]+=T.T@k@T; F[ix]+=T.T@p; elems.append((ix,T,k,p))
fixed=[0,1,2,36,37,38,57,58,59,4,34,39]
free=np.setdiff1d(np.arange(60),fixed)
u=np.zeros(60);u[free]=np.linalg.solve(K[np.ix_(free,free)],F[free]);r=K@u-F
ids=['100','110','120','130','140','150','160','170','180','190','200','210','220','310','320','330','340','345','350','360']
out={}
for i,id in enumerate(ids):
 for j,key in enumerate(('uxMm','uyMm','rzRad')): out[f'node.{id}.{key}']=float(u[3*i+j])
 for j,key in enumerate(('fxN','fyN','mzNmm')):
  if 3*i+j in fixed: out[f'reaction.{id}.{key}']=float(r[3*i+j])
for i,(ix,T,k,p) in enumerate(elems):
 q=k@T@u[ix]-p
 for j,key in enumerate(('n1','v1','m1','n2','v2','m2')): out[f'element.BM01-S{i+1:02}.{key}']=float(q[j])
print(json.dumps(out,indent=2))

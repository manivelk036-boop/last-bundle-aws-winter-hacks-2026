#!/usr/bin/env python3
"""Run against the local demo ONLY. Resets the synthetic bundle."""
import argparse, concurrent.futures, http.client, json, sys, threading, time
from urllib.parse import urlsplit
p=argparse.ArgumentParser()
p.add_argument('--base',default='http://127.0.0.1:3000')
p.add_argument('--second-base',help='Optional second process connected to the same local table')
p.add_argument('--runs',type=int,default=3)
args=p.parse_args()
def conn(base):
 u=urlsplit(base)
 if u.scheme!='http' or u.hostname not in ('127.0.0.1','localhost') or u.path not in ('','/'):
  raise ValueError('Loopback demo URLs only.')
 return http.client.HTTPConnection(u.hostname,u.port,timeout=35)
def exchange(c, action, data):
 method='GET' if data is None else 'POST'
 body=None if data is None else json.dumps(data)
 c.request(method,'/api/'+action,body,{'Content-Type':'application/json','Connection':'close'})
 r=c.getresponse()
 return r.status,json.loads(r.read())
def req(action, data=None):
 c=conn(args.base)
 try:return exchange(c,action,data)
 finally:c.close()
def check(pair,status,outcome):
 actual,body=pair
 assert (actual,body.get('outcome'))==(status,outcome),pair
 return body
for i in range(args.runs):
 check(req('reset',{}),200,'RESET')
 a=check(req('claim',{'volunteer':'A'}),200,'CLAIMED')['pickupCode']
 check(req('claim',{'volunteer':'A'}),409,'ALREADY_ASSIGNED')
 check(req('reassign',{'volunteer':'B'}),409,'NO_REASSIGNABLE_NO_SHOW')
 view=check(req('state'),200,'STATE')
 assert 'pickupCode' not in view and 'activeHash' not in view['state']
 until=time.monotonic()+140
 while view['state']['status']!='NO_SHOW':
  assert time.monotonic()<until, 'No-show timer did not expire'
  time.sleep(.18)
  view=check(req('state'),200,'STATE')
 check(req('check-in',{'volunteer':'A'}),409,'CHECK_IN_NOT_AVAILABLE')
 check(req('pickup',{'code':a}),409,'CHECK_IN_DEADLINE_PASSED')
 b=check(req('reassign',{'volunteer':'B'}),200,'REASSIGNED')['pickupCode']
 assert a!=b
 check(req('check-in',{'volunteer':'B'}),200,'CHECKED_IN')
 check(req('pickup',{'code':'not-a-code'}),400,'INVALID_CODE_FORMAT')
 c=b[:-1]+('0' if b[-1]!='0' else '1')
 check(req('pickup',{'code':c}),403,'WRONG_CODE')
 check(req('pickup',{'code':a}),409,'STALE_CODE')
 barrier=threading.Barrier(2,timeout=12)
 def race(base):
  c=conn(base)
  try:
   c.connect()             # Two independent TCP connections, ready before release.
   barrier.wait()
   start=time.monotonic_ns()
   result=exchange(c,'pickup',{'code':b})
   return start,time.monotonic_ns(),result[0],result[1]['outcome']
  finally:c.close()
 with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
  r1=pool.submit(race,args.base)
  r2=pool.submit(race,args.second_base or args.base)
  x,y=r1.result(),r2.result()
 assert max(x[0],y[0])<min(x[1],y[1]),'Requests did not overlap'
 skew=abs(x[0]-y[0])/1e6
 assert skew < 35, f'Requests too far apart: {skew} ms'
 assert sorted([x[2:],y[2:]])==[(200,'COMPLETED'),(409,'ALREADY_COMPLETED')], (x,y)
 state=check(req('state'),200,'STATE')['state']
 assert state['status']=='COMPLETED' and state['volunteer']=='B' and state['completionCount']==1,state
 assert [e['type'] for e in state['events']].count('COMPLETED')==1
 print(f'Run {i+1}: A stale=409; B concurrent results={x[2]} {x[3]} / {y[2]} {y[3]}; launches {skew:.3f} ms apart; completionCount={state["completionCount"]}',flush=True)
print('PASS: no-show, early reassignment, code format, wrong code, stale code, and exactly-one completion.')

import React, {useCallback, useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
import {createHandoffReceipt} from './receipt.js';
import {nextDeskAction} from './desk-action.js';

const names = {OPEN:'Ready to claim',CLAIMED:'Waiting for check-in',NO_SHOW:'Missed check-in',CHECKED_IN:'Checked in',COMPLETED:'Pickup complete'};
const messages = {
 STATE:'Ready', RESET:'Demo reset. Claim the bundle to begin.', CLAIMED:'A’s pickup code issued.',
 REASSIGNED:'B’s pickup code issued. A’s code is no longer valid.',
 CHECKED_IN:'Volunteer checked in. The code remains valid until used.',
 COMPLETED:'Pickup recorded.', STALE_CODE:'Old code rejected. It was revoked when B took over.',
 ALREADY_COMPLETED:'Duplicate rejected. The pickup has already been recorded.',
 WRONG_CODE:'This code does not match the current pickup.', INVALID_CODE_FORMAT:'Enter a demo pickup code.',
 CHECK_IN_DEADLINE_PASSED:'The check-in window has passed.', NO_REASSIGNABLE_NO_SHOW:'Wait for A’s check-in window to expire.',
 CHECK_IN_NOT_AVAILABLE:'This volunteer can no longer check in.', ALREADY_ASSIGNED:'This bundle already has a volunteer.',
 LOCAL_STORAGE_UNAVAILABLE:'DynamoDB Local is not responding.', BUSY_RETRY:'Another change won the race. Refresh and try again.'
};
function Icon({kind,size=22}){
 const path={box:'M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10 M7.5 5l9 4v4',snow:'M12 2v20 M3.34 7l17.32 10 M3.34 17l17.32-10 M8 4l4 4 4-4 M8 20l4-4 4 4 M3 11l5.5-1.4L7 4 M21 13l-5.5 1.4L17 20 M3 13l5.5 1.4L7 20 M21 11l-5.5-1.4L17 4',arrow:'M3 12h17m-7-7 7 7-7 7',check:'M4 12l5 5L20 6',lock:'M7 11V7a5 5 0 0 1 10 0v4 M5 11h14v10H5z M12 15v3',clock:'M12 6v6l4 2 M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0'};
 return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={path[kind]}/></svg>;
}
function storedCodes(){try{return JSON.parse(sessionStorage.getItem('lastbundle-codes')||'{}')}catch{return {}}}
async function call(action,body){
 const resp=await fetch('/api/'+action,body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 return {http:resp.status,...await resp.json()};
}
function HandoffReceipt({state}){
 const receipt=createHandoffReceipt(state);
 if(!receipt)return null;
 function download(){
  const url=URL.createObjectURL(new Blob([receipt.text],{type:'text/plain;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;link.download=receipt.filename;document.body.append(link);
  link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <div className="handoff-receipt" id="handoff-receipt" tabIndex={-1}>
  <div className="pill-label">HANDOFF RECEIPT</div>
  <p>Download a record of who collected the bundle and when. Pickup codes are never included.</p>
  <button type="button" className="outline" onClick={download}>Download handoff receipt <Icon kind="arrow" size={16}/></button>
 </div>;
}
function App(){
 const [state,ss]=useState(null),[rules,sr]=useState({}),[busy,sb]=useState(false),[result,so]=useState(null),[race,srace]=useState(null),[error,se]=useState(null),[tick,st]=useState(Date.now());
 const [codes,sc]=useState(storedCodes);
 const [skew,sskw]=useState(0);
 const apply=useCallback(resp=>{
  if(!resp.state)return;
  const v=resp.state;
  sskw(v.serverTime-Date.now());
  ss(old=>!old||v.revision>=old.revision?v:old);
 },[]);
 const refresh=useCallback(async()=>{
  try{const r=await call('state');apply(r);se(r.http!==200?(messages[r.outcome]||r.outcome):null)}
  catch{se('Local API not reachable. Start DynamoDB Local and the API, then refresh.')}
 },[apply]);
 useEffect(()=>{refresh(); const f=setInterval(refresh,950);const t=setInterval(()=>st(Date.now()),200);return()=>{clearInterval(f);clearInterval(t)}},[refresh]);
 useEffect(()=>{sessionStorage.setItem('lastbundle-codes',JSON.stringify(codes))},[codes]);
 const status=state?.status;
 const count=state?.completionCount??0;
 const left=state?.deadline?Math.max(0,Math.ceil((state.deadline-tick-skew)/1000)):0;
 const prior=state?.events.some(e=>e.type==='REASSIGNED');
 const phase=!status?0:status==='COMPLETED'?4:!state?.volunteer||status==='OPEN'?1:state.volunteer==='A'||status==='CLAIMED'?2:status==='NO_SHOW'?0:3;
 const nextAction=!status?'Waiting for the local API':status==='OPEN'?'Claim the bundle':state?.volunteer==='A'?(status==='NO_SHOW'?'Assign a backup volunteer':'Waiting for A to check in'):status==='COMPLETED'?'Handoff complete':status==='NO_SHOW'?'Reset the demo to try again':status==='CHECKED_IN'?'Verify the pickup code':'Check B in before the timer ends';

 async function perform(action,body={}){
  sb(true);se(null);
  try{
   const r=await call(action,body);apply(r);so(r);
   if(action==='reset'&&r.http===200){sc({});srace(null);sr({});}
   if(r.pickupCode)sc(old=>({...old,[body.volunteer]:r.pickupCode}));
   if(action==='pickup'&&r.outcome==='STALE_CODE')sr({stale:true});
  }catch{se('Request failed. Check the local API and try again.')}
  finally{sb(false)}
 }
 async function runRace(){
  sb(true);se(null);srace(null);so(null);
  // Two independent HTTP POSTs start in the same turn; neither waits for the other.
  try{
   const raw=await Promise.allSettled([call('pickup',{code:codes.B}),call('pickup',{code:codes.B})]);
   const r=raw.map(x=>x.status==='fulfilled'?x.value:{http:0,outcome:'NETWORK_ERROR'});
   r.forEach(apply); srace(r);await refresh();
  }finally{sb(false)}
 }
 const action=nextDeskAction({status,volunteer:state?.volunteer,codes,staleChecked:rules.stale});
 const receiptReady=!!createHandoffReceipt(state);
 const actionReady=action.id&&(!busy||action.id==='receipt')&&(action.id!=='receipt'||receiptReady);
 function takeNextAction(){
  if(!actionReady)return;
  switch(action.id){
   case 'claim':return perform('claim',{volunteer:'A'});
   case 'reassign':return perform('reassign',{volunteer:'B'});
   case 'check-in':return perform('check-in',{volunteer:'B'});
   case 'stale':return perform('pickup',{code:codes.A});
   case 'race':return runRace();
   case 'reset':return perform('reset');
   case 'receipt':return document.getElementById('handoff-receipt')?.focus();
  }
 }
 const actionButton=(className)=>action.id&&(action.id!=='receipt'||receiptReady)&&<button className={className} onClick={takeNextAction} disabled={!actionReady}>{action.label} <Icon kind="arrow" size={17}/></button>;
 const nowMsg=status==='NO_SHOW'&&state?.volunteer==='A'?'A missed the check-in. You can now reassign to Volunteer B.':status==='NO_SHOW'?'B’s demo window expired. Reset and try again.':'';
 return <>
  <header className="mast">
   <div className="brand"><span className="brand-icon"><Icon kind="snow"/></span><span>LAST<span className="normal"> BUNDLE</span><small>TECH SPARKS / WINTER HACKS</small></span></div>
   <div className="badges"><span><i/>LOCAL DEMO</span><span className="mutedbadge">SYNTHETIC DATA</span></div>
  </header>
  <main id="dispatch-main">
   <section className="hero" aria-labelledby="desk-heading">
    <div className="hero-copy"><p className="eyebrow"><Icon kind="snow" size={15}/> WINTER DRIVE OPERATIONS</p><h1 id="desk-heading">Handoff desk</h1><p>Recover a missed pickup and record one verified handoff.</p></div>
    <div className="next-action"><span>{phase===4?'RECORDED IN THE AUDIT TRAIL':'NEXT ACTION'}</span><strong>{nextAction}</strong>{status==='CLAIMED'&&<small>{left}s remaining</small>}{actionButton('desk-action desktop-action')}{!action.id&&status==='CHECKED_IN'&&<small>{action.label}</small>}</div>
   </section>
   <section className="summary" aria-label="Bundle status">
    <div className="summary-id"><span className="tile"><Icon kind="box" size={25}/></span><div><span className="label">PICKUP ID</span><b>{state?.bundle||'BLANKET-001'}</b><small>Winter Drive Desk · 12 blankets</small></div></div>
    <div><span className="label">STATUS</span><b aria-live="polite" className={'state '+(status||'')}>{names[status]||'Connecting…'}</b><small>{status==='CLAIMED'?<><Icon kind="clock" size={14}/> {left}s to check in</>:state?.volunteer!=='-'&&state?.volunteer?'Volunteer '+state.volunteer:'Not assigned'}</small></div>
    <div><span className="label">COMPLETIONS</span><b data-testid="completion">{count} <span className="soft">/ 1</span></b><small>DynamoDB Local</small></div>
    <button className="reset" onClick={()=>perform('reset')} disabled={busy||!state}>Reset demo</button>
   </section>
   {error&&<p className="notice" role="alert">{error}</p>}
   {nowMsg&&<p className="notice warning" role="status">{nowMsg}</p>}
   <div className="workbench"><div className="work-steps">
   <div className="section-title"><div><span className="label">PICKUP WORKFLOW</span><h2>Make the handoff</h2></div><span>Three steps. One verifiable pickup.</span></div>
   <div className="steps">
    <article className="card" data-current={phase===1} data-done={phase>1}><span className="number">01</span><span className="role">VOLUNTEER A</span><h3>Claim the bundle</h3><p>Claim the pickup, then let the check-in timer run out to simulate a no-show.</p>
     <button disabled={busy||status!=='OPEN'} onClick={()=>perform('claim',{volunteer:'A'})}>Claim as A <Icon kind="arrow" size={17}/></button>
     <code className={prior?'revoked':''}>{codes.A||'A’s code appears here'}{prior&&<small>REVOKED</small>}</code>
    </article>
    <article className="card" data-current={phase===2} data-done={phase>2}><span className="number">02</span><span className="role">COORDINATOR</span><h3>Reassign to B</h3><p>When A misses check-in, give B a new code. A’s old code is revoked.</p>
     <button disabled={busy||status!=='NO_SHOW'||state?.volunteer!=='A'} onClick={()=>perform('reassign',{volunteer:'B'})}>Reassign to B <Icon kind="arrow" size={17}/></button>
     <code>{codes.B||'B’s code appears here'}</code>
     {status==='CLAIMED'&&state?.volunteer==='B'&&<button className="textbutton" disabled={busy} onClick={()=>perform('check-in',{volunteer:'B'})}>Check B in to stop the timer</button>}
    </article>
    <article className="card" data-current={phase===3} data-done={phase>3}><span className="number">03</span><span className="role">PICKUP DESK</span><h3>Prove it’s single-use</h3><p>Try A’s stale code, then send B’s code in two simultaneous requests.</p>
     <button className="outline" disabled={busy||!prior||!codes.A} onClick={()=>perform('pickup',{code:codes.A})}>Try A’s old code <Icon kind="lock" size={16}/></button>
     <button disabled={busy||!codes.B||count>0||!['CLAIMED','CHECKED_IN'].includes(status)} onClick={runRace}>Race B’s code twice <Icon kind="arrow" size={17}/></button>
    </article>
   </div>
   </div><section className="evidence" aria-label="Verification output">
    <div className="evidence-log"><div className="pill-label">VERIFICATION</div><h2>What happened?</h2>
     {!result&&!race&&!rules.stale&&<p className="soft-text">Run a step to see the server response.</p>}
     {rules.stale&&<p className="line-result failure"><b>409 · STALE_CODE</b><span>A’s revoked code was rejected.</span></p>}
     {result&&result.outcome!=='STALE_CODE'&&<p className={'line-result '+(result.http===200?'success':'failure')} role="status"><b>{result.http} · {result.outcome}</b><span>{messages[result.outcome]||''}</span></p>}
     {race&&<div aria-live="polite">
      {race.map((r,i)=><p key={i} className={'line-result '+(r.http===200?'success':'failure')}><b>Request {i+1} · {r.http||'error'} · {r.outcome}</b><span>{messages[r.outcome]||'No server response.'}</span></p>)}
      <p className="proof">{race.filter(x=>x.http===200&&x.outcome==='COMPLETED').length===1&&race.some(x=>x.http===409&&x.outcome==='ALREADY_COMPLETED')&&count===1?<><Icon kind="check" size={19}/> Verified: 1 accepted, 1 rejected, 1 completion.</>:'Run reset and retry if either request could not be verified.'}</p>
     </div>}
    </div>
    <div className="audit"><div className="pill-label">BUNDLE HISTORY</div><h2>Audit trail</h2>
     {!state?.events.length&&<p className="soft-text">No handoff events yet.</p>}
     <ol>{state?.events.map((ev,i)=><li key={i}><span className="trail-dot"></span><div><b>{ev.type.replaceAll('_',' ')}</b><small>Volunteer {ev.volunteer}</small></div><time>{new Date(ev.at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})}</time></li>)}</ol>
     <HandoffReceipt state={state}/>
    </div>
   </section>
   </div>
   {actionReady&&<div className="mobile-action-bar">{actionButton('desk-action')}</div>}
   <footer><span>Tech Sparks / Last Bundle</span><span>Local only · Java 17 · AWS SAM · DynamoDB Local</span></footer>
  </main>
 </>;
}
createRoot(document.getElementById('root')).render(<App/>);

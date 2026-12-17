export function nextDeskAction({status, volunteer, codes = {}, staleChecked = false}){
 if(status==='OPEN')return {id:'claim',label:'Start pickup'};
 if(status==='NO_SHOW'&&volunteer==='A')return {id:'reassign',label:'Assign volunteer B'};
 if(status==='CLAIMED'&&volunteer==='B')return {id:'check-in',label:'Confirm B check-in'};
 if(status==='COMPLETED')return {id:'receipt',label:'View receipt'};
 if(status==='CHECKED_IN'&&volunteer==='B'){
  if(!staleChecked&&codes.A)return {id:'stale',label:'Verify revoked code'};
  if(codes.B)return {id:'race',label:'Test single-use code'};
  return {id:null,label:'Open the browser tab that issued B’s code'};
 }
 if(status==='NO_SHOW')return {id:'reset',label:'Start a fresh demo'};
 return {id:null,label:status?'No action needed yet':'Waiting for the local API'};
}

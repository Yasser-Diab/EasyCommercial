import {Capacitor,registerPlugin} from '@capacitor/core';

const renewAfter=6*60*60*1000;
const previous='ec.lastCompany.v1';
const signedOut='ec.signedOut.v1';
const valid=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);

export function createCloudSession(origin){
  const vault=window.priceOfferDesktop?.cloudDevice ||
    (Capacitor.getPlatform()==='android'?registerPlugin('ECSession'):null);
  const send=window.fetch.bind(window);
  let account=null,renewAt=Infinity,refreshing=null,generation=0;
  // Only non-secret navigation state goes into persistent web storage.
  function select(id){
    if(id)localStorage.setItem(previous,id);
    else localStorage.removeItem(previous);
  }
  async function request(path,body,token,keepalive=false){
    const headers={'Content-Type':'application/json'};
    if(token)headers.Authorization='Bearer '+token;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),30000);
    try{
      const r=await send(origin+'/platform/'+path,{method:body?'POST':'GET',headers,
        body:body?JSON.stringify(body):undefined,credentials:'omit',redirect:'error',
        signal:controller.signal,keepalive});
      const data=await r.json().catch(()=>null);
      if(!r.ok||!data)throw Object.assign(new Error(data?.error||'Connection unavailable'),{status:r.status});
      return data;
    }finally{clearTimeout(timeout)}
  }
  async function forget(){
    generation++;
    account=null;
    renewAt=Infinity;
    select(null);
    sessionStorage.removeItem('ecCloudAccount');
    if(vault){
      // If the OS is temporarily locked, a failed clear must never sign us back in.
      localStorage.setItem(signedOut,'1');
      await vault.clear().catch(()=>{});
    }
  }
  async function logout(){
    const before=account;
    const cleared=forget();
    if(before)request('logout',{},before,true).catch(()=>{});
    await cleared;
  }
  async function resume(current){
    const gen=generation;
    const device=(await vault.read())?.device;
    if(gen!==generation)return false;
    if(!valid(device)){
      if(current)throw Object.assign(new Error('Sign in again'),{status:401});
      return false;
    }
    const res=await request('resume',current?{current}:{},device);
    if(gen!==generation)return false;
    if(!valid(res.token)||(current&&current!==res.token))throw Error('Could not restore session');
    account=res.token;
    renewAt=Date.now()+renewAfter;
    return true;
  }
  async function restore(){
    if(account)return true;
    if(!vault){
      account=sessionStorage.getItem('ecCloudAccount');
      return !!account;
    }
    if(localStorage.getItem(signedOut))return false;
    try{return await resume()}
    catch(e){
      if(e.status!==401)throw e;
      await forget();
      return false;
    }
  }
  function renew(){
    if(!account||Date.now()<renewAt)return;
    if(!refreshing){
      const before=account;
      refreshing=resume(before).catch(async e=>{
        if(e.status===401&&before===account){
          await forget();
          window.dispatchEvent(new Event('ec-session-ended'));
        }
        throw e;
      }).finally(()=>{refreshing=null});
    }
    return refreshing;
  }
  async function call(path,body){
    const login=['login','activate','register'].includes(path);
    if(path==='logout'){await logout();return {}}
    if(!login)await renew();
    const before=account;
    let result;
    try{result=await request(path,login&&vault?{...body,rememberDevice:true}:body,login?null:account)}
    catch(e){
      if(e.status===401&&!login&&account===before)await forget();
      throw e;
    }
    if(login){
      if(!valid(result.token))throw Error('Invalid sign-in response');
      select(null);
      account=result.token;
      if(vault){
        localStorage.setItem(signedOut,'1');
        try{
          if(!valid(result.device))throw Error('Device access unavailable');
          await vault.save({device:result.device});
          localStorage.removeItem(signedOut);
          renewAt=Date.now()+renewAfter;
        }catch{
          await logout();
          throw Error('Unable to save sign-in. Unlock this device and try again.');
        }
      }else sessionStorage.setItem('ecCloudAccount',account);
      return {};
    }
    if(path==='password')await forget();
    if(path==='open')select(result.company);
    return result;
  }
  return {restore,call,renew,logout,select,lastCompany:()=>localStorage.getItem(previous)};
}

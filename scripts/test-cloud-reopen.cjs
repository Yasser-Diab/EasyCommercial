// Exercise the shipped portal against the isolated business Worker. A separate
// native-only fixture tests the Windows vault using real Electron processes.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path'),assert=require('node:assert/strict');
const origin='http://localhost:9087';
module.exports=async(mf,email,password)=>{
  const browser=await chromium.launch({headless:true});
  try{
    for(const platform of ['windows','android']){
      const ctx=await browser.newContext({viewport:platform==='android'?{width:412,height:866}:{width:1360,height:840},serviceWorkers:'block'});
      let saved,offline=false,signins=0,resumes=0,opened=0;
      const errors=[];
      await ctx.exposeFunction('mockSession',async(method,payload)=>{
        if(method==='read')return {device:saved};
        if(method==='save'){saved=payload.device;return {}}
        if(method==='clear'){saved=null;return {}}
        throw Error('Unexpected method');
      });
      await ctx.addInitScript(platform=>{
        localStorage.setItem('easyCommercialUiLanguage','en');
        if(platform==='windows'){
          window.priceOfferDesktop={cloudDevice:{
            read:()=>window.mockSession('read'),save:v=>window.mockSession('save',v),
            clear:()=>window.mockSession('clear')
          }};
        }else{
          window.androidBridge={};
          window.Capacitor={PluginHeaders:[{name:'ECUpdates',methods:['device','addListener','removeListener'].map(name=>({name,rtype:'promise'}))},{name:'ECSession',methods:['read','save','clear'].map(name=>({name,rtype:'promise'}))}],
            nativePromise:(plugin,method,params)=>plugin==='ECSession'?window.mockSession(method,params):Promise.resolve({})};
        }
      },platform);
      await ctx.route('**/*',async r=>{
        const req=r.request(),url=new URL(req.url()),route=url.pathname;
        if(url.origin!==origin){errors.push('other origin');return r.abort()}
        if(route==='/'||route.startsWith('/assets/'))return r.fulfill({path:path.join('tmp/cloud-trial',route==='/'?'index.html':decodeURIComponent(route))});
        if(route==='/api/update/latest')return r.fulfill({json:{updateAvailable:false}});
        if(!/^\/(platform|api)\//.test(route))return r.fulfill({status:404});
        if(offline)return r.abort('internetdisconnected');
        if(route==='/platform/login')signins++;
        if(route==='/platform/resume')resumes++;
        if(route==='/platform/open')opened++;
        const res=await mf.dispatchFetch('http://localhost/trial'+route+url.search,{method:req.method(),headers:{authorization:req.headers().authorization||'','content-type':'application/json'},body:req.postData()??undefined});
        if(!res.ok)errors.push(route+' '+res.status);
        await r.fulfill({status:res.status,body:Buffer.from(await res.arrayBuffer()),contentType:res.headers.get('content-type')||'application/json'}).catch(()=>{});
      });
      async function launch(){
        const p=await ctx.newPage();
        p.on('pageerror',e=>errors.push(e.message.slice(0,80)));p.setDefaultTimeout(11000);
        await p.goto(origin);
        return p;
      }
      async function desktop(p){
        await p.locator('.terms-gate,.ec-wordmark').first().waitFor({state:'attached'});
        if(await p.locator('.terms-gate').isVisible()){await p.locator('.terms-gate input').check();await p.locator('.terms-gate button').click()}
        await p.locator('.ec-wordmark').waitFor({state:'attached'});
        await p.waitForTimeout(250);
        assert.equal(await p.locator('[name=email]').count(),0);
        assert.equal(await p.evaluate(secret=>[sessionStorage,localStorage].some(store=>JSON.stringify(store).includes(secret)),saved),false);
      }
      try{
        let p=await launch();
        await p.locator('[name=email]').fill(email);
        await p.locator('[name=password]').fill(password);
        await p.getByRole('button',{name:'Continue',exact:true}).click();
        await p.getByRole('button',{name:'Open company',exact:true}).click();
        assert.equal(saved?.length,64);
        await desktop(p);
        await p.close();
        offline=true;
        p=await launch();
        await p.getByRole('button',{name:'Retry'}).waitFor();
        assert.equal(saved?.length,64);
        offline=false;
        await p.getByRole('button',{name:'Retry'}).click();
        await desktop(p);
        await p.close();
        p=await launch();
        await desktop(p);
        assert.equal(signins,1);assert.equal(resumes,2);assert.equal(opened,3);
        await p.locator('.ec-window-actions button[aria-expanded]').click();
        await p.getByRole('button',{name:'My companies',exact:true}).click();
        await p.getByRole('button',{name:'Open company',exact:true}).waitFor();
        const done=p.waitForResponse(r=>r.url().endsWith('/platform/logout')&&r.status()===200);
        await p.getByRole('button',{name:'Sign out',exact:true}).click();
        await done;
        await p.locator('[name=email]').waitFor();
        assert.equal(saved,null);await p.close();
        p=await launch();await p.locator('[name=email]').waitFor();
        assert.equal(resumes,2);
        assert.deepEqual(errors,[]);
        console.log('Client reopen, offline retry, remembered company and explicit logout passed',platform);
      }catch(e){console.log('Reopen diagnostic',platform,{signins,resumes,opened,errors:errors.slice(0,5)});throw e}
      finally{await ctx.close()}
    }
  }finally{await browser.close()}
};

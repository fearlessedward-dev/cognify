import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';

import {profileRequest} from '../netlify/lib/profile-access.mjs';

const profileData=new Map();
const profileStore={get:async key=>profileData.get(key),setJSON:async(key,value)=>profileData.set(key,value),delete:async key=>profileData.delete(key)};
const accounts=new Map(), spaces=new Map(), feed=[];
export async function fixturePortal(req,res,path) {
  let input='';
  for await (const chunk of req) input+=chunk;
  const body=input?JSON.parse(input):{};
  const session=req.headers.cookie?.match(/phase8=([^;]+)/)?.[1];
  const user=accounts.get(session)?.user ?? null;
  function send(payload,status=200,cookie) {
    if(cookie!==undefined) res.setHeader('Set-Cookie','phase8='+cookie+'; HttpOnly; Path=/; SameSite=Strict');
    res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify(payload));
  }
  if(path.startsWith('/api/portal/profiles/')){
    const target=path.split('/').at(-1);
    const {status,body:result}=await profileRequest({method:req.method,target,user,store:profileStore,read:async()=>body});
    return send(result,status);
  }
  switch(path) {
    case '/api/portal/status':return send({online:true,mode:'phase8-fixture'});
    case '/api/portal/auth/me':return send({user});
    case '/api/portal/auth/signup':{
      if(!body.email || !body.password || accounts.has(body.email)) return send({error:'Invalid fixture account'},400);
      const created={id:'fixture-'+(accounts.size+1),handle:body.handle};
      accounts.set(body.email,{user:created,password:body.password});
      return send({user:created},200,body.email);
    }
    case '/api/portal/auth/login':{
      const record=accounts.get(body.email);
      if(!record || record.password!==body.password) return send({error:'Invalid credentials'},401);
      return send({user:record.user},200,body.email);
    }
    case '/api/portal/auth/logout':return send({ok:true},200,'');
    case '/api/portal/spaces/publish':{
      if(!user) return send({error:'Owner required'},401);
      const id='space-'+user.id;
      spaces.set(id,{...body,id,ownerId:user.id,owner:user.handle});
      return send({space:spaces.get(id)});
    }
    case '/api/portal/spaces':return send({spaces:[...spaces.values()]});
    case '/api/portal/feed':
      if(req.method==='POST' && user) {
        const post={...body,id:'fixture-post',author:user.handle,authorId:user.id,createdAt:new Date().toISOString()};
        feed.unshift(post);
        return send({post});
      }
      return send({posts:feed});
  }
  const prefix='/api/portal/spaces/';
  if(path.startsWith(prefix)) {
    const key=path.slice(prefix.length);
    if(key.endsWith('/comments')) return send({comments:[]});
    if(spaces.has(key)) return send({space:spaces.get(key)});
  }
  return send({error:'Fixture route unavailable'},404);
}

export async function run({call,evaluate,open}) {
  const mode=process.env.PHASE8_MODE ?? 'baseline';
  const legacyDisabled=mode==='disabled' || mode==='flag-only';
  const hardened=mode==='disabled' || mode==='enabled';
  const path=legacyDisabled?'/?phase8LegacyCreate=off':'/';
  const wait=async expression=>{
    for(let i=0;i<80;i++){
      if(await evaluate(expression))return;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    throw Error('Timed out: '+expression);
  };
  const act=source=>evaluate('(()=>{'+source+'})()');
  const check=async (name,expression,expected=true)=>{
    assert.deepEqual(await evaluate(expression),expected,name);
    console.log('PASS',name);
  };
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    Object.defineProperty(window,"CognifyScene3D",{
      configurable:true,
      set(value){
        const create=value.createSceneController;
        value.createSceneController=(host,callbacks)=>{
          window.testScene=callbacks;
          const onMove=callbacks.onAvatarMove;
          callbacks.onAvatarMove=(x,z)=>{window.testAvatarPosition=[x,z];onMove(x,z);};
          return create(host,callbacks);
        };
        Object.defineProperty(window,"CognifyScene3D",{value,writable:true,configurable:true});
      }
    });
  `});
  await open(path);
  await act(`
    window.el=id=>document.getElementById(id);
    window.read=(id='guest')=>JSON.parse(localStorage.getItem(id==='guest'?'cognify_demo_v1_guest':'cognify_demo_v1_u_'+id));
    window.home=(id)=>read(id).spaces.home.objects;
    window.set=(id,value)=>{el(id).value=value;el(id).dispatchEvent(new Event('change',{bubbles:true}));};
    window.promptSpark=text=>{el('spark-input').value=text;el('btn-spark-send').click();};
  `);
  await wait('!!read()');
  await check('Starter Commons', 'home().length===3 && read().spaces["maya-garden"]!=null');
  await check('Generator entry flag', 'el("btn-open-generator").classList.contains("hidden")',legacyDisabled);
  await act('el("btn-open-generator").click()');
  await check('Generator modal availability','el("modal-generator").classList.contains("hidden")',legacyDisabled);
  if(!legacyDisabled) {
    await act('set("gen-prompt","Fixture Telescope");el("btn-gen-drop").click()');
    await check('Direct legacy generation','home().length===4 && home().at(-1).parts.length>0');
  }
  await wait('!!window.testAvatarPosition');
  await act('window.startAvatar=testAvatarPosition.join();window.dispatchEvent(new KeyboardEvent("keydown",{key:"w"}))');
  await wait('testAvatarPosition.join()!==startAvatar');
  await act('window.dispatchEvent(new KeyboardEvent("keyup",{key:"w"}))');
  await check('Avatar keyboard movement','testAvatarPosition.join()!==startAvatar');
  await act('testScene.onSelectObject("obj-bench-1");el("btn-interact-object").click()');
  await check('Bench sit interaction','/sit|seated/i.test(el("world-toast").textContent)');
  await act('testScene.onSelectObject("obj-bench-1");el("btn-interact-object").click()');
  await act('testScene.onSelectObject("obj-lamp-1");el("btn-customize-parts").click();el("btn-craft-tab-behavior").click();document.querySelector("[data-craft-preset=toggle_light]").click();el("btn-craft-test-rule").click()');
  await check('Craft preview reports action','el("craft-test-status").textContent.length>10');
  await check('Existing Craft preview leak or isolated test','home().find(o=>o.id==="obj-lamp-1").isLit',hardened);
  await act('document.querySelector("[data-close-modal=modal-crafter]").click()');
  await check('Craft closing preserves original lamp','home().find(o=>o.id==="obj-lamp-1").isLit');
  await check('Vehicle drive requires powered engine',`(()=>{
    const car={id:"car",label:"Fixture car",type:"car",hasEngineMount:true,x:0,z:0};
    const engine={id:"engine",role:"engine",attachedToId:"car",vars:{engineOn:false}};
    const scene={objects:[car,engine]};
    const off=CognifyLogic.driveVehicle(scene,car,2);
    engine.vars.engineOn=true;
    const on=CognifyLogic.driveVehicle(scene,car,2);
    return !off.ok && on.ok && car.z===2 && engine.attachedToId==="car";
  })()`);
  await act('el("btn-open-crafter").click();set("craft-name","Fixture Chair");el("btn-craft-save-library").click();el("btn-craft-place").click()');
  await check('Custom Craft and inventory','home().at(-1).label==="Fixture Chair" && read().savedCreations.at(-1).name==="Fixture Chair"');
  await act('window.craftId=read().selectedObjectId;window.x=home().at(-1).x;el("btn-move-right").click()');
  await check('Placement nudge','home().find(o=>o.id===craftId).x!==x');
  await act('el("btn-join-object").click();document.querySelector("#join-candidates-list input").checked=true;el("btn-confirm-join").click()');
  await check('Fit preserves placed child ID','home().some(o=>o.attachedToId===craftId)');
  await act(`el("btn-join-object").click();
    document.querySelector("input[name=join-mode][value=merge]").click();
    document.querySelector("#join-candidates-list input").checked=true;
    set("join-new-name","Joined Custom Piece");el("join-replace-originals").checked=false;el("btn-confirm-join").click()`);
  await check('Combine makes a separate legacy object','home().at(-1).label==="Joined Custom Piece" && home().at(-1).parts.length>0 && home().some(o=>o.id===craftId)');
  await act('el("btn-open-object-logic").click();el("btn-new-logic-rule").click();set("logic-rule-name","Fixture behavior");el("btn-save-logic-rule").click()');
  await check('Logic Workshop saves rule','home().at(-1).logic.some(rule=>rule.name==="Fixture behavior")');
  await act('document.querySelector("[data-close-modal=modal-logic]").click();el("btn-delete-object").click()');
  await check('Removal','!home().some(o=>o.label==="Joined Custom Piece")');

  // Spark is invoked through the UI with its real built-in classifier.
  await act('promptSpark("Make a rocket ship")');
  await wait('!el("btn-spark-send").disabled');
  await check('Spark generator fallback','home().some(o=>o.type==="generated" && /rocket/i.test(o.label))');
  await act('el("btn-edit-in-gen").click()');
  await check('In-place legacy editor remains available','!el("modal-generator").classList.contains("hidden") && !el("btn-gen-update").classList.contains("hidden")');
  await act('set("gen-prompt","Old clock");el("btn-gen-update").click()');
  await check('In-place regeneration retains placement','home().some(o=>o.genPrompt==="Old clock")');
  await act('window.prior=home().map(o=>o.id).join();window.confirm=()=>false;promptSpark("Generate a neon rocket")');
  await wait('!el("btn-spark-send").disabled');
  await check('Ambiguous destructive Spark baseline or safeguard','home().map(o=>o.id).join()===prior',hardened);
  if(hardened) {
    await act('window.confirm=()=>true;promptSpark("Generate a neon rocket")');
    await wait('!el("btn-spark-send").disabled');
    await check('Confirmed Spark replacement','home().map(o=>o.id).join()!==prior');
  }

  async function account(action,handle,email) {
    await act(`el("btn-open-account").click();el("btn-auth-tab-${action}").click();
      set("auth-handle",${JSON.stringify(handle)});set("auth-email",${JSON.stringify(email)});
      set("auth-password","phase8-fixture-password");el("btn-auth-submit").click()`);
  }
  await account('signup','Alice','phase8-alice@example.test');
  await wait('!!read("fixture-1")');
  await act('el("btn-open-crafter").click();set("craft-name","Alice private draft");el("btn-craft-place").click();el("btn-publish-online").click()');
  await wait('el("account-profile-msg").textContent.includes("Published") || el("world-toast").textContent.includes("Published")');
  await act('el("btn-open-account").click();el("btn-logout-account").click()');
  await wait('el("modal-account").classList.contains("hidden")');
  await account('signup','Bob','phase8-bob@example.test');
  await wait('!!read("fixture-2")');
  await check('Account switch separates browser drafts','!home("fixture-2").some(o=>o.label==="Alice private draft") && home("fixture-1").some(o=>o.label==="Alice private draft")');
  const published=[...spaces.values()].find(s=>s.ownerId==='fixture-1');
  assert.ok(published?.objects.some(o=>o.label==='Alice private draft'),'Alice fixture publication');
  await act('el("btn-mode-spaces").click()');
  await wait('!!document.querySelector("[data-visit-space=space-fixture-1]")');
  await act('document.querySelector("[data-visit-space=space-fixture-1]").click()');
  await wait('read("fixture-2").currentSpaceId==="space-fixture-1"');
  await check('Published Commons round trip','read("fixture-2").spaces["space-fixture-1"].objects.some(o=>o.label==="Alice private draft") && !home("fixture-2").some(o=>o.label==="Alice private draft")');
  await act('el("btn-mode-feed").click();set("post-input","Phase 8 fixture post");el("btn-publish-post").click()');
  await wait('el("feed-list").textContent.includes("Phase 8 fixture post")');
  await check('Social feed posts and renders','el("feed-list").textContent.includes("Phase 8 fixture post")');
  await act('el("btn-open-account").click();el("btn-logout-account").click()');
  await wait('el("modal-account").classList.contains("hidden")');
  await account('login','Alice','phase8-alice@example.test');
  await wait('el("modal-account").classList.contains("hidden")');
  await check('Login restores owner inventory and placement','home("fixture-1").some(o=>o.label==="Alice private draft") && read("fixture-1").savedCreations.length>0');
  if(process.env.PHASE8_SCREENSHOT) {
    const image=await call('Page.captureScreenshot',{format:'png'});
    await writeFile(process.env.PHASE8_SCREENSHOT,Buffer.from(image.data,'base64'));
  }
}

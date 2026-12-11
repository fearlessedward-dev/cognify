import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

export async function runProfiles({call,evaluate,open}) {
  const evidence=process.env.COGNIFY_PROFILE_EVIDENCE || '/tmp/cognify-profiles';
  mkdirSync(evidence,{recursive:true});
  const q=selector=>'document.querySelector('+JSON.stringify(selector)+')';
  const click=selector=>evaluate(q(selector)+'.click()');
  async function press(label,scope='') {
    const result=await evaluate(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(scope+' button')})].find(b=>b.textContent===${JSON.stringify(label)} && b.offsetParent);b?.click();return !!b})()`);
    assert.ok(result,label);
  }
  const set=(selector,value)=>evaluate(`${q(selector)}.value=${JSON.stringify(value)}`);
  async function wait(condition) {
    for(let i=0;i<110;i++) {
      if(await evaluate(condition))return;
      await new Promise(resolve=>setTimeout(resolve,90));
    }
    throw Error(condition);
  }
  async function screenshot(name) {
    const {data}=await call('Page.captureScreenshot',{format:'png'});
    writeFileSync(join(evidence,name+'.png'),Buffer.from(data,'base64'));
  }
  await call('Emulation.setDeviceMetricsOverride',{width:1320,height:920,deviceScaleFactor:1,mobile:false});
  await open('/?view=profiles');
  await click('#btn-mode-profiles');
  await wait(q('.profile-board h1')+'?.textContent==="The Curiosity Engine"');
  await evaluate(`Promise.race([
    Promise.all([...document.querySelectorAll('.profile-board img')].map(i=>{i.loading='eager';return i.decode().catch(()=>{});})),
    new Promise(resolve=>setTimeout(resolve,2500))
  ])`);
  await screenshot('01-curiosity-engine');
  for (const [name,file] of [['The Aquarium','02-aquarium'],['The Creator’s Workshop','03-workshop'],['Minimalist','04-minimalist']]) {
    await press(name,'.profile-rail');
    await wait(q('.profile-board h1')+'?.textContent==='+JSON.stringify(name));
    await evaluate(`Promise.race([
    Promise.all([...document.querySelectorAll('.profile-board img')].map(i=>{i.loading='eager';return i.decode().catch(()=>{});})),
    new Promise(resolve=>setTimeout(resolve,2500))
  ])`);
    await screenshot(file);
  }
  await press('Customize this starter','.profile-toolbar');
  await set('.profile-editor [name="name"]','Juniper notebook');
  await press('Apply and save on this device','.profile-editor');
  await press('Appearance','.profile-editor');
  await set('.profile-editor [name="accent"]','#975444');
  await press('Apply and save on this device','.profile-editor');
  await press('Widgets','.profile-editor');
  await set('.profile-editor [name="type"]','text');
  await press('Add widget','.profile-editor');
  await set('.profile-editor [name="title"]','Notes from the garden');
  await set('.profile-editor [name="body"]','<img src=x onerror=alert(1)>');
  await press('Move earlier','.profile-editor');
  await set('.profile-editor [name="title"]','Notes from the garden');
  await set('.profile-editor [name="body"]','<img src=x onerror=alert(1)>');
  await press('Apply and save on this device','.profile-editor');
  await press('Duplicate','.profile-editor');
  await press('Remove','.profile-editor');
  await press('Apply and save on this device','.profile-editor');
  await screenshot('05-profile-editor');
  await press('Close','.profile-editor');
  const stored='JSON.parse(localStorage.getItem("cognify-profile:v1:guest"))';
  assert.equal(await evaluate(stored+'.name'),'Juniper notebook');
  assert.equal(await evaluate(stored+'.accent'),'#975444');
  assert.equal(await evaluate(stored+'.widgets[3].title'),'Notes from the garden');
  assert.equal(await evaluate(q('.profile-widget img[src=x]')),null);
  await call('Page.reload');
  await wait(q('.profile-rail')+'?.textContent.includes("My profile")');
  await press('My profile','.profile-rail');
  await wait(q('.profile-editor')+'.open');
  await press('Close','.profile-editor');
  assert.equal(await evaluate(q('.profile-board h1')+'.textContent'),'Juniper notebook');
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await wait('innerWidth===390');
  assert.equal(await evaluate(q('.topbar')+'.scrollWidth<='+q('.topbar')+'.clientWidth'),true);
  const point=await evaluate(`(()=>{const r=${q('.profile-toolbar button:last-child')}.getBoundingClientRect();return {x:Math.floor((r.left+r.right)/2),y:Math.floor((r.top+r.bottom)/2)}})()`);
  await screenshot('06-mobile-profile');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await wait(q('.profile-editor')+'.open');
  assert.equal(await evaluate(q('.profile-editor')+'.scrollWidth<='+q('.profile-editor')+'.clientWidth+1'),true);
  await screenshot('07-mobile-editor');
  await press('Close','.profile-editor');

  async function signup(name) {
    await click('#btn-open-account');
    await click('#btn-auth-tab-signup');
    for(const [key,value] of [['handle',name],['email',name+'@example.test'],['password','fixture-password']]) await set('#auth-'+key,value);
    await click('#btn-auth-submit');
    await wait(q('#modal-account')+'.classList.contains("hidden")');
  }
  await signup('Alice');
  await click('#btn-mode-profiles');
  assert.equal(await evaluate(q('.profile-rail')+'.textContent.includes("Start blank")'),true);
  await press('Customize this starter','.profile-toolbar');
  await press('Sharing','.profile-editor');
  await set('.profile-editor [name="visibility"]','public');
  await press('Publish','.profile-editor');
  await wait(q('.profile-editor-status')+'.textContent.includes("Open your public link")');
  await press('Close','.profile-editor');
  await click('#btn-open-account');
  await click('#btn-logout-account');
  await wait(q('#world-toast')+'.textContent.includes("Logged out cleanly")');
  await signup('Bob');
  await click('#btn-mode-profiles');
  assert.equal(await evaluate(q('.profile-rail')+'.textContent.includes("Start blank")'),true);
  await press('Browse profiles','.profile-rail');
  await set('.profile-discover input','fixture-1');
  await evaluate(q('.profile-discover')+'.requestSubmit()');
  await wait(q('.profile-toolbar')+'.textContent.includes("Shared profile") && '+q('.profile-board h1')+'?.textContent==="The Curiosity Engine"');
  assert.equal(await evaluate(q('.profile-toolbar')+'.textContent.includes("Edit profile")'),false);
  console.log('Profiles: four starters, create/edit/order/duplicate/remove, theme, refresh, mobile touch and header, two fixture accounts, public rendering.');
}

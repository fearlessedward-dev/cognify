import assert from 'node:assert/strict';
import {test} from 'node:test';
import {STARTERS,profile,publicProfile,embedUrl,safeUrl,storageKey} from '../public/src/profiles/model.mjs';
import {profileRequest} from '../netlify/lib/profile-access.mjs';

test('starter designs use the same editable profile contract',()=>{
  assert.equal(Object.keys(STARTERS).length,4);
  for(const starter of Object.values(STARTERS)) {
    assert.deepEqual(profile(starter),starter);
    assert.equal(publicProfile(starter),null);
    assert.ok(starter.widgets.length>=4);
  }
});

test('profile projection strips unknown fields and unsafe media destinations',()=>{
  const value=profile({name:'<b>name</b>',banner:'javascript:alert(1)',background:'red',scripts:'alert(1)',
    widgets:[{id:'ok',type:'text',body:'<script>never runs</script>'},{id:'bad',type:'html'}]});
  assert.equal(value.banner,'');
  assert.equal(value.background,'#141b27');
  assert.equal(value.scripts,undefined);
  assert.equal(value.widgets.length,1);
  assert.equal(safeUrl('https://user:pass@example.org/'),'');
  assert.equal(embedUrl('https://youtube.com.example.org/watch?v=jfKfPfyJRdk'),'');
  assert.equal(embedUrl('https://www.youtube.com/watch?v=jfKfPfyJRdk'),'https://www.youtube-nocookie.com/embed/jfKfPfyJRdk');
  assert.notEqual(storageKey(null),storageKey('guest'));
  assert.notEqual(storageKey('a/b'),storageKey('a_b'));
});

test('owner mutation is session-scoped and public reads omit private content',async()=>{
  const values=new Map();
  const store={get:async key=>values.get(key),setJSON:async(key,value)=>values.set(key,value),delete:async key=>values.delete(key)};
  const request=(method,target,id,input)=>profileRequest({method,target,user:id?{id}:null,store,read:async()=>input});
  const alice={...STARTERS.observatory, widgets:STARTERS.observatory.widgets.map((w,i)=>i===0?{...w,visibility:'private'}:w)};
  assert.equal((await request('PUT','mine',null,alice)).status,401);
  assert.equal((await request('PUT','Alice','Bob',alice)).status,404);
  assert.equal((await request('GET','Alice',null)).status,404);
  await request('PUT','mine','Alice',alice);
  assert.equal((await request('GET','Alice','Bob')).status,404);
  await request('PUT','mine','Alice',{...alice,visibility:'public'});
  const {body}=await request('GET','Alice','Bob');
  assert.equal(body.profile.widgets.some(w=>w.id==='about'),false);
  assert.equal((await request('GET','mine','Alice')).body.profile.widgets[0].id,'about');
  assert.equal((await request('DELETE','Alice','Bob')).status,404);
  assert.ok((await request('GET','Alice',null)).body.profile);
  await request('DELETE','mine','Alice');
  assert.equal((await request('GET','Alice',null)).status,404);
});

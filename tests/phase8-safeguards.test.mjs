import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createContext,runInContext} from 'node:vm';

const source=readFileSync(new URL('../public/src/app.js',import.meta.url),'utf8');
function extract(name) {
  const start=source.indexOf('  async function '+name+'(');
  assert.notEqual(start,-1);
  const end=source.indexOf('\n  }',start);
  return source.slice(start,end+4);
}
function deferred() {
  let resolve;
  const promise=new Promise(done=>{resolve=done;});
  return {promise,resolve};
}
const fixture=owner=>({currentSpaceId:'home',spaces:{home:{id:'home',owner,title:owner,objects:[{id:owner}]}},
  avatar:{name:owner},sparkMessages:[]});

test('late owner hydration cannot write into another account state',async()=>{
  const alice=deferred();
  const modal={classList:{contains:()=>true}};
  const context=createContext({
    document:{getElementById:()=>modal},state:fixture('guest'),currentUser:null,foundation:null,profiles:null,
    saveState(){},getActiveStorageKey:()=>context.currentUser.handle,
    loadState:owner=>fixture(owner),localStorage:{getItem:()=>null},
    portalStatus:{online:true},portal:{getSpace:()=>alice.promise},safeUserKey:id=>id,
    presets:{DEFAULT_AVATAR:{}},sceneController:{},nearbyInteractiveObject:null,
    syncLogicForCurrentSpace(){},refreshOnlineSpaces(){},refreshOnlineFeed(){},renderAll(){},
  });
  const apply=runInContext(extract('applySessionUser')+'\napplySessionUser',context);
  const pending=apply({id:'alice',handle:'Alice'});
  assert.equal(await apply({id:'bob',handle:'Bob'},{isNewSignup:true}),true);
  alice.resolve({space:{title:'Published Alice',objects:[{id:'Alice tree'}]}});
  assert.equal(await pending,false);
  assert.equal(context.state.spaces.home.title,'Bob');
  assert.equal(context.state.spaces.home.objects[0].id,'Bob');
});

test('late visits cannot cache into a new account or supersede a newer visit',async()=>{
  const first=deferred(), second=deferred();
  const context=createContext({
    state:fixture('Alice'),currentUser:{id:'alice'},visitRequestId:0,
    portalStatus:{online:true},portal:{getSpace:id=>id==='space-first'?first.promise:second.promise},
    safeUserKey:id=>id,sceneController:{},nearbyInteractiveObject:null,
    syncLogicForCurrentSpace(){},renderAll(){},showWorldToast(){},
  });
  const visit=runInContext(extract('visitSpaceById')+'\nvisitSpaceById',context);
  const initial=visit('space-first');
  const latest=visit('space-second');
  second.resolve({space:{title:'Second'}});
  await latest;
  assert.equal(context.state.currentSpaceId,'space-second');
  context.state=fixture('Bob');
  first.resolve({space:{title:'First'}});
  await initial;
  assert.equal(context.state.currentSpaceId,'home');
  assert.equal(context.state.spaces['space-first'],undefined);
});

test('late Spark results after account switch or space navigation never apply',async()=>{
  const result=deferred();
  const button={disabled:false,textContent:'Build'};
  let applied=0;
  const context=createContext({
    state:fixture('Alice'),getCurrentSpace:()=>context.state.spaces[context.state.currentSpaceId],
    document:{getElementById:()=>button},window:{CognifySpark:{askSpark:()=>result.promise},confirm:()=>true},
    aiConfig:{},isOwnerSpace:()=>true,applySparkActions:()=>applied++,
    renderSparkMessages(){},renderAll(){},
  });
  const sparkle=runInContext(extract('handleSparkPrompt')+'\nhandleSparkPrompt',context);
  const pending=sparkle('Empty the room');
  context.state=fixture('Bob');
  result.resolve({reply:'Cleared',actions:[{type:'clear_objects'}]});
  await pending;
  assert.equal(applied,0);
  assert.equal(context.state.sparkMessages.length,0);
  assert.equal(button.disabled,false);

  const next=deferred();
  context.window.CognifySpark.askSpark=()=>next.promise;
  const duringVisit=sparkle('Build');
  context.state.spaces.visit={id:'visit'};
  context.state.currentSpaceId='visit';
  next.resolve({reply:'Built',actions:[{type:'add_object'}]});
  await duringVisit;
  assert.equal(applied,0);
  assert.equal(button.disabled,false);
});

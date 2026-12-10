import {test} from 'node:test';
import assert from 'node:assert/strict';
import {artifact,LIMITS} from '../public/src/phase10a/contract.mjs';
import {emptyBlueprint,sizeAt} from '../public/src/phase10b/editor-vendor/voxel/blueprint.js';
import {compileCandidate} from '../public/src/phase10b/editor-compile.mjs';
import {readBlueprint,sculpt} from '../public/src/phase10b/editor-model.mjs';

test('manual construction, carve and paint edit validated editable geometry',async()=>{
  const empty=emptyBlueprint('Bench');
  const block=sculpt(empty,'add',[4,4,4],{color:'#445566'});
  assert.throws(()=>sculpt(block,'add',[0,0,0]),/overlap/i);
  const split=sculpt(block,'split',[4,4,4]);
  assert.equal(split.voxels.length,8);
  assert.deepEqual(sculpt(split,'merge',[4,4,4]),block);
  const carved=sculpt(block,'carve',[4,4,4],{level:3});
  assert.equal(carved.voxels.reduce((sum,v)=>sum+sizeAt(v.level)**3,0),8**3-1);
  assert.equal(carved.voxels.length,21);
  const grouped=sculpt(carved,'group',[2,2,2],{component:'seat'});
  const painted=sculpt(grouped,'paint',[2,2,2],{color:'#947344',material:'emissive'});
  const source=JSON.stringify(painted);
  assert.deepEqual(readBlueprint(source),painted);
  const {compiled,hollow,metrics}=await compileCandidate(source);
  assert.equal(metrics.retainedVoxels,0);
  assert.deepEqual(artifact('compiled',compiled).value.components,['seat']);
  assert.ok(artifact('compiled',compiled).value.parts.some(part=>part.styles.some(style=>style.preset==='emissive')));
  assert.ok(artifact('hollow',hollow).value.voxels.length);
});

test('stable aliases retain movable components and attachment anchors through targeted paint revisions',async()=>{
  const empty=emptyBlueprint('Door study');
  const door='Outer door';
  const source={...empty,components:['Frame',door],anchors:[{id:'Outer handle',component:door,at:[4,4,4]}],
    behaviorRefs:['hinge'],metadata:{compilation:{movable:{[door]:{axis:'y',pivot:[0,0,0],angle:1}}}},
    voxels:[
      {at:[0,0,0],level:0,color:'#445566',material:'matte',component:door},
      {at:[8,0,0],level:0,color:'#778899',material:'matte',component:'Frame'},
    ]};
  const next=sculpt(source,'paint',[0,0,0],{color:'#947344'});
  const [oldRuntime,newRuntime]=await Promise.all([source,next].map(async value=>
    artifact('compiled',(await compileCandidate(JSON.stringify(value))).compiled).value));
  assert.deepEqual(newRuntime.components,oldRuntime.components);
  assert.deepEqual(newRuntime.anchors,oldRuntime.anchors);
  assert.deepEqual(newRuntime.collision,oldRuntime.collision);
  assert.deepEqual(newRuntime.parts.map(({id,motion})=>({id,motion})),oldRuntime.parts.map(({id,motion})=>({id,motion})));
  assert.deepEqual(next.behaviorRefs,source.behaviorRefs);
  assert.notEqual(newRuntime.parts[0].styles[0].color,oldRuntime.parts[0].styles[0].color);
});

test('constructor and compiler reject bad coordinates and untrusted or over-budget source',async()=>{
  const empty=emptyBlueprint('Bench');
  assert.throws(()=>sculpt(empty,'add',[-1,0,0]),/inside/);
  assert.throws(()=>sculpt(empty,'remove',[0,0,0]),/filled/);
  await assert.rejects(()=>compileCandidate(JSON.stringify(empty)),/at least one/);
  await assert.rejects(()=>compileCandidate(JSON.stringify({...empty,voxels:Array(LIMITS.leaves+1).fill(null)})),/editable/);
  await assert.rejects(()=>compileCandidate('{"constructor":{}}'),/Unsafe/);
});

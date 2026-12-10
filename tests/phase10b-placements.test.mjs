import assert from 'node:assert/strict';
import test from 'node:test';
import {manipulate,newPlacement,sameComposition,validateScene} from '../public/src/phase10b/placements.mjs';

const chair={asset:'chair',id:'fixture',sourceLeaves:612};
const start=()=>newPlacement('private-alpha',chair,[],'initial');

test('placing and duplicating preserves independent transforms and typed state',()=>{
  const original=start();
  original.state.switch=true;
  const pair=manipulate([original],original.id,'duplicate','copy');
  assert.deepEqual(pair.map(row=>[row.asset,row.revision]),[['chair','fixture'],['chair','fixture']]);
  pair[1].state.switch=false;
  assert.equal(original.state.switch,true);
  const moved=manipulate(pair,'copy','right');
  assert.equal(moved[0],original);
  assert.ok(moved[1].position[0]>pair[1].position[0]);
  assert.ok(sameComposition(pair,moved));
  assert.equal(sameComposition(moved,manipulate(moved,'copy','remove')),false);
  assert.throws(()=>manipulate([original,{...pair[1],attachment:{parent:'initial',anchor:'hinge'}}],'initial','remove'),/attached/);
});

test('keeps the Commons leaf budget fixed',()=>{
  const rows=Array.from({length:39},(_,i)=>newPlacement('private-alpha',chair,[],String(i)));
  assert.equal(validateScene(rows,()=>chair),23868);
  assert.throws(()=>validateScene([...rows,start()],()=>chair),/out of construction space/);
});

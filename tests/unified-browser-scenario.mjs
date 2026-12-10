import assert from 'node:assert/strict';

export async function runUnified({call,evaluate,open}) {
  const query = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
  const click = selector => evaluate(query(selector) + '.click()');
  const workspace = 'dialog.unified-workspace';
  const action = name => workspace + ' [data-action="' + name + '"]';
  const draft = 'JSON.parse(localStorage.getItem("cognify-unified:v1:guest"))';
  async function wait(condition) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await evaluate(condition)) return;
      await new Promise(resolve => setTimeout(resolve,100));
    }
    throw new Error(condition + ' · ' + await evaluate(query(workspace + ' [data-status]') + '?.textContent'));
  }
  await open('/?unified=1');
  await wait(query(workspace));
  await click('#btn-open-crafter');
  await click(action('sample'));
  await wait(draft + '?.rows.length===1 && !' + query(action('edit')) + '.disabled');
  const before = await evaluate(draft);
  await click(action('right'));
  await wait(draft + '?.rows[0].generation===1');
  await click(action('undo'));
  await wait(draft + '?.rows[0].generation===0');
  await click(action('edit'));
  const editor = 'dialog.cognify-asset-editor';
  await wait(query(editor));
  const set = (name,value) => evaluate(query(editor+' [data-field="'+name+'"]') + '.value=' + JSON.stringify(value));
  const source = JSON.parse(before.assets[0].source);
  for (const [axis,coordinate] of source.voxels[0].at.entries()) await set('xyz'[axis],coordinate);
  await click(editor + ' [data-tool="remove"]');
  const second = source.voxels.find(voxel=>voxel.component && voxel!==source.voxels[0]);
  for (const [axis,coordinate] of second.at.entries()) await set('xyz'[axis],coordinate);
  await set('pattern','fabric');
  await click(editor + ' [data-native="surface"]');
  await click(editor + ' [data-action="save"]');
  await wait(draft + '?.assets.length===2');
  const after = await evaluate(draft);
  assert.equal(after.rows[0].id,before.rows[0].id);
  assert.equal(after.assets[1].descriptor.parent,before.assets[0].descriptor.id);
  assert.equal(after.assets[1].descriptor.sourceLeaves,before.assets[0].descriptor.sourceLeaves-1);
  assert.equal(Object.hasOwn(JSON.parse(after.assets[1].compiled),'voxels'),false);
  assert.equal(JSON.parse(after.assets[1].source).appearance.components[second.component].pattern,'fabric');
  await open('/?unified=1');
  await wait(query(workspace));
  await click('#btn-open-crafter');
  await wait(query(workspace+' [data-rows]')+'.options.length===2');
  await evaluate(query(workspace+' [data-rows]')+'.selectedIndex=1;'+query(workspace+' [data-rows]')+'.dispatchEvent(new Event("change"))');
  await click(action('restore'));
  await wait(draft + '?.rows[0].revision===' + JSON.stringify(before.rows[0].revision));
  await click(action('reuse'));
  await wait(draft + '?.rows.length===2');
  const reused = await evaluate(draft);
  assert.notEqual(reused.rows[0].id,reused.rows[1].id);
  assert.equal(reused.rows[0].asset,reused.rows[1].asset);
  await click(action('remove'));
  await wait(draft + '?.rows.length===1');
  await click(action('close'));
  await click('#btn-mode-feed');
  await click('#btn-mode-world');
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await click('#btn-open-crafter');
  assert.equal(await evaluate(query(workspace)+'.open'),true);
  assert.equal(await evaluate(query(workspace)+'.scrollWidth <= '+query(workspace)+'.clientWidth+1'),true);
  await click(action('close'));
  async function signup(name) {
    await click('#btn-open-account');
    await click('#btn-auth-tab-signup');
    for (const [field,value] of [['handle',name],['email',name+'@example.test'],['password','fixture-password']]) {
      await evaluate(query('#auth-'+field)+'.value='+JSON.stringify(value));
    }
    await click('#btn-auth-submit');
  }
  await signup('Alice');
  await wait('localStorage.getItem("cognify_demo_v1_u_fixture-1") !== null || '+query('#btn-logout-account')+'.offsetParent!==null');
  await click('#btn-open-crafter');
  await wait(query(workspace+' [data-rows]')+'.options.length===1');
  await click(action('sample'));
  await wait('localStorage.getItem("cognify-unified:v1:owner:fixture-1") !== null');
  await click(action('close'));
  await click('#btn-open-account');
  await click('#btn-logout-account');
  await wait(query('#world-toast')+'.textContent.includes("Logged out cleanly")');
  await signup('Bob');
  await wait('localStorage.getItem("cognify_demo_v1_u_fixture-2") !== null');
  await click('#btn-open-crafter');
  await wait(query(workspace+' [data-rows]')+'.options.length===1');
  assert.equal(await evaluate('localStorage.getItem("cognify-unified:v1:owner:fixture-2")'),null);
  console.log('Unified browser: place, move, undo, sculpt, material, compile, refresh, restore, reuse, remove, Feed return, mobile layout, two fixture accounts.');
}

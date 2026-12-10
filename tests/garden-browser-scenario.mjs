import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

export async function runGarden({call,evaluate,open}) {
  const output=process.env.COGNIFY_GARDEN_EVIDENCE ?? '/tmp/cognify-garden';
  mkdirSync(output,{recursive:true});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    Object.defineProperty(window,'CognifyScene3D',{
      configurable:true,
      set(value){
        const create=value.createSceneController;
        value.createSceneController=(...args)=>(window.gardenTestController=create(...args));
        Object.defineProperty(window,'CognifyScene3D',{value,writable:true,configurable:true});
      }
    });`});
  const garden='/?unified=1&garden=1';
  const panel='.unified-workspace';
  const query=selector=>'document.querySelector('+JSON.stringify(selector)+')';
  const click=selector=>evaluate(query(selector)+'.click()');
  const action=name=>panel+' [data-action="'+name+'"]';
  const draft='JSON.parse(localStorage.getItem("cognify-unified:v1:guest:garden"))';
  const frames='window.gardenTestController?.fixture?.metrics().renderedFrames';
  async function wait(condition) {
    for(let i=0;i<120;i++){
      if(await evaluate(condition))return;
      await new Promise(done=>setTimeout(done,100));
    }
    throw Error(condition+' · '+await evaluate(query(panel+' [data-status]')+'?.textContent'));
  }
  async function snapshot(name,full=false) {
    const clip=await evaluate(`(()=>{const {x,y,width,height}=${query('#canvas-container canvas')}.getBoundingClientRect();return {x,y,width,height,scale:1}})()`);
    const {data}=await call('Page.captureScreenshot',{format:'png',...(full?{}:{clip})});
    writeFileSync(join(output,name+'.png'),Buffer.from(data,'base64'));
  }
  async function sample() {
    const result=await evaluate(`(async()=>{
      const gaps=[];let previous=await new Promise(requestAnimationFrame);
      for(let i=0;i<24;i++){const now=await new Promise(requestAnimationFrame);if(i>=4)gaps.push(now-previous);previous=now;}
      const sorted=gaps.slice().sort((a,b)=>a-b);
      return {fps:1000*gaps.length/gaps.reduce((a,b)=>a+b,0),
        median:sorted[Math.floor(sorted.length/2)],p95:sorted[Math.ceil(sorted.length*.95)-1],
        ...window.gardenTestController.fixture.metrics(),
        native:{...document.querySelector('.unified-workspace').dataset}};
    })()`);
    return result;
  }
  await call('Emulation.setDeviceMetricsOverride',{width:1360,height:900,deviceScaleFactor:1,mobile:false});
  await open('/?unified=1');
  await wait(frames+'>5');
  const baseline=await sample();
  await snapshot('01-before');
  await open(garden);
  await wait(query(panel)+'?.dataset.gardenPlacements==="10" && '+frames+'>5');
  const standard=await sample();
  assert.deepEqual(standard.position,baseline.position);
  assert.equal(await evaluate(draft),null);
  assert.equal(Number(standard.native.gardenLeaves),7946);
  await snapshot('02-after');
  await snapshot('03-integrated',true);

  await click('#btn-open-crafter');
  await click(action('new'));
  const editor='.cognify-asset-editor';
  await wait(query(editor)+'?.open');
  await evaluate(query(editor+' [data-field="name"]')+'.value="Brook stepping block"');
  await click(editor+' [data-tool="add"]');
  await click(editor+' [data-action="save"]');
  await wait(draft+'?.rows.length===11');
  assert.equal(await evaluate(draft+'.assets.at(-1).descriptor.sourceLeaves'),1);
  await open(garden);
  await wait(query(panel)+'?.dataset.gardenPlacements==="11"');
  await click('#btn-open-crafter');
  const list=panel+' [data-rows]';
  await evaluate(query(list)+'.selectedIndex=1;'+query(list)+'.dispatchEvent(new Event("change"))');
  await click(action('edit'));
  await wait(query(editor)+'?.open');
  assert.equal(await evaluate(query(editor+' [data-field="name"]')+'.value'),'Furnished garden house');
  await click(editor+' [data-action="close"]');
  await click('#btn-mode-feed');
  await wait('!'+query(panel)+'.dataset.gardenPlacements');
  await click('#btn-mode-world');
  await wait(query(panel)+'.dataset.gardenPlacements==="11"');
  assert.equal(await evaluate('localStorage.getItem("cognify-unified:v1:guest")'),null);

  await evaluate('localStorage.removeItem("cognify-unified:v1:guest:garden")');
  await open(garden+'&quality=economy');
  await wait(query(panel)+'?.dataset.gardenPlacements==="10" && '+frames+'>5');
  const economy=await sample();
  assert.deepEqual(economy.position,standard.position);
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await wait('window.innerWidth===390 && '+query('#canvas-container canvas')+'.style.touchAction==="none"');
  const touch = await evaluate(`(()=>{
    const canvas=${query('#canvas-container canvas')};
    for(let y=180;y<Math.min(innerHeight-70,580);y+=20) for(let x=150;x<innerWidth-60;x+=20){
      if([0,20,40].every(dx=>document.elementFromPoint(x+dx,y)===canvas))return {x,y};
    }
  })()`);
  assert.ok(touch,'A visible part of the canvas accepts touch input');
  const cameraBefore = await evaluate('window.gardenTestController.fixture.metrics().position');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});
  for(const dx of [12,26,40]) await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:touch.x+dx,y:touch.y}]});
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.notDeepEqual(await evaluate('window.gardenTestController.fixture.metrics().position'),cameraBefore);
  await snapshot('04-mobile-scene',true);
  await click('#btn-open-crafter');
  assert.equal(await evaluate(query(panel)+'.open'),true);
  assert.equal(await evaluate(query(panel)+'.scrollWidth <= '+query(panel)+'.clientWidth+1'),true);
  await snapshot('04-mobile',true);
  writeFileSync(join(output,'metrics.json'),JSON.stringify({baseline,standard,economy},null,2)+'\n');
  console.log(JSON.stringify({baseline,standard,economy},null,2));
}

import {createHistory,emptyBlueprint,LIMITS,sizeAt,occupancy,validate} from './editor-vendor/voxel/blueprint.js';
import {readBlueprint,sculpt} from './editor-model.mjs';

import {copyComponent, fillRegion, inRegion} from './editor-vendor/voxel/construction.js';
import {patchAppearance, PATTERNS, PRESETS} from './editor-vendor/voxel/appearance.js';

const assets=import.meta.url;
const authoringTools = `
  <details>
    <summary>Region and appearance</summary>
    <label>Other corner or copy destination
      <input data-field="region" value="0,0,0" aria-label="Grid coordinates as column, row, layer">
    </label>
    <div class="asset-editor-row">
      <button data-native="fill">Fill region</button><button data-native="paint">Paint region</button>
      <button data-native="copy">Copy selected component</button>
    </div>
    <div class="asset-editor-row">
      <label>Pattern <select data-field="pattern">${PATTERNS.map(pattern=>`<option>${pattern}</option>`).join('')}</select></label>
      <label>Surface finish <select data-field="preset">${PRESETS.map(preset=>`<option>${preset}</option>`).join('')}</select></label>
      <button data-native="surface">Style selected component</button><button data-native="palette">Replace selected swatch</button>
    </div>
  </details>`;
const controls=`
  <header><div><h2 id="asset-editor-title">Build an object</h2><p>Pick a square, then add, shape or paint a voxel.</p></div>
    <button type="button" data-action="close" aria-label="Close editor">✕</button></header>
  <label>Object name <input data-field="name" maxlength="80" required></label>
  <div class="asset-editor-workspace">
    <section aria-label="Construction layer">
      <canvas data-field="slice" width="320" height="320" tabindex="0" aria-label="Layer grid. Use arrow keys to move the selection."></canvas>
      <div class="asset-editor-row">
        <label>Column <input data-field="x" type="number" min="0" step="1"></label>
        <label>Row <input data-field="y" type="number" min="0" step="1"></label>
        <label>Layer <input data-field="z" type="number" min="0" step="1"></label>
      </div>
      <p data-field="selection"></p>
    </section>
    <section aria-label="Sculpting tools">
      <div class="asset-editor-row">
        <label>Brush size <select data-field="level"><option value="0">Large</option><option value="1">Medium</option><option value="2">Small</option><option value="3">Fine</option></select></label>
        <label>Color <input data-field="color" type="color" value="#829d85"></label>
        <label>Finish <select data-field="material"><option value="matte">Matte</option><option value="emissive">Glow</option></select></label>
      </div>
      <div class="asset-editor-row" aria-label="Sculpt">
        <button type="button" data-tool="add">Add</button><button type="button" data-tool="remove">Remove</button><button type="button" data-tool="carve">Carve</button>
        <button type="button" data-tool="split">Subdivide</button><button type="button" data-tool="merge">Merge</button><button type="button" data-tool="paint">Paint</button>
      </div>
      <details>
        <summary>Components and import</summary>
        <div class="asset-editor-row"><label>Component ID <input data-field="component" maxlength="80" list="asset-editor-components"></label>
          <datalist id="asset-editor-components"></datalist><button type="button" data-tool="group">Assign cell</button></div>
        <label>Open editable blueprint <input data-field="file" type="file" accept="application/json,.json"></label>
        <p>Opening a file replaces the editor draft. Undo restores the previous design.</p>
      </details>
      <div class="asset-editor-row"><button type="button" data-action="undo" disabled>Undo</button><button type="button" data-action="redo" disabled>Redo</button></div>
    </section>
  </div>
  <footer class="asset-editor-row"><p data-field="status" role="status" aria-live="polite"></p><button type="button" data-action="save">Save object</button></footer>
`;

export function openEditor({source,name,onSave,nativeTools=false}={}) {
  if(typeof onSave!=='function')throw Error('This editor needs a save destination.');
  const initial=source?readBlueprint(source):emptyBlueprint(name||'New object',[24,24,24],[2.4,2.4,2.4]);
  document.querySelector('dialog.cognify-asset-editor')?.dispatchEvent(new Event('asset-editor-dismiss'));
  if(!document.querySelector('link[data-asset-editor-styles]')){
    const link=document.createElement('link');
    link.rel='stylesheet';
    link.href=new URL('./editor.css',assets).href;
    link.dataset.assetEditorStyles='';
    document.head.append(link);
  }

  const dialog=document.createElement('dialog');
  dialog.className='cognify-asset-editor';
  dialog.setAttribute('aria-labelledby','asset-editor-title');
  dialog.innerHTML=controls;
  if(nativeTools) dialog.querySelector('[aria-label="Sculpting tools"]').insertAdjacentHTML('beforeend',authoringTools);
  const field=key=>dialog.querySelector(`[data-field="${key}"]`);
  const action=key=>dialog.querySelector(`[data-action="${key}"]`);
  const status=message=>{field('status').textContent=message;};
  const axes=['x','y','z'];
  const inputPoint=()=>axes.map(axis=>field(axis).valueAsNumber);
  const history=createHistory(initial,16);
  const controller=new AbortController();
  const surface=field('slice');
  const ctx=surface.getContext('2d');
  let busy=false;
  let worker=null;
  let timeout;
  let fileSequence=0;

  function selectPosition([x,y,z]){
    for(const [i,n] of [x,y,z].entries()){
      const input=field(axes[i]);
      input.max=history.value.grid[i]-1;
      input.value=Math.min(Number(input.max),Math.max(0,Number.isFinite(n)?n:0));
    }
  }

  function redraw(){
    const blueprint=history.value;
    const selected=inputPoint();
    selectPosition(selected);
    const [x,y,layer]=inputPoint(),[w,h]=blueprint.grid;
    const sx=surface.width/w,sy=surface.height/h;
    ctx.fillStyle='#e3eadc';
    ctx.fillRect(0,0,surface.width,surface.height);
    let occupied;
    for(const voxel of blueprint.voxels){
      const [vx,vy,z]=voxel.at, size=sizeAt(voxel.level);
      if(layer<z||layer>=z+size)continue;
      ctx.fillStyle=voxel.color;
      ctx.fillRect(vx*sx,(h-vy-size)*sy,size*sx,size*sy);
      if(x>=vx&&x<vx+size&&y>=vy&&y<vy+size)occupied=voxel;
    }
    ctx.strokeStyle='rgba(33,52,43,.24)';
    ctx.lineWidth=.6;
    ctx.beginPath();
    for(let i=1;i<w;i++){ctx.moveTo(i*sx,0);ctx.lineTo(i*sx,surface.height);}
    for(let i=1;i<h;i++){ctx.moveTo(0,i*sy);ctx.lineTo(surface.width,i*sy);}
    ctx.stroke();
    ctx.strokeStyle='#fff7d1';ctx.lineWidth=3;
    ctx.strokeRect(x*sx,(h-y-1)*sy,sx,sy);
    ctx.strokeStyle='#223d32';ctx.lineWidth=1;
    ctx.strokeRect(x*sx,(h-y-1)*sy,sx,sy);
    field('selection').textContent=(occupied?`Filled · ${occupied.component||'Body'}`:'Empty square')+
      ` · ${blueprint.voxels.length} of ${LIMITS.leaves} voxels`;
    dialog.querySelector('datalist').replaceChildren(...blueprint.components.map(id=>new Option(id,id)));
    action('undo').disabled=busy||!history.canUndo;
    action('redo').disabled=busy||!history.canRedo;
    action('save').disabled=busy||!blueprint.voxels.length;
    field('file').disabled=busy;
    field('name').disabled=busy;
    for(const button of dialog.querySelectorAll('[data-tool]'))button.disabled=busy;
  }

  function close(){
    if(controller.signal.aborted)return;
    controller.abort();
    clearTimeout(timeout);
    worker?.terminate();
    dialog.close();
    dialog.remove();
  }
  function save(){
    if(busy||controller.signal.aborted)return;
    const title=field('name').value.trim();
    if(!title){status('Enter an object name.');field('name').focus();return;}
    fileSequence++;
    const raw=JSON.stringify({...history.value,name:title});
    busy=true;
    redraw();
    status('Preparing the object…');
    try { worker=new Worker(new URL('./editor-worker.mjs',assets),{type:'module'}); }
    catch(error){finish(error);return;}
    function finish(error){
      clearTimeout(timeout);
      worker?.terminate();
      worker=null;
      if(controller.signal.aborted)return;
      busy=false;redraw();status(error.message||String(error));
    }
    timeout=setTimeout(()=>finish(Error('Preparation timed out. Try simplifying the object.')),8000);
    worker.onerror=()=>finish(Error('The object preparation worker stopped.'));
    worker.onmessage=async ({data})=>{
      clearTimeout(timeout);
      worker?.terminate();
      worker=null;
      if(controller.signal.aborted)return;
      if(data.error){finish(Error(data.error));return;}
      try {
        await onSave({...data.candidate,name:title},{signal:controller.signal});
        close();
      } catch(error) {finish(error);}
    };
    worker.postMessage(raw);
  }

  action('close').onclick=close;
  action('save').onclick=save;
  function travel(direction){
    fileSequence++;
    const prior=history.value.name;
    history[direction]();
    if(prior!==history.value.name)field('name').value=history.value.name;
    redraw();status(direction==='undo'?'Edit undone.':'Edit redone.');
  }
  action('undo').onclick=()=>travel('undo');
  action('redo').onclick=()=>travel('redo');
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('asset-editor-dismiss',close);
  for(const axis of axes)field(axis).onchange=redraw;
  surface.onclick=event=>{
    const {left,top,width,height}=surface.getBoundingClientRect();
    const [w,h]=history.value.grid;
    selectPosition([Math.floor((event.clientX-left)/width*w),h-1-Math.floor((event.clientY-top)/height*h),inputPoint()[2]]);
    redraw();
  };
  surface.onkeydown=event=>{
    const adjustments={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,-1],ArrowUp:[0,1]};
    if(!Object.hasOwn(adjustments,event.key))return;
    event.preventDefault();
    const [x,y,z]=inputPoint(),[dx,dy]=adjustments[event.key];
    selectPosition([x+dx,y+dy,z]);
    redraw();
  };
  for(const button of dialog.querySelectorAll('[data-tool]'))button.onclick=()=>{
    if(busy)return;
    fileSequence++;
    const rawComponent=field('component').value.trim();
    const tool=button.dataset.tool;
    try{
      history.commit(sculpt(history.value,tool,inputPoint(),{
        color:field('color').value,material:field('material').value,level:Number(field('level').value),
        component:tool==='group'?rawComponent:history.value.components.includes(rawComponent)?rawComponent:null,
      }));
      redraw();status('Object updated.');
    }catch(error){status(error.message);}
  };
  for (const button of dialog.querySelectorAll('[data-native]')) button.onclick=()=>{
    if(busy)return;
    fileSequence++;
    const blueprint=history.value, point=inputPoint(), tool=button.dataset.native;
    const level=Number(field('level').value), color=field('color').value, material=field('material').value;
    try {
      const region=field('region').value.split(',').map(value=>value.trim()==='' ? NaN : Number(value));
      if(['copy','paint','fill'].includes(tool) &&
        (region.length!==3 || !region.every((coordinate,axis)=>Number.isInteger(coordinate) && coordinate>=0 && coordinate<blueprint.grid[axis])))
        throw Error('Enter three coordinates inside the grid.');
      const leaf=blueprint.voxels[occupancy(blueprint).at(...point)-1];
      let next;
      if(tool==='fill') next=fillRegion(blueprint,point,region,{level,color,material,painted:true});
      if(tool==='paint') next=validate({...blueprint,voxels:blueprint.voxels.map(voxel=>
        inRegion(voxel,point,region) ? {...voxel,color,material,painted:true} : voxel)});
      if(tool==='copy') next=copyComponent(blueprint,leaf?.component,region);
      if(tool==='surface') {
        if(!leaf?.component)throw Error('Pick a cell that belongs to a component.');
        next=patchAppearance(blueprint,'component',{color,pattern:field('pattern').value,preset:field('preset').value},leaf.component);
      }
      if(tool==='palette') {
        if(!leaf)throw Error('Pick a painted cell.');
        next=patchAppearance(blueprint,'palette',color,leaf.color);
      }
      history.commit(next);
      redraw();status('Object updated.');
    } catch(error) {status(error.message);}
  };
  field('file').onchange=async event=>{
    const file=event.currentTarget.files[0];
    event.currentTarget.value='';
    if(!file||busy)return;
    const sequence=++fileSequence;
    try{
      if(file.size>LIMITS.inputBytes)throw Error('Blueprint file is too large.');
      const next=readBlueprint(await file.text());
      if(sequence!==fileSequence||controller.signal.aborted||busy)return;
      history.commit(next);
      field('name').value=next.name;
      redraw();status('Blueprint opened.');
    }catch(error){if(sequence===fileSequence&&!controller.signal.aborted)status(error.message);}
  };
  field('name').value=(name||initial.name).slice(0,80);
  selectPosition([Math.floor(initial.grid[0]/2),0,Math.floor(initial.grid[2]/2)]);
  document.body.append(dialog);
  dialog.showModal();
  redraw();
  return {close};
}

import {decode} from './editor-vendor/voxel/blueprint.js';
import {compile} from './editor-vendor/phase7b/compiler.js';
import {artifact,id,requireValue} from '../phase10a/contract.mjs';

async function runtimeId(value) {
  if (id(value)) return value;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return 'name-' + Array.from(new Uint8Array(hash).slice(0,16), byte => byte.toString(16).padStart(2,'0')).join('');
}

// Phase 9's candidate projection, shared by the browser Worker and staging server.
export async function compileCandidate(raw,{sourceRef='candidate-source',revisionId='candidate'}={}) {
  artifact('source',raw);
  const source=decode(raw);
  requireValue(source.voxels.length>0,'Add at least one voxel before saving.');
  const cells=source.grid.reduce((volume,axis)=>volume*axis,1);
  const moving=Object.keys(source.metadata.compilation?.movable??{}).length;
  requireValue(moving<=16&&cells*(moving+2)<=16_777_216,'Compilation scratch budget exceeded','budget');
  const {hollow,asset}=compile(raw,sourceRef,revisionId);
  const aliases=new Map(await Promise.all(asset.components.map(async name=>[name,await runtimeId(name)])));
  const partId=name=>name==='@body'?name:aliases.get(name);
  const runtime={
    v:1,family:'micro-voxel',grid:asset.grid, dimensions:asset.dimensions,orientation:asset.orientation,
    sourceLeaves:asset.originalLeaves,components:asset.components.map(name=>aliases.get(name)),
    parents:Object.fromEntries(Object.entries(asset.parents).map(([child,parent])=>
      [aliases.get(child),parent===null?null:aliases.get(parent)])),
    anchors:await Promise.all(asset.anchors.map(async anchor=>{
      requireValue(typeof anchor?.id==='string'&&anchor.id.length>0&&anchor.id.length<=80,'Invalid authored anchor ID');
      requireValue(anchor.component==null||aliases.has(anchor.component),'Invalid authored anchor component');
      return {id:await runtimeId(anchor.id),component:anchor.component==null?null:aliases.get(anchor.component),at:anchor.at};
    })),
    parts:asset.parts.map(part=>({...part,id:partId(part.id)})),
    collision:{kind:'part-aabb',interactiveParts:asset.collision.interactiveParts.map(partId)},
  };
  const compiled=JSON.stringify(runtime);
  const {metrics}=artifact('compiled',compiled);
  return {source:raw,hollow:JSON.stringify(hollow),compiled,metrics};
}

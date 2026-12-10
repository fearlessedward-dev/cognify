import {LIMITS,edit,occupancy,sizeAt,subdivisions,validate} from './editor-vendor/voxel/blueprint.js';
import {snapPoint} from './editor-vendor/voxel/construction.js';
import {artifact,id} from '../phase10a/contract.mjs';

export function readBlueprint(raw) {
  return validate(artifact('source',raw).value);
}

export function sculpt(blueprint,tool,point,{level=0,color='#829d85',material='matte',component=null}={}) {
  if(!Array.isArray(point)||point.length!==3||!point.every((n,i)=>Number.isInteger(n)&&n>=0&&n<blueprint.grid[i]))
    throw Error('Select a cell inside the grid.');
  if(!Number.isInteger(level)||level<0||level>LIMITS.depth)throw Error('Select a valid brush size.');
  const index=occupancy(blueprint).at(...point)-1;
  if(tool==='add')return edit(blueprint,'add',index,{at:snapPoint(point,level),level,color,material,component,painted:true});
  if(index<0)throw Error('Select a filled cell.');
  if(tool==='group') {
    if(!blueprint.components.includes(component)&&(!id(component)||component==='@body'))throw Error('Enter an ID using letters, numbers, hyphens or underscores.');
    const components=blueprint.components.includes(component)?blueprint.components:[...blueprint.components,component];
    if(components.length>128)throw Error('Component limit reached.');
    return edit({...blueprint,components},'paint',index,{component});
  }
  if(tool==='carve'){
    const voxel=blueprint.voxels[index],retained=[];
    // Refine only the selected path. Sibling cells retain their paint and identity.
    function removeAt(leaf){
      if(leaf.level>=level)return;
      for(const child of subdivisions(leaf)){
        const size=sizeAt(child.level);
        if(child.at.every((n,i)=>point[i]>=n&&point[i]<n+size))removeAt(child);
        else retained.push(child);
      }
    }
    removeAt(voxel);
    const voxels=blueprint.voxels.slice();
    voxels.splice(index,1,...retained);
    return validate({...blueprint,voxels});
  }
  if(tool==='paint')return edit(blueprint,'paint',index,{color,material,painted:true});
  if(['remove','split','merge'].includes(tool))return edit(blueprint,tool,index);
  throw Error('Unknown editing tool.');
}

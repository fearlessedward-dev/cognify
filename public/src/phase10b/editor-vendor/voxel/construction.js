import {LIMITS, sizeAt, validate} from './blueprint.js';

function bounds(a,b) {
  return {lo:a.map((n,i)=>Math.min(n,b[i])),hi:a.map((n,i)=>Math.max(n,b[i])+1)};
}

export function inRegion(voxel, a, b) {
  const {lo,hi}=bounds(a,b);
  const size=sizeAt(voxel.level);
  return voxel.at.every((n,i)=>n<hi[i] && n+size>lo[i]);
}

export const snapPoint = (at, level) => at.map(n=>Math.floor(n/sizeAt(level))*sizeAt(level));

export function addVoxels(blueprint, additions, mirror) {
  const voxels=blueprint.voxels.slice();
  for (const leaf of additions) {
    voxels.push(leaf);
    if (!mirror) continue;
    const x=blueprint.grid[0]-leaf.at[0]-sizeAt(leaf.level);
    if (x!==leaf.at[0]) voxels.push({...leaf,at:[x,...leaf.at.slice(1)]});
  }
  return validate({...blueprint,voxels});
}

export function fillRegion(blueprint,a,b,brush) {
  const lo=snapPoint(bounds(a,b).lo,brush.level);
  const hi=snapPoint(bounds(a,b).hi.map(n=>n-1),brush.level);
  const size=sizeAt(brush.level);
  const count=lo.reduce((total,n,i)=>total*((hi[i]-n)/size+1),1);
  if (!Number.isSafeInteger(count) || count+blueprint.voxels.length>LIMITS.leaves) throw Error('Fill exceeds the object budget.');
  const additions=[];
  for(let z=lo[2];z<=hi[2];z+=size) for(let y=lo[1];y<=hi[1];y+=size) for(let x=lo[0];x<=hi[0];x+=size) {
    additions.push({...brush,at:[x,y,z]});
  }
  return addVoxels(blueprint,additions,false);
}

export function replaceColor(blueprint,source,color) {
  return validate({...blueprint,voxels:blueprint.voxels.map(v=>v.color.toLowerCase()===source.toLowerCase()?{...v,color}:v)});
}

export function groupSelection(blueprint,a,b,name) {
  if (!name || name.length>80) throw Error('Enter a component name.');
  if (!blueprint.voxels.some(v=>inRegion(v,a,b))) throw Error('The region contains no voxels.');
  const components=blueprint.components.includes(name)?blueprint.components:[...blueprint.components,name];
  const voxels=blueprint.voxels.map(v=>inRegion(v,a,b)?{...v,component:name}:v);
  return validate({...blueprint,components,voxels});
}

export function copyComponent(blueprint,name,at) {
  const parts=blueprint.voxels.filter(v=>v.component===name);
  if (!parts.length) throw Error('Select a voxel that belongs to a component.');
  const start=parts.reduce((min,v)=>min.map((n,i)=>Math.min(n,v.at[i])),blueprint.grid);
  let index=1;
  let component;
  do {component=name.slice(0,65)+' copy '+index++;} while(blueprint.components.includes(component));
  const copy=parts.map(v=>({...v,component,at:v.at.map((n,i)=>n-start[i]+at[i])}));
  return addVoxels({...blueprint,components:[...blueprint.components,component]},copy,false);
}

import {decode, occupancy, sizeAt} from '../voxel/blueprint.js';
import {styleFor, surfacePartition} from '../voxel/appearance.js';
import {buildMesh} from '../voxel/mesh.js';

const root = '@body';
const directions = [[-1,0,0],[1,0,0],[0,-1,0],[0,1,0],[0,0,-1],[0,0,1]];

function traverse(grid, visit) {
  for (let z=0; z<grid[2]; z++) for (let y=0; y<grid[1]; y++) {
    for (let x=0; x<grid[0]; x++) visit(x,y,z);
  }
}

// Treat all movable geometry as potentially absent. Six-connected air cannot
// enter a sealed chamber through a diagonal corner.
function exterior(grid, blocks) {
  const [w,h,d] = grid;
  const seen = new Uint8Array(w*h*d);
  const queue = new Uint32Array(seen.length);
  let head=0, tail=0;
  const inside = (x,y,z) => x>=0 && y>=0 && z>=0 && x<w && y<h && z<d;
  function push(x,y,z) {
    if (!inside(x,y,z)) return;
    const index=x+w*(y+h*z);
    if (seen[index] || blocks(x,y,z)) return;
    seen[index]=1;
    queue[tail++]=index;
  }
  traverse(grid,(x,y,z)=>{
    if (!x || !y || !z || x===w-1 || y===h-1 || z===d-1) push(x,y,z);
  });
  while (head<tail) {
    const index=queue[head++];
    const x=index%w, y=Math.floor(index/w)%h, z=Math.floor(index/(w*h));
    for (const [a,b,c] of directions) push(x+a,y+b,z+c);
  }
  return (x,y,z) => !inside(x,y,z) || Boolean(seen[x+w*(y+h*z)]);
}

function settings(blueprint) {
  const {movable={}, preserve=[], structural=false, vehicle=false}=blueprint.metadata.compilation ?? {};
  const ids=new Set(blueprint.components);
  const vec=(value)=>Array.isArray(value) && value.length===3 && value.every(Number.isFinite);
  if (ids.has(root) || !movable || typeof movable!=='object' || Array.isArray(movable) ||
      !Array.isArray(preserve) || preserve.some(id=>!ids.has(id)) ||
      typeof structural!=='boolean' || typeof vehicle!=='boolean' ||
      Object.entries(movable).some(([id, motion])=>!ids.has(id) || !motion ||
        !['x','y','z'].includes(motion.axis) || !vec(motion.pivot) ||
        motion.pivot.some(value=>value<-.5 || value>1) || !Number.isFinite(motion.angle) ||
        Math.abs(motion.angle)>Math.PI)) throw Error('Invalid compilation preservation or motion settings.');
  const inlet=blueprint.anchors.find(anchor=>anchor?.id==='fuel-inlet');
  const inletValid=inlet?.component==='inlet' && vec(inlet.at) &&
    inlet.at.every((value,axis)=>value>=0 && value<=blueprint.grid[axis]);
  if (vehicle && (!['hood','engine','tank','inlet','dashboard'].every(id=>
    blueprint.voxels.some(leaf=>leaf.component===id)) || !Object.hasOwn(movable,'hood') || !Object.hasOwn(movable,'engine') ||
    !inletValid)) throw Error('Vehicle requires hood motion, independent engine, tank, inlet anchor and dashboard.');
  const protectedIds=vehicle ? [...preserve,'engine','tank','inlet','dashboard'] : preserve;
  return {movable,preserve:new Set(protectedIds),structural,vehicle};
}

function groupFor(blueprint,movable,component) {
  let current=component;
  while (current!=null) {
    if (Object.hasOwn(movable,current)) return current;
    current=Object.hasOwn(blueprint.componentParents ?? {},current) ? blueprint.componentParents[current] : null;
  }
  return root;
}

function hollow(blueprint,config) {
  const {at}=occupancy(blueprint);
  const movable = blueprint.voxels.map(leaf=>groupFor(blueprint,config.movable,leaf.component)!==root);
  const exposed=exterior(blueprint.grid,(...p)=>{
    const index=at(...p);
    return index && !movable[index-1];
  });
  const voxels=blueprint.voxels.filter((leaf,index)=>{
    if (config.structural || movable[index] || config.preserve.has(leaf.component)) return true;
    const size=sizeAt(leaf.level);
    for (const [axis,sign] of [[0,-1],[0,1],[1,-1],[1,1],[2,-1],[2,1]]) {
      const sample=leaf.at.slice();
      const u=(axis+1)%3, v=(axis+2)%3;
      sample[axis]+=sign<0 ? -1 : size;
      for (let i=0;i<size;i++) for (let j=0;j<size;j++) {
        sample[u]=leaf.at[u]+i;
        sample[v]=leaf.at[v]+j;
        if (exposed(...sample)) return true;
      }
    }
    return false;
  });
  return {...blueprint,voxels};
}

const pack = array=>Array.from(array);
export function prepare(blueprint, mode='A', alreadyHollow=false) {
  const config=settings(blueprint);
  const source=mode==='A' || alreadyHollow ? blueprint : hollow(blueprint,config);
  const groups=new Map();
  for (const leaf of source.voxels) {
    const id=groupFor(source,config.movable,leaf.component);
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id).push(leaf);
  }
  // Static sections can share one greedy mesh even when authored as several components.
  const parts=[...groups].map(([id,voxels])=>{
    const section={...source,voxels};
    const partition=surfacePartition(section);
    const {at}=occupancy(section);
    const visible=mode==='A' || config.structural ? undefined : exterior(section.grid, at);
    const mesh=buildMesh(section,partition.indices,visible);
    const motion=Object.hasOwn(config.movable,id) ? config.movable[id] : null;
    return {
      id,motion,bounds:mesh.bounds,triangles:mesh.triangles,
      styles:partition.representatives.map(leaf=>styleFor(section,leaf)),
      batches:mesh.batches.map(batch=>({
        positions:pack(batch.positions),
        normals:pack(batch.normals),
        slots:pack(batch.colors),
        indices:pack(batch.indices),
      })),
    };
  });
  return {source,asset:{
    family:'micro-voxel',schemaVersion:1,name:blueprint.name,dimensions:[...blueprint.dimensions],
    orientation:[...blueprint.orientation],grid:[...blueprint.grid],parts,
    components:[...blueprint.components],parents:structuredClone(blueprint.componentParents ?? {}),
    anchors:structuredClone(blueprint.anchors),behaviorRefs:structuredClone(blueprint.behaviorRefs),
    collision:{kind:'part-aabb',interactiveParts:parts.filter(part=>part.bounds).map(part=>part.id)},
    functional:config.vehicle ? {kind:'fuel-demo',capacity:60,burnPerSecond:0.8} : null,
    originalLeaves:blueprint.voxels.length,
  }};
}

export function compile(sourceText, sourceRef, revisionId) {
  if (!sourceRef || !revisionId) throw Error('A source reference and revision are required.');
  const blueprint=decode(sourceText);
  const {source,asset}=prepare(blueprint,'B');
  return {hollow:source,asset:{...asset,sourceRef,revisionId}};
}

export function initialFuel(asset) {
  return {fuel:asset.functional ? asset.functional.capacity/3 : 0,hood:false,running:false};
}

export function fuelEvent(asset,state,event,seconds=0) {
  const spec=asset.functional;
  if (!spec) return state;
  const savedFuel=Number.isFinite(state?.fuel) ? state.fuel : spec.capacity/3;
  const next={fuel:Math.max(0,Math.min(spec.capacity,savedFuel)),hood:state?.hood===true,running:state?.running===true};
  switch (event) {
    case 'hood': next.hood=!next.hood; break;
    case 'ignition': next.running=!next.running && next.fuel>0; break;
    case 'refuel': if (!next.running) next.fuel=Math.min(spec.capacity,next.fuel+10); break;
    case 'tick':
      if (next.running) next.fuel=Math.max(0,next.fuel-spec.burnPerSecond*Math.min(1,Math.max(0,Number.isFinite(seconds)?seconds:0)));
      break;
  }
  if (next.fuel===0) next.running=false;
  return next;
}

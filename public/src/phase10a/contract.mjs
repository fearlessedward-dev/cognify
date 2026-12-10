export const VERSION=1;
export const LIMITS=Object.freeze({
  source:1_000_000,hollow:1_000_000,compiled:4_000_000,legacy:240_000,manifest:240_000,
  leaves:4096,scene:24000,placements:120,components:128,hierarchy:12,vertices:65000,triangles:65000,
  commands:8,resources:32,ports:64,textures:16,textureBytes:4_000_000,
});
export class Fault extends Error {
  constructor(code,message) { super(message); this.code=code; }
}
export function requireValue(condition,message,code='invalid') {
  if(!condition) throw new Fault(code,message);
}
const encoder=new TextEncoder();
export const bytes=text=>encoder.encode(text).byteLength;
const idPattern=/^[A-Za-z0-9_@][A-Za-z0-9_.:@-]{0,79}$/;
export const id=value=>typeof value==='string' && idPattern.test(value) &&
  !['__proto__','constructor','prototype'].includes(value);
const finite=(value,max=1e6)=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=max;
const vector=(value,count,max)=>Array.isArray(value)&&value.length===count&&value.every(x=>finite(x,max));
const record=value=>value!==null && typeof value==='object' && !Array.isArray(value) &&
  (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
const text=(value,max)=>typeof value==='string'&&value.length<=max;
const only=(value,keys)=>record(value)&&Object.keys(value).every(key=>keys.includes(key));
const own=(object,key)=>Object.hasOwn(object,key);
const version=value=>requireValue(value?.v===VERSION,'Unsupported contract version','unsupported');
const list=(value,limit)=>Array.isArray(value)&&value.length<=limit;
const roleKinds=['source','hollow','compiled','legacy'];

export function json(raw,limit) {
  requireValue(typeof raw==='string'&&raw.length<=limit&&bytes(raw)<=limit,'Encoded input exceeds budget','budget');
  let result;
  try {result=JSON.parse(raw);} catch {throw new Fault('invalid','Malformed JSON');}
  const pending=[[result,0]];
  let visited=0;
  while(pending.length) {
    const [entry,depth]=pending.pop();
    requireValue(depth<=32 && ++visited<=650000,'JSON complexity exceeds budget','budget');
    if(typeof entry==='number') requireValue(Number.isFinite(entry),'Non-finite value');
    if(Array.isArray(entry)) {
      requireValue(entry.length+pending.length+visited<=650000,'JSON width exceeds budget','budget');
      for(const child of entry) pending.push([child,depth+1]);
    } else if(entry!==null && typeof entry==='object') {
      const keys=Object.keys(entry);
      requireValue(keys.length+pending.length+visited<=650000,'JSON width exceeds budget','budget');
      for(const key of keys) {
        requireValue(!['__proto__','prototype','constructor'].includes(key),'Unsafe object key');
        pending.push([entry[key],depth+1]);
      }
    }
  }
  return result;
}
export function encoded(value,limit) {
  let wire;
  try {wire=JSON.stringify(value);} catch {throw new Fault('invalid','Value is not serializable');}
  return json(wire,limit);
}

export function hierarchy(components,parents={}) {
  requireValue(list(components,LIMITS.components)&&components.every(id)&&new Set(components).size===components.length,
    'Invalid or duplicate component IDs');
  const ids=new Set(components);
  requireValue(record(parents),'Invalid component parents');
  for(const [child,parent] of Object.entries(parents)) {
    requireValue(ids.has(child)&&(parent===null||ids.has(parent)),'Missing component reference');
    const seen=new Set([child]);
    let next=parent;
    while(next!==null) {
      requireValue(!seen.has(next)&&seen.size<LIMITS.hierarchy,'Component cycle or excessive depth');
      seen.add(next);
      next=own(parents,next)?parents[next]:null;
    }
  }
  return ids;
}

export function placement(value) {
  version(value);
  requireValue(['id','commons','asset','revision'].every(key=>id(value[key])),'Invalid placement identity');
  requireValue(vector(value.position,3,10000)&&vector(value.rotation,4,1.001)&&
    Math.abs(Math.hypot(...value.rotation)-1)<1e-5&&vector(value.scale,3,100)&&
    value.scale.every(x=>x>0),'Invalid transform');
  requireValue(value.attachment===null ||
    (only(value.attachment,['parent','anchor'])&&id(value.attachment.parent)&&value.attachment.parent!==value.id&&id(value.attachment.anchor)),
    'Invalid attachment');
  requireValue(record(value.config)&&record(value.state)&&Number.isSafeInteger(value.generation)&&value.generation>=0,
    'Invalid placement state');
  requireValue(Object.keys(value.state).length<=LIMITS.resources &&
    Object.entries(value.state).every(([key,val])=>id(key)&&(finite(val,1e9)||typeof val==='boolean'||text(val,256))),
    'Invalid typed placement values');
  return encoded(value,12_000);
}

export function revision(value) {
  version(value);
  requireValue(['asset','id','family'].every(key=>id(value[key]))&&(value.parent===null||id(value.parent))&&
    value.parent!==value.id&&['private','public'].includes(value.visibility)&&id(value.owner)&&
    text(value.title,100)&&typeof value.title==='string'&&Number.isSafeInteger(value.createdAt)&&value.createdAt>=0,
    'Invalid revision descriptor');
  requireValue(record(value.refs)&&Object.keys(value.refs).length>0&&Object.entries(value.refs).every(
    ([kind,digest])=>roleKinds.includes(kind)&&typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest)),
    'Invalid artifact references');
  requireValue(value.family==='legacy'?
    Object.keys(value.refs).length===1&&value.refs.legacy:
    value.refs.source&&(!value.refs.hollow||value.refs.compiled),'Invalid representation set');
  requireValue(Number.isInteger(value.sourceLeaves)&&value.sourceLeaves>=0&&value.sourceLeaves<=LIMITS.leaves,
    'Invalid source leaf estimate');
  return encoded(value,16_000);
}

export function compiled(value) {
  version(value);
  requireValue(value.family==='micro-voxel','Unsupported compiled family','unsupported');
  requireValue(Object.keys(value).every(key=>['v','family','dimensions','orientation','grid','components','parents',
    'anchors','parts','collision','sourceLeaves'].includes(key)),'Unexpected runtime field');
  const ids=hierarchy(value.components,value.parents);
  requireValue(vector(value.dimensions,3,40)&&value.dimensions.every(x=>x>=.02)&&
    vector(value.orientation,3,360)&&vector(value.grid,3,128)&&
    value.grid.every(x=>Number.isInteger(x)&&x>=8&&x%8===0)&&
    Number.isInteger(value.sourceLeaves)&&value.sourceLeaves>=0&&value.sourceLeaves<=LIMITS.leaves,'Invalid construction dimensions');
  requireValue(list(value.anchors,LIMITS.components),'Too many anchors','budget');
  const anchorIds=new Set();
  for(const anchor of value.anchors) {
    requireValue(only(anchor,['id','component','at'])&&id(anchor.id)&&!anchorIds.has(anchor.id)&&(anchor.component===null||ids.has(anchor.component))&&
      vector(anchor.at,3,128)&&anchor.at.every((x,i)=>x>=0&&x<=value.grid[i]),'Invalid anchor');
    anchorIds.add(anchor.id);
  }
  requireValue(list(value.parts,LIMITS.components+1),'Too many parts','budget');
  let vertices=0,triangles=0,geometryBytes=0;
  const partIds=new Set();
  for(const part of value.parts) {
    requireValue(only(part,['id','motion','bounds','triangles','styles','batches'])&&(part.id==='@body'||ids.has(part.id))&&!partIds.has(part.id),'Invalid part identity');
    partIds.add(part.id);
    requireValue(part.bounds===null || (only(part.bounds,['min','max'])&&vector(part.bounds?.min,3,128)&&vector(part.bounds?.max,3,128)&&
      part.bounds.min.every((x,i)=>x>=0&&x<=part.bounds.max[i]&&part.bounds.max[i]<=value.grid[i])), 'Invalid bounds');
    requireValue(part.motion===null||(only(part.motion,['axis','pivot','angle'])&&['x','y','z'].includes(part.motion?.axis)&&
      vector(part.motion.pivot,3,1)&&finite(part.motion.angle,Math.PI)),'Invalid motion');
    requireValue(list(part.styles,4096)&&part.styles.every(style=>only(style,['color','accent','pattern','preset','scale','rotation','offset'])&&
      /^#[\da-f]{6}$/i.test(style.color)&&/^#[\da-f]{6}$/i.test(style.accent)&&
      ['solid','wood','brick','stone','checkerboard','stripes','fabric','camouflage','tiles','metal','geometric'].includes(style.pattern)&&
      ['matte','satin','metal','emissive'].includes(style.preset)&&finite(style.scale,32)&&style.scale>=1&&
      finite(style.rotation,360)&&vector(style.offset,2,1)), 'Invalid material slots');
    requireValue(list(part.batches,2),'Invalid mesh batches');
    let partTriangles=0;
    for(const batch of part.batches) {
      requireValue(only(batch,['positions','normals','indices','slots']),'Invalid batch fields');
      const {positions,normals,indices,slots}=batch;
      requireValue(list(positions,3*LIMITS.vertices)&&positions.length%3===0&&
        positions.every((x,i)=>finite(x,1)&&(i%3===1?x>=0:Math.abs(x)<=.5))&&
        vector(normals,positions.length,1)&&list(indices,3*LIMITS.triangles)&&indices.length%3===0&&
        list(slots,LIMITS.vertices)&&slots.length===positions.length/3,'Invalid geometry buffers');
      const count=positions.length/3;
      requireValue(indices.every(x=>Number.isInteger(x)&&x>=0&&x<count)&&
        slots.every(x=>Number.isInteger(x)&&x>=0&&x<part.styles.length),'Invalid mesh indices or slots');
      vertices+=count;
      partTriangles+=indices.length/3;
      triangles+=indices.length/3;
      geometryBytes+=positions.length*4+normals.length+indices.length*2+slots.length*2;
    }
    requireValue(partTriangles===part.triangles,'Inconsistent triangle count');
  }
  requireValue(vertices<=LIMITS.vertices&&triangles<=LIMITS.triangles,'Compiled geometry exceeds budget','budget');
  requireValue(only(value.collision,['kind','interactiveParts'])&&value.collision?.kind==='part-aabb' && list(value.collision.interactiveParts,LIMITS.components+1)&&
    value.collision.interactiveParts.every(x=>partIds.has(x)),'Invalid collision references');
  return {vertices,triangles,geometryBytes,retainedVoxels:0,textureBytes:0};
}

export function artifact(kind,raw) {
  requireValue(roleKinds.includes(kind),'Unsupported representation','unsupported');
  const value=json(raw,LIMITS[kind]);
  if(kind==='compiled') {
    // A compiled derivative is an operational projection, never a source envelope.
    const metrics=compiled(value);
    return {value,metrics};
  }
  if(kind==='legacy') {
    requireValue(record(value)&&id(value.id)&&text(value.type,80),'Invalid legacy record');
    return {value};
  }
  requireValue(value?.version===1&&vector(value.grid,3,128)&&
    value.grid.every(x=>Number.isInteger(x)&&x>=8&&x%8===0)&&
    vector(value.dimensions,3,40)&&value.dimensions.every(x=>x>=.02)&&
    vector(value.orientation,3,360)&&list(value.voxels,LIMITS.leaves),'Invalid editable envelope');
  const names=value.components;
  requireValue(list(names,LIMITS.components)&&names.every(n=>text(n,80)&&n.length)&&new Set(names).size===names.length,
    'Invalid native component names');
  const indices=new Map(names.map((n,i)=>[n,'c'+i]));
  requireValue(record(value.componentParents??{}),'Invalid native component parents');
  hierarchy([...indices.values()],Object.fromEntries(Object.entries(value.componentParents??{}).map(
    ([child,parent])=>[indices.get(child),parent===null?null:indices.get(parent)]
  )));
  const [w,h,d]=value.grid,occupied=new Uint8Array(w*h*d);
  for(const leaf of value.voxels) {
    requireValue(Number.isInteger(leaf?.level)&&leaf.level>=0&&leaf.level<=3&&
      /^#[\da-f]{6}$/i.test(leaf.color)&&['matte','emissive'].includes(leaf.material)&&
      (leaf.component==null||indices.has(leaf.component)),'Invalid editable leaf');
    const step=8>>leaf.level;
    requireValue(vector(leaf.at,3,128)&&leaf.at.every((n,i)=>Number.isInteger(n)&&n>=0&&n%step===0&&
      n+step<=value.grid[i]),'Unaligned leaf or invalid bounds');
    const [x,y,z]=leaf.at;
    for(let dz=0;dz<step;dz++) for(let dy=0;dy<step;dy++) for(let dx=0;dx<step;dx++) {
      const offset=x+dx+w*(y+dy+h*(z+dz));
      requireValue(!occupied[offset],'Overlapping source leaves');
      occupied[offset]=1;
    }
  }
  return {value};
}

// Phase 7B's normalized coordinates have a floor origin and centered X/Z.
export function gridToLocal(point,grid,dimensions) {
  requireValue(vector(point,3,128)&&vector(grid,3,128)&&grid.every(x=>x>0)&&
    vector(dimensions,3,40)&&dimensions.every(x=>x>0),'Invalid coordinate conversion');
  return point.map((x,i)=>(x/grid[i]-(i===1?0:.5))*dimensions[i]);
}

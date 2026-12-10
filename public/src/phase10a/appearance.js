

export const PATTERNS = ['solid','wood','brick','stone','checkerboard','stripes','fabric','camouflage','tiles','metal','geometric'];
export const PRESETS = ['matte','satin','metal','emissive'];
const hex = /^#[\da-f]{6}$/i;
const record = value => value && typeof value === 'object' && !Array.isArray(value);

function validStyle(style) {
  return record(style) && Object.entries(style).every(([key,value])=>{
    if (key === 'color' || key === 'accent') return typeof value === 'string' && hex.test(value);
    if (key === 'pattern') return PATTERNS.includes(value);
    if (key === 'preset') return PRESETS.includes(value);
    if (key === 'scale') return Number.isFinite(value) && value >= 1 && value <= 32;
    if (key === 'rotation') return Number.isFinite(value) && Math.abs(value) <= 360;
    if (key === 'offset') return Array.isArray(value) && value.length === 2 &&
      [0,1].every(i=>Number.isFinite(value[i]) && Math.abs(value[i]) <= 1);
    return false;
  });
}

export function validateAppearance(appearance) {
  if (appearance === undefined) return;
  if (!record(appearance) || appearance.version !== 1 ||
      (appearance.object !== undefined && !validStyle(appearance.object)) ||
      (appearance.components !== undefined && (!record(appearance.components) ||
       Object.entries(appearance.components).some(([key,style])=>key.length>80 || !validStyle(style)))) ||
      (appearance.palette !== undefined && (!record(appearance.palette) ||
       Object.entries(appearance.palette).some(([from,to])=>!hex.test(from) || typeof to!=='string' || !hex.test(to))))) {
    throw Error('Invalid native surface appearance.');
  }
}

export function styleFor(blueprint, leaf) {
  const color=leaf.color.toLowerCase();
  const base={color,accent:'#eee2bd',pattern:'solid',preset:leaf.material,scale:8,rotation:0,offset:[0,0]};
  if (leaf.painted || !blueprint.appearance) return base;
  const {object,components,palette}=blueprint.appearance;
  return {...base,color:palette?.[color] ?? color,...object,
    ...(leaf.component && components && Object.hasOwn(components,leaf.component) ? components[leaf.component] : undefined)};
}

export function patchAppearance(blueprint, scope, value, name) {
  const appearance={version:1,...blueprint.appearance};
  if (scope==='object') appearance.object={...appearance.object,...value};
  if (scope==='component') appearance.components={...appearance.components,[name]:{...appearance.components?.[name],...value}};
  if (scope==='palette') appearance.palette={...appearance.palette,[name.toLowerCase()]:value};
  validateAppearance(appearance);
  return {...blueprint,appearance};
}

// Canonical slots preserve editable paint and component boundaries without
// binding a reusable index/position buffer to specific swatch values.
const partitions = new WeakMap();
export function surfacePartition(blueprint) {
  const previous=partitions.get(blueprint.voxels);
  if (previous?.grid===blueprint.grid) return previous;
  const indices=new Uint16Array(blueprint.voxels.length);
  const representatives=[];
  const slots=new Map();
  const sorted=blueprint.voxels.map((leaf,index)=>({leaf,index,position:leaf.at[0]+blueprint.grid[0]*(leaf.at[1]+blueprint.grid[1]*leaf.at[2])}))
    .sort((a,b)=>a.position-b.position);
  const signature=sorted.map(({leaf,index,position})=>{
    const identity=JSON.stringify([leaf.component ?? '',leaf.color.toLowerCase(),leaf.material,Boolean(leaf.painted)]);
    if (!slots.has(identity)) {
      slots.set(identity,representatives.length);
      representatives.push(leaf);
    }
    const slot=slots.get(identity);
    indices[index]=slot;
    return `${position}/${leaf.level}/${slot}`;
  });
  const result={grid:blueprint.grid,indices,representatives,key:blueprint.grid.join('/')+'|'+signature.join(';')};
  partitions.set(blueprint.voxels,result);
  return result;
}

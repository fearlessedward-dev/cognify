import {styleFor,surfacePartition,validateAppearance} from './appearance.js';

export const LIMITS = Object.freeze({
  depth: 3,
  leaves: 4096,
  maxGridAxis: 128,
  minDimension: 0.02,
  maxDimension: 40,
  sceneLeaves: 24000,
  libraryEntries: 32,
  history: 32,
  inputBytes: 1_000_000,
});

export const STEP = 2 ** LIMITS.depth;
export const sizeAt = level => STEP >> level;
export const positionKey = (x, y, z) => x + LIMITS.maxGridAxis * (y + LIMITS.maxGridAxis * z);
const levelOK = level => Number.isInteger(level) && level >= 0 && level <= LIMITS.depth;
const triple = (value, check) => Array.isArray(value) && value.length === 3 && [0, 1, 2].every(index => check(value[index]));

function fail(message) {
  throw new Error(message);
}

export function emptyBlueprint(name = 'Untitled object', grid = [24, 24, 24], dimensions = [1, 1, 1]) {
  return {version: 1, name, grid, dimensions, orientation: [0, 0, 0], voxels: [],
    components: [], metadata: {}, anchors: [], behaviorRefs: []};
}

export function occupancy(blueprint) {
  const [width, height, depth] = blueprint.grid;
  const cells = new Uint16Array(width * height * depth);
  const index = (x, y, z) => x + width * (y + height * z);
  const at = (x, y, z) => x >= 0 && x < width && y >= 0 && y < height && z >= 0 && z < depth
    ? cells[index(x, y, z)] : 0;
  blueprint.voxels.forEach((voxel, i) => {
    const [x, y, z] = voxel.at;
    const size = sizeAt(voxel.level);
    for (let dz = 0; dz < size; dz++) {
      for (let dy = 0; dy < size; dy++) {
        for (let dx = 0; dx < size; dx++) {
          const slot = index(x + dx, y + dy, z + dz);
          if (cells[slot]) fail('Voxels cannot overlap.');
          cells[slot] = i + 1;
        }
      }
    }
  });
  return {at};
}

function validateHierarchy(components,parents) {
  if (parents===undefined) return;
  if (!parents || typeof parents!=='object' || Array.isArray(parents)) fail('Invalid component hierarchy.');
  const ids=new Set(components);
  for (const [id,parent] of Object.entries(parents)) {
    if (!ids.has(id) || (parent!==null && !ids.has(parent))) fail('Unknown component in hierarchy.');
    const seen=new Set([id]);
    let next=parent;
    while (next!=null) {
      if (seen.has(next)) fail('Component hierarchy contains a cycle.');
      seen.add(next);
      next=Object.hasOwn(parents,next)?parents[next]:null;
    }
  }
}

export function validate(blueprint) {
  if (blueprint?.version !== 1) fail('Unsupported blueprint version.');
  if (typeof blueprint.name !== 'string' || !blueprint.name.trim() || blueprint.name.length > 80) fail('Enter a name of 1–80 characters.');
  if (!triple(blueprint.grid, n => Number.isInteger(n) && n >= STEP && n <= LIMITS.maxGridAxis && n % STEP === 0)) fail('Invalid construction grid.');
  if (!triple(blueprint.dimensions, n => Number.isFinite(n) && n >= LIMITS.minDimension && n <= LIMITS.maxDimension)) fail('Physical dimensions are outside the allowed range.');
  if (!triple(blueprint.orientation, n => Number.isFinite(n) && Math.abs(n) <= 360)) fail('Invalid orientation.');
  if (!Array.isArray(blueprint.components) || blueprint.components.some(c => typeof c !== 'string' || c.length > 80) ||
      !blueprint.metadata || typeof blueprint.metadata !== 'object' || Array.isArray(blueprint.metadata) ||
      !Array.isArray(blueprint.anchors) || !Array.isArray(blueprint.behaviorRefs)) fail('Invalid component or metadata fields.');
  if (!Array.isArray(blueprint.voxels) || blueprint.voxels.length > LIMITS.leaves) fail('Object exceeds the occupied voxel limit.');
  for (const voxel of blueprint.voxels) {
    if (!levelOK(voxel?.level) || !triple(voxel.at, Number.isInteger)) fail('Invalid voxel position or subdivision level.');
    const size = sizeAt(voxel.level);
    if (voxel.at.some((n, axis) => n < 0 || n % size !== 0 || n + size > blueprint.grid[axis])) fail('Voxel is unaligned or outside the grid.');
    if (voxel.basePaint!==undefined && (!voxel.painted || !voxel.basePaint ||
        !/^#[\da-f]{6}$/i.test(voxel.basePaint.color)||!['matte','emissive'].includes(voxel.basePaint.material)||
        typeof voxel.basePaint.painted!=='boolean')) fail('Invalid paint layer.');
    if ((voxel.painted !== undefined && typeof voxel.painted !== 'boolean') || !/^#[\da-f]{6}$/i.test(voxel.color) || !['matte', 'emissive'].includes(voxel.material) ||
        (voxel.component != null && !blueprint.components.includes(voxel.component))) fail('Invalid color, material or component.');
  }
  validateHierarchy(blueprint.components,blueprint.componentParents);
  validateAppearance(blueprint.appearance);
  occupancy(blueprint);
  return blueprint;
}

export function decode(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > LIMITS.inputBytes) fail('Blueprint file is too large.');
  return validate(JSON.parse(text));
}

export function subdivisions(voxel) {
  if (voxel.level >= LIMITS.depth) fail('Already at maximum subdivision depth.');
  const level = voxel.level + 1;
  const size = sizeAt(level);
  const voxels = [];
  for (const z of [0, size]) for (const y of [0, size]) for (const x of [0, size]) {
    voxels.push({...voxel, level, at: voxel.at.map((n, i) => n + [x, y, z][i])});
  }
  return voxels;
}

export function edit(blueprint, operation, index, input) {
  const voxels = blueprint.voxels.slice();
  const selected = voxels[index];
  if (operation !== 'add' && !selected) fail('Select a voxel first.');
  if (operation === 'add') voxels.push(input);
  if (operation === 'remove') voxels.splice(index, 1);
  if (operation === 'paint') voxels[index] = {...selected, ...input, at: selected.at, level: selected.level};
  if (operation === 'split') voxels.splice(index, 1, ...subdivisions(selected));
  if (operation === 'merge') {
    if (!selected.level) fail('This voxel is already at the largest size.');
    const parent = {...selected, level: selected.level - 1};
    const size = sizeAt(parent.level);
    parent.at = selected.at.map(n => Math.floor(n / size) * size);
    const siblings = voxels.filter(v => v.level === selected.level &&
      v.at.every((n, axis) => n >= parent.at[axis] && n < parent.at[axis] + size));
    if (siblings.length !== 8 || siblings.some(v => v.color !== selected.color ||
      v.material !== selected.material || v.component !== selected.component || Boolean(v.painted) !== Boolean(selected.painted) ||
      JSON.stringify(v.basePaint??null)!==JSON.stringify(selected.basePaint??null))) {
      fail('Merge requires eight sibling voxels with matching color, material and component.');
    }
    const removed = new Set(siblings);
    return validate({...blueprint, voxels: [...voxels.filter(v => !removed.has(v)), parent]});
  }
  return validate({...blueprint, voxels});
}

export function createHistory(initial, limit = LIMITS.history) {
  const past = [];
  const future = [];
  let current = initial;
  return {
    get value() { return current; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    commit(next) {
      past.push(current);
      if (past.length > limit) past.shift();
      current = next;
      future.length = 0;
    },
    undo() {
      if (!past.length) return;
      future.push(current);
      current = past.pop();
    },
    redo() {
      if (!future.length) return;
      past.push(current);
      current = future.pop();
    },
  };
}

// External visual providers can eventually consume this boundary. The native
// editor still serializes the compatible version-1 blueprint envelope.
export function describeObject(blueprint) {
  const partition=surfacePartition(blueprint);
  const bounds=blueprint.voxels.length ? {min:blueprint.grid.slice(),max:[0,0,0]} : null;
  for (const leaf of blueprint.voxels) leaf.at.forEach((n,i)=>{
    bounds.min[i]=Math.min(bounds.min[i],n);
    bounds.max[i]=Math.max(bounds.max[i],n+sizeAt(leaf.level));
  });
  return {
    structure:{grid:blueprint.grid,voxels:blueprint.voxels.map(({at,level,component})=>({at,level,component}))},
    components:blueprint.components.map(id=>({id,parent:
      Object.hasOwn(blueprint.componentParents ?? {},id)?blueprint.componentParents[id]:null})),
    visual:{provider:'native-voxel',surface:blueprint.appearance ?? {version:1},
      slots:partition.indices,swatches:partition.representatives.map(leaf=>styleFor(blueprint,leaf))},
    physics:{dimensions:blueprint.dimensions,orientation:blueprint.orientation,collision:{kind:'occupied-bounds',bounds}},
    anchors:blueprint.anchors, behaviorRefs:blueprint.behaviorRefs,
  };
}

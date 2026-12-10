import {occupancy, sizeAt, positionKey} from './blueprint.js';

export function constructionKey(blueprint) {
  const values = blueprint.voxels.map(v => [positionKey(...v.at), v.level, v.color.toLowerCase(), v.material].join('/'));
  return blueprint.grid.join('/') + '|' + values.sort().join(';');
}

export function buildMesh(blueprint, surfaceSlots, faceVisible) {
  const {at} = occupancy(blueprint);
  const planes = new Map();
  const planeStride = Math.max(...blueprint.grid)+1;
  const meshPoint = [0,0,0];
  const bounds = {min: [...blueprint.grid], max: [0, 0, 0]};

  for (const [index,voxel] of blueprint.voxels.entries()) {
    const size = sizeAt(voxel.level);
    voxel.at.forEach((n, axis) => {
      bounds.min[axis] = Math.min(bounds.min[axis], n);
      bounds.max[axis] = Math.max(bounds.max[axis], n + size);
    });
    const surface = surfaceSlots ? surfaceSlots[index]+1 : voxel.color.toLowerCase() + voxel.material;
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      const width = blueprint.grid[u];
      for (const sign of [-1, 1]) {
        const plane = voxel.at[axis] + (sign > 0 ? size : 0);
        const id = (axis*2+(sign>0?1:0))*planeStride+plane;
        let storage = planes.get(id);
        const test = voxel.at.slice();
        test[axis] = plane + (sign < 0 ? -1 : 0);
        for (let row = voxel.at[v]; row < voxel.at[v] + size; row++) {
          for (let col = voxel.at[u]; col < voxel.at[u] + size; col++) {
            test[u] = col;
            test[v] = row;
            if (at(test[0],test[1],test[2]) || (faceVisible && !faceVisible(...test))) continue;
            if (!storage) {
              storage={axis,sign,plane,u,v,width,cells:new Map()};
              planes.set(id,storage);
            }
            storage.cells.set(col + row * width, surface);
          }
        }
      }
    }
  }

  const batches = {
    matte: {positions: [], normals: [], indices: [], colors: []},
    emissive: {positions: [], normals: [], indices: [], colors: []},
  };

  for (const {axis, sign, plane, u, v, width, cells} of planes.values()) {
    const order = [...cells.keys()].sort((a, b) => a - b);
    for (const start of order) {
      const surface = cells.get(start);
      if (!surface) continue;
      const col = start % width;
      const row = Math.floor(start / width);
      let w = 1;
      let h = 1;
      while (col + w < width && cells.get(start + w) === surface) w++;
      rows: while (row + h < blueprint.grid[v]) {
        for (let i = 0; i < w; i++) if (cells.get(start + h * width + i) !== surface) break rows;
        h++;
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.delete(start + y * width + x);

      const batch = batches[surfaceSlots ? 'matte' : surface.slice(7)];
      const offset = batch.positions.length / 3;
      const normal = [0, 0, 0];
      normal[axis] = sign;
      const color = surfaceSlots ? surface-1 : Number.parseInt(surface.slice(1, 7), 16);
      meshPoint[axis] = plane;
      for (let corner=0;corner<4;corner++) {
        meshPoint[u] = col + (corner===1 || corner===2 ? w : 0);
        meshPoint[v] = row + (corner>=2 ? h : 0);
        batch.positions.push(meshPoint[0]/blueprint.grid[0]-.5,meshPoint[1]/blueprint.grid[1],
          meshPoint[2]/blueprint.grid[2]-.5);
        batch.normals.push(normal[0],normal[1],normal[2]);
        batch.colors.push(color);
      }
      if (sign>0) batch.indices.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
      else batch.indices.push(offset,offset+2,offset+1,offset,offset+3,offset+2);
    }
  }

  const results = Object.entries(batches).filter(([, batch]) => batch.indices.length).map(([material, batch]) => ({
    material,
    positions: new Float32Array(batch.positions),
    normals: new Int8Array(batch.normals),
    colors: new Uint32Array(batch.colors),
    indices: (batch.positions.length / 3 > 65535 ? Uint32Array : Uint16Array).from(batch.indices),
  }));
  return {batches: results, bounds: blueprint.voxels.length ? bounds : null,
    triangles: results.reduce((sum, batch) => sum + batch.indices.length / 3, 0)};
}

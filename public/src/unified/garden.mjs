import {placement, revision} from '../phase10a/contract.mjs';
import {yaw} from '../phase10b/placements.mjs';

export async function loadGarden({commons, owner, signal}) {
  const response = await fetch(new URL('./garden.json', import.meta.url), {signal});
  if (!response.ok) throw new Error('The Garden Commons could not be loaded.');
  const {assets, layout} = await response.json();
  const entries = Object.entries(assets).map(([name, blueprint]) => ({
    descriptor: revision({
      v:1, asset:'garden-' + name, id:'garden-' + name + '-v1', parent:null, owner,
      visibility:'private', family:'micro-voxel', title:blueprint.title, createdAt:0,
      sourceLeaves:blueprint.sourceLeaves, refs:blueprint.refs
    }),
    source:blueprint.source, compiled:blueprint.compiled
  }));
  const rows = layout.map(([name,x,z,scale,angle], index) => placement({
    v:1, id:'garden-placement-' + index, commons, asset:'garden-' + name,
    revision:'garden-' + name + '-v1', position:[x,0,z], rotation:yaw(angle),
    scale:[scale,scale,scale], attachment:null, state:{}, config:{}, generation:0
  }));
  return {v:1,assets:entries,rows};
}

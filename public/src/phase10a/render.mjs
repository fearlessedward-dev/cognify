import {createSurfaceMaterial} from './palette-renderer.js';
import {createRenderPool} from './lifecycle.mjs';
import {LIMITS, placement, requireValue} from './contract.mjs';

function makeResource(T,asset,quality,stage,maxTexture,metrics) {
  const allocations=[], nodes=new Map();
  const geometryBytes=geometry=>Object.values(geometry.attributes).reduce(
    (sum,attr)=>sum+attr.array.byteLength,geometry.index?.array.byteLength??0);
  const sections=[];
  const stock=[...asset.dimensions];
  const orientation=asset.orientation.map(value=>value*Math.PI/180);
  try {
    for(const part of asset.parts) {
      const buffers=[];
      for(const batch of part.batches) {
        const geometry=new T.BufferGeometry();
        const allocation={geometry,tints:new Map(),surface:null};
        allocations.push(allocation);
        geometry.setAttribute('position',new T.Float32BufferAttribute(batch.positions,3));
        geometry.setAttribute('normal',new T.Int8BufferAttribute(batch.normals,3));
        geometry.setAttribute('surfaceSlot',new T.Uint16BufferAttribute(batch.slots,1));
        geometry.setIndex(new T.Uint16BufferAttribute(batch.indices,1));
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        const surface=createSurfaceMaterial(T,maxTexture,part.styles,geometry);
        allocation.surface=surface;
        surface.update([{styles:part.styles}],quality==='standard');
        metrics.geometryBytes+=geometryBytes(geometry);
        metrics.textureBytes+=surface.bytes;
        metrics.geometryCount++;
        metrics.materialCount++;
        buffers.push(allocation);
      }
      sections.push({id:part.id,motion:part.motion,bounds:part.bounds,buffers});
    }
  } catch(error) {
    for(const {geometry,surface} of allocations) {
      surface?.dispose();geometry.dispose();
    }
    throw error;
  }

  function material(buffer,tint) {
    const base=buffer.surface.material;
    if(!tint) return base;
    if(!buffer.tints.has(tint)) {
      const variant=base.clone();
      const tintColor=new T.Color(tint).convertSRGBToLinear();
      variant.onBeforeCompile=shader=>{
        base.onBeforeCompile(shader);
        shader.uniforms.fixtureTint={value:tintColor};
        shader.fragmentShader='uniform vec3 fixtureTint;\n'+shader.fragmentShader.replace(
          '#include <alphamap_fragment>',
          'diffuseColor.rgb *= fixtureTint; totalEmissiveRadiance *= fixtureTint;\n#include <alphamap_fragment>'
        );
      };
      variant.customProgramCacheKey=()=>base.customProgramCacheKey()+'-fixture-tint';
      buffer.tints.set(tint,variant);
      metrics.materialCount++;
    }
    return buffer.tints.get(tint);
  }
  return {
    bounds:{min:[-stock[0]/2,0,-stock[2]/2],max:[stock[0]/2,stock[1],stock[2]/2]},
    place(id,transform) {
      const {position,rotation,scale}=transform;
      const root=new T.Group();
      root.name=id;
      root.position.fromArray(position);
      root.quaternion.fromArray(rotation);
      root.scale.fromArray(scale);
      const authored=new T.Group();
      authored.rotation.set(...orientation,'XYZ');
      root.add(authored);
      const meshes=[],hinges=[];
      for(const section of sections) {
        const hinge=new T.Group();
        hinge.name=section.id;
        authored.add(hinge);
        if(section.motion) {
          const {axis,angle,pivot}=section.motion;
          hinge.position.fromArray(pivot.map((n,i)=>n*stock[i]));
          hinges.push({hinge,axis,angle});
        }
        for(const buffer of section.buffers) {
          const mesh=new T.Mesh(buffer.geometry,buffer.surface.material);
          mesh.scale.fromArray(stock);
          mesh.position.copy(hinge.position).negate();
          mesh.castShadow=true;
          mesh.receiveShadow=true;
          hinge.add(mesh);
          meshes.push({mesh,buffer});
          metrics.meshes++;
        }
      }
      stage.add(root);
      nodes.set(id,{root,meshes});
      stage.userData.hinges.push(...hinges);
    },
    appearance(id,{tint,visible}) {
      const node=nodes.get(id);
      if(!node) return;
      node.root.visible=visible!==false;
      for(const {mesh,buffer} of node.meshes) mesh.material=material(buffer,tint);
    },
    dispose() {
      for(const {root} of nodes.values()) root.removeFromParent();
      nodes.clear();
      for(const {geometry,surface,tints} of allocations) {
        for(const variant of tints.values()) variant.dispose();
        surface?.dispose();
        geometry.dispose();
      }
    },
  };
}

export async function prepareFrame({T,entries,quality,signal,budget,maxTexture,commons,resolve}) {
  requireValue(entries.length<=LIMITS.placements,'Too many fixture placements','budget');
  requireValue(budget===LIMITS.scene,'Invalid scene budget','budget');
  const key=row=>JSON.stringify([row.asset,row.revision]);
  const unique=new Map(entries.map(row=>[key(row),row]));
  const settled=await Promise.all([...unique].map(async ([id,row])=>[id,await resolve(row,signal)]));
  const records=new Map(settled);
  const leaves=entries.reduce((sum,row)=>sum+(records.get(key(row))?.descriptor?.sourceLeaves??0),0);
  requireValue(leaves<=budget,'Fixture leaf budget exceeded','budget');
  const metrics={geometryBytes:0,textureBytes:0,geometryCount:0,materialCount:0,meshes:0,
    retainedVoxels:0,compiled:0,placeholders:0,assets:0,sourceLeaves:leaves,issues:{}};
  const stage=new T.Group();
  stage.userData.hinges=[];
  signal.throwIfAborted();
  // The Phase 9 pool validates every newly acquired wire object and uses the
  // browser's asynchronously verified content hash for its integrity predicate.
  const attested=new Map([...records.values()].filter(r=>r.raw).map(r=>[r.raw,r.hash]));
  const pool=createRenderPool((asset,detail)=>makeResource(T,asset,detail,stage,maxTexture,metrics),
    (raw,hash)=>attested.get(raw)===hash);
  const leases=[];
  let fallback;
  function missing(row,code) {
    if(!fallback) fallback={geometry:new T.BoxGeometry(.85,.85,.85),
      material:new T.MeshBasicMaterial({color:'#d9876f',wireframe:true})};
    const mesh=new T.Mesh(fallback.geometry,fallback.material);
    mesh.name=row.id;
    mesh.userData.placeholder=true;
    mesh.position.fromArray(row.position);
    mesh.position.y+=.43;
    stage.add(mesh);
    metrics.placeholders++;
    metrics.issues[code]=(metrics.issues[code]??0)+1;
  }
  function dispose() {
    stage.removeFromParent();
    for(const handle of leases.splice(0)) handle.release();
    stage.clear();
    stage.userData.hinges=[];
    if(fallback) {
      fallback.geometry.dispose();
      fallback.material.dispose();
      fallback=null;
    }
  }
  try {
    const ids=new Set();
    for(const input of entries) {
      const row=placement(input);
      requireValue(!ids.has(row.id)&&row.commons===commons,'Bad fixture placement identity');
      ids.add(row.id);
      const record=records.get(key(row));
      if(record.code) {missing(row,record.code);continue;}
      let handle;
      try {
        handle=pool.acquire(record.descriptor,record.raw,quality);
      } catch(error) {
        if(error.code) {missing(row,error.code);continue;}
        throw error;
      }
      leases.push(handle);
      handle.setPlacement(row);
      if(row.config.tint) handle.setAppearance(row.id,{tint:row.config.tint});
      metrics.compiled++;
    }
    metrics.assets=pool.size;
    if(fallback) {
      metrics.geometryBytes+=Object.values(fallback.geometry.attributes)
        .reduce((sum,attr)=>sum+attr.array.byteLength,fallback.geometry.index.array.byteLength);
      metrics.geometryCount++;
      metrics.materialCount++;
    }
  } catch(error) {
    dispose();
    throw error;
  } finally {
    attested.clear();
    records.clear();
  }
  const nodes=new Map(stage.children.map(node=>[node.name,node]));
  return {stage,metrics,dispose,transform(rows){
    for(const row of rows){
      const node=nodes.get(row.id);
      if(!node)continue;
      node.position.fromArray(row.position);
      if(node.userData.placeholder)node.position.y+=.43;
      node.quaternion.fromArray(row.rotation);
      node.scale.fromArray(row.scale);
    }
  },inspect(id){
    const root=stage.children.find(child=>child.name===id);
    if(!root) return null;
    const parts=[];
    const geometry=[];
    root.traverse(node=>{
      if(node.isMesh) geometry.push(node.geometry.uuid);
      if(node.isGroup&&node.name&&node!==root) parts.push({name:node.name,rotation:node.rotation.toArray().slice(0,3)});
    });
    return {position:root.position.toArray(),rotation:root.quaternion.toArray(),scale:root.scale.toArray(),parts,geometry};
  },pose(open){
    for(const {hinge,axis,angle} of stage.userData.hinges) hinge.rotation[axis]=open?angle:0;
  }};
}

import {artifact,encoded,Fault,placement,requireValue} from './contract.mjs';

// Owns allocation lifetime only. The host supplies a synchronous geometry factory and input/RAF.
export function createRenderPool(realize,verifyDigest) {
  const entries=new Map();
  return {
    acquire(descriptor,raw,quality='standard') {
      requireValue(['low','standard'].includes(quality),'Unsupported quality','unsupported');
      const {asset,id,refs}=descriptor;
      const key=JSON.stringify([asset,id,refs.compiled,quality]);
      let entry=entries.get(key);
      if(!entry) {
        const {value,metrics}=artifact('compiled',raw);
        requireValue(verifyDigest(raw,refs.compiled),'Artifact integrity mismatch');
        requireValue(value.sourceLeaves===descriptor.sourceLeaves,'Compiled estimate mismatch');
        const resource=realize(value,quality);
        entry={resource,metrics,refs:0,components:new Set(value.components)};
        entries.set(key,entry);
      }
      entry.refs++;
      let released=false;
      const assertLive=()=>requireValue(!released,'Render handle released','closed');
      return {
        metrics:{...entry.metrics},hasComponent(name){assertLive();return entry.components.has(name);},
        get bounds(){assertLive();return structuredClone(entry.resource.bounds);},
        setPlacement(value){
          assertLive();
          const transform=placement(value);
          requireValue(transform.asset===asset&&transform.revision===id,'Placement points to another revision','stale');
          entry.resource.place?.(transform.id,transform);
        },
        setAppearance(placementId,value){
          assertLive();
          const appearance=encoded(value,512);
          requireValue(appearance && typeof appearance==='object' && !Array.isArray(appearance) && Object.keys(appearance).every(key=>['tint','visible'].includes(key))&&
            (appearance.tint===undefined||/^#[\da-f]{6}$/i.test(appearance.tint))&&
            (appearance.visible===undefined||typeof appearance.visible==='boolean'),'Invalid appearance override');
          entry.resource.appearance?.(placementId,appearance);
        },
        release() {
          if(released) return;
          released=true;
          if(--entry.refs===0) {
            entries.delete(key);
            entry.resource.dispose();
          }
        },
      };
    },
    get size(){return entries.size;},
  };
}

// Each placement keeps its own presentation and state even when resource buffers are shared.
export function mockGeometry(value,quality) {
  const bounds={min:[-value.dimensions[0]/2,0,-value.dimensions[2]/2],
    max:[value.dimensions[0]/2,value.dimensions[1],value.dimensions[2]/2]};
  return {bounds,quality,dispose(){}};
}
export function placeholder(error) {
  return {kind:'placeholder',code:error instanceof Fault?error.code:'unavailable',
    bounds:{min:[-.5,0,-.5],max:[.5,1,.5]},release(){}};
}

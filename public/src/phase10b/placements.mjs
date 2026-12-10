import {placement,LIMITS,requireValue} from '../phase10a/contract.mjs';

export const catalog=['house','vehicle','fridge','chair','statue','texture'];
export const yaw=angle=>[0,Math.sin(angle/2),0,Math.cos(angle/2)];
export const heading=row=>Math.atan2(2*(row.rotation[3]*row.rotation[1]+row.rotation[0]*row.rotation[2]),
  1-2*(row.rotation[1]**2+row.rotation[2]**2));
const clamp=n=>Math.max(-9,Math.min(9,n));
export const sameComposition=(a,b)=>a.length===b.length&&a.every((row,i)=>
  row.id===b[i].id&&row.asset===b[i].asset&&row.revision===b[i].revision&&row.config.tint===b[i].config.tint);

export function newPlacement(commons,descriptor,rows,id='placement-'+crypto.randomUUID()){
  const i=rows.length;
  return placement({v:1,id,commons,asset:descriptor.asset,revision:descriptor.id,position:[(i%5-2)*1.7,0,2+Math.floor(i/5)%4*1.4],
    rotation:yaw(0),scale:[1,1,1],attachment:null,state:{},config:{},generation:0});
}

export function manipulate(rows,id,kind,nextId='placement-'+crypto.randomUUID()){
  const target=rows.find(row=>row.id===id);
  if(!target)return rows;
  if(kind==='remove'){
    requireValue(!rows.some(row=>row.attachment?.parent===id),'Move attached objects before removing their parent.');
    return rows.filter(row=>row.id!==id);
  }
  if(kind==='duplicate'){
    const copy=structuredClone(target);
    copy.position[0]=clamp(copy.position[0]+.65);
    copy.position[2]=clamp(copy.position[2]+.35);
    return [...rows,placement({...copy,id:nextId,attachment:null,generation:0})];
  }
  const translations={left:[-.45,0],right:[.45,0],forward:[0,-.45],back:[0,.45]};
  if(kind!=='rotate'&&!Object.hasOwn(translations,kind))return rows;
  return rows.map(row=>{
    if(row.id!==id)return row;
    if(kind==='rotate')return placement({...row,rotation:yaw(heading(row)+Math.PI/4),generation:row.generation+1});
    const [dx,dz]=translations[kind],[x,y,z]=row.position;
    return placement({...row,position:[clamp(x+dx),y,clamp(z+dz)],generation:row.generation+1});
  });
}

export function validateScene(rows,lookup){
  requireValue(rows.length<=LIMITS.placements,'The Commons placement limit is reached.','budget');
  const leaves=rows.reduce((sum,row)=>sum+(lookup(row)?.sourceLeaves??0),0);
  requireValue(leaves<=LIMITS.scene,'The Commons is out of construction space.','budget');
  return leaves;
}

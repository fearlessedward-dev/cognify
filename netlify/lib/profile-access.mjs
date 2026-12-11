import { profile, publicProfile } from "../../public/src/profiles/model.mjs";

export function validOwner(id) {
  return typeof id==='string' && /^[a-zA-Z0-9_-]{1,96}$/.test(id);
}

export async function profileRequest({method, target, user, store, read}) {
  if (target==='mine') {
    if (!validOwner(user?.id)) return {status:401,body:{error:'Sign in first.'}};
    const key='profiles/'+user.id;
    if (method==='GET') return {body:{profile:await store.get(key,{type:'json'})}};
    if (method==='DELETE') {
      await store.delete(key);
      return {body:{ok:true}};
    }
    if (method==='PUT') {
      const input=await read();
      if(input?.v!==1) return {status:400,body:{error:'Invalid profile version.'}};
      const clean=profile(input);
      await store.setJSON(key,clean);
      return {body:{profile:clean}};
    }
  }
  if (method==='GET' && validOwner(target)) {
    const saved=await store.get('profiles/'+target,{type:'json'});
    const clean=publicProfile(saved);
    if(clean) return {body:{profile:clean}};
  }
  return {status:404,body:{error:'This profile is unavailable.'}};
}

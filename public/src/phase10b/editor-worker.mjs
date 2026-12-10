import {compileCandidate} from './editor-compile.mjs';

self.onmessage=async ({data})=>{
  try { self.postMessage({candidate:await compileCandidate(data)}); }
  catch(error) { self.postMessage({error:error.message}); }
};

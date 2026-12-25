import init from 'manifold-3d';
import wasmBinary from './node_modules/manifold-3d/manifold.wasm';
import {analyze} from './print-core.js';
self.onmessage=async({data})=>{
 try{
  const M=await init({wasmBinary});M.setup();
  const result=analyze(data.input,data.settings,M);
  self.postMessage({result})
 }catch(error){self.postMessage({error:String(error?.message||error)})}
}

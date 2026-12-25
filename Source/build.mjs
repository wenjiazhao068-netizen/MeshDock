import {build} from 'esbuild';
import {copyFileSync,mkdirSync} from 'node:fs';
const into=process.argv.includes('--stage')?'../Temp/md030/Application/ui/':'../Application/ui/';
mkdirSync(into,{recursive:true});
for(const f of ['style.css','index.html'])copyFileSync(f,into+f);
copyFileSync('node_modules/three/LICENSE',into+'Three-LICENSE.txt');
import {readFileSync} from 'node:fs';
// Expose the source 3MF length unit that Three parses internally. Leave installed files unchanged.
const unitPlugin={name:'model-unit',setup(b){
  b.onLoad({filter:/3MFLoader\.js$/},async({path})=>{
    const code=readFileSync(path,'utf8');
    if(!code.includes('const buildData = data3mf.model'))throw Error('Review Three 3MF unit API');
    return {contents:code.replace('const buildData = data3mf.model',"group.userData.unit=data3mf.model[relationship.target.substring(1)].unit; const buildData = data3mf.model"),loader:'js'}
  })
}};
await build({plugins:[unitPlugin],entryPoints:['app.js'],bundle:true,format:'iife',outfile:into+'bundle.js',legalComments:'eof',target:'es2022',minify:false});
await build({entryPoints:['print-worker.js'],bundle:true,format:'esm',outfile:into+'print-worker.js',target:'es2022',platform:'browser',external:['node:*'],loader:{'.wasm':'binary'},legalComments:'eof'});
for(const name of ['three-mesh-bvh','manifold-3d'])copyFileSync('node_modules/'+name+'/LICENSE',into+name+'-LICENSE.txt');

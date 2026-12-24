import { defineConfig } from 'vite';
import { readFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import config from './wrangler.relay.json';

const second=process.env.NANHANG_NEW_SITE==="1"
const pages=process.env.BUILD_PAGES==='1'
const site=pages?config.vars.PAGES_ORIGIN:second?config.vars.SECOND_ORIGIN:config.vars.PUBLIC_ORIGIN
const relay='wss://'+config.name+'.campus-flight-lab.workers.dev'

export default defineConfig(({mode})=>({
  base:pages?'/Drone-Flight-Simulator/':'/',
  define:{
    'import.meta.env.VITE_PAIR_SITE':JSON.stringify(site),
    'import.meta.env.VITE_PAIR_RELAY':JSON.stringify(relay)
  },
  publicDir:mode==='development'?'public':false,
  plugins:mode==='production'?[{
    name:'flight-static-package',
    apply:'build',
    transformIndexHtml(html){return second?html.replace('<title>Urban Flight</title>','<title>南航再爱我一次</title>'):html},
    generateBundle(){
      if(!pages&&second)this.emitFile({type:'asset',fileName:'_redirects',source:'/flight-link/* '+relay.replace('wss:', 'https:')+'/link/:splat 200!\n'})
      const source=readFileSync('remote/index.html','utf8').replace('__PAIR_SITE__',site).replace('__PAIR_RELAY__',relay)
      this.emitFile({type:'asset',fileName:'remote/index.html',source})
    },
    writeBundle(options){
      const dir=join(options.dir!,'models')
      mkdirSync(dir,{recursive:true})
      for(const name of ['Kestrel_S4.glb','nuaa_campus_v016_front2.glb'])
        copyFileSync(join('public','models',name),join(dir,name))
    }
  }]:[],
  server: { watch: { ignored: ['**/.qa/**'] } },
  build: { rollupOptions: { output: { manualChunks: { three: ['three'] } } } },
}));

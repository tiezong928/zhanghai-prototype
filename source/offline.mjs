import {readFileSync,writeFileSync} from 'node:fs';
const html=readFileSync('dist/index.html','utf8');
const source=path=>readFileSync('dist/'+path,'utf8');
const page=html.replace(/<script [^>]*src="([^"]+)"><\/script>/,(_,p)=>'<script type="module">'+source(p).replace(/<\/script/gi,'<\\/script')+'</script>')
.replace(/<link rel="stylesheet"[^>]*href="([^"]+)">/,(_,p)=>'<style>'+source(p)+'</style>');
writeFileSync('章亥决策台.html',page);

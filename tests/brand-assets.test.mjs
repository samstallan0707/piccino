import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const file=path=>readFileSync(new URL('../'+path,import.meta.url));
const text=path=>file(path).toString('utf8');
const assets={'brand-mark.png':512,'icon-192.png':192,'icon-512.png':512,'icon-maskable-512.png':512,'apple-touch-icon.png':180,'favicon.png':32};
test('all family-brand PNGs are square and available to Cloudflare and the offline shell',()=>{
  const allow=text('.assetsignore').split(/\r?\n/), sw=text('sw.js');
  for(const [name,size] of Object.entries(assets)){
    const png=file(name);
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a',name);
    assert.equal(png.readUInt32BE(16),size,name);
    assert.equal(png.readUInt32BE(20),size,name);
    assert.ok(allow.includes('!/'+name),name);
    assert.ok(sw.includes("'./"+name+"'"),name);
  }
  assert.equal(file('brand-mark.png')[25],6,'brand is RGBA for theme mask');
});
test('manifest includes standard and maskable installed icons without changing app identity',()=>{
  const manifest=JSON.parse(text('manifest.webmanifest'));
  assert.equal(manifest.id,'./');assert.equal(manifest.start_url,'./');assert.equal(manifest.scope,'./');
  assert.deepEqual(manifest.icons.map(i=>[i.src,i.sizes,i.purpose]),[
    ['./icon-192.png','192x192','any'],['./icon-512.png','512x512','any'],['./icon-maskable-512.png','512x512','maskable']
  ]);
  const html=text('index.html');
  assert.match(html,/class="brand-mark"/);assert.match(html,/rel="icon" href="\.\/favicon\.png"/);
  assert.match(html,/rel="apple-touch-icon" href="\.\/apple-touch-icon\.png"/);
  assert.equal((text('app.js').match(/brand-mark--welcome/g)||[]).length,2);
  assert.match(text('style.css'),/mask:url\("\.\/brand-mark\.png"\)/);
});

test('every precached static file exists in the repository',()=>{
  const sw=text('sw.js'),assets=sw.match(/const ASSETS=\[([^\]]+)\]/)[1].match(/'([^']+)'/g).map(a=>a.slice(1,-1));
  for(const path of assets)if(path!=='./')assert.ok(file(path.slice(2)).length>0,path);
});

test('pregnancy food sprite sheets have the expected WebP format, grid sizes and offline coverage',()=>{
  const allow=text('.assetsignore').split(/\r?\n/),sw=text('sw.js'),css=text('style.css');
  for(const sheet of ['early','middle','later','final']){
    const name='preg-food-'+sheet+'.webp',webp=file(name);
    assert.equal(webp.toString('ascii',0,4),'RIFF',name);
    assert.equal(webp.toString('ascii',8,12),'WEBP',name);
    assert.equal(webp.toString('ascii',12,16),'VP8X',name);
    assert.equal(webp.readUIntLE(24,3)+1,900,name);
    assert.equal(webp.readUIntLE(27,3)+1,sheet==='final'?1200:900,name);
    assert.ok(allow.includes('!/'+name),name);
    assert.ok(sw.includes("'./"+name+"'"),name);
    assert.ok(css.includes('url("./'+name+'")'),name);
  }
});

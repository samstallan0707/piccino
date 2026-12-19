import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
test('preparation is an authenticated API, only public UI assets are cached and previous bindings are intact',()=>{
  const config=JSON.parse(read('wrangler.jsonc'));
  assert.ok(config.r2_buckets.some(b=>b.binding==='MEMORIES'&&b.bucket_name==='piccino-memories'));
  assert.ok(config.d1_databases.some(b=>b.binding==='DB'&&b.database_name==='piccino-db'));
  assert.ok(config.assets.run_worker_first.includes('/api/*'));
  assert.match(read('.assetsignore'),/^!\/preparation-ui\.js$/m);
  assert.match(read('index.html'),/src="\.\/preparation-ui\.js"/);
  assert.match(read('sw.js'),/'\.\/preparation-ui\.js'/);
  assert.doesNotMatch(read('sw.js'),/['"]\/api\/preparation['"]/);
  assert.match(read('worker.mjs'),/if\(path==='\/api\/preparation'\)return account\(request,env,'preparation'\)/);
});

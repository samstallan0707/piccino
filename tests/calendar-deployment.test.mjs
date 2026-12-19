import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
test('deployment keeps the existing private memories R2 binding and DB, with calendar UI in the static allowlist',()=>{
  const config=JSON.parse(read('wrangler.jsonc'));
  assert.ok(config.r2_buckets.some(b=>b.binding==='MEMORIES'&&b.bucket_name==='piccino-memories'));
  assert.ok(config.d1_databases.some(b=>b.binding==='DB'&&b.database_name==='piccino-db'));
  assert.ok(config.assets.run_worker_first.includes('/api/*'));
  assert.match(read('.assetsignore'),/^!\/calendar-ui\.js$/m);
  assert.match(read('index.html'),/src="\.\/calendar-ui\.js"/);
  assert.match(read('sw.js'),/'\.\/calendar-ui\.js'/);
  assert.doesNotMatch(read('sw.js'),/['"]\/api\/calendar['"]/);
  assert.match(read('worker.mjs'),/if\(path==='\/api\/calendar'\)return account\(request,env,'calendar'\)/);
});

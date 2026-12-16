import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, matchesFor } from '../partner.mjs';

const ratings=['love','like','maybe','dislike'];
for(const a of ratings)for(const b of ratings)test('classify '+a+'/'+b,()=>{
  const expected=a==='dislike'||b==='dislike'?null:a==='love'&&b==='love'?'love':a==='maybe'||b==='maybe'?'potential':'match';
  assert.equal(classify(a,b),expected);
});
test('missing ratings produce no match',()=>{assert.equal(classify('love',undefined),null);assert.deepEqual(matchesFor('{"votes":{"seed:amelia":"love"}}',null),[])});
test('only mutual non-disliked names are disclosed, with caller perspective',()=>{
  const a=JSON.stringify({votes:{'seed:amelia':'love','seed:isla':'dislike','seed:olivia':'like','seed:evie':'maybe','custom:1':'love'},custom:[{id:'custom:1',name:'Élodie',gender:'Girl'}]});
  const b=JSON.stringify({votes:{'seed:amelia':'love','seed:isla':'love','seed:olivia':'maybe','seed:other':'love','custom:2':'like'},custom:[{id:'custom:2',name:'E\u0301LODIE',gender:'Girl'}]});
  const result=matchesFor(a,b);
  assert.equal(result.length,3);
  assert.ok(!result.some(m=>['isla','evie','other'].includes(m.key)));
  assert.equal(result.find(m=>m.key==='élodie').category,'match');
  assert.equal(matchesFor(b,a).find(m=>m.key==='olivia').you,'maybe');
});

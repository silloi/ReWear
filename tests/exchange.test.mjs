import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import worker from '../exchange-worker.mjs';

const origin = 'https://campus.example';
const device = () => randomBytes(32).toString('hex');

function session(mode) {
  const objects = new Map();
  const BUCKET = {
    async get(k) {
      const obj = objects.get(k);
      return obj && {etag: obj.etag, json: async () => JSON.parse(obj.text)};
    },
    async put(k, text, {onlyIf}) {
      const old = objects.get(k);
      if (onlyIf.etagMatches && old?.etag !== onlyIf.etagMatches) return null;
      if (onlyIf.etagDoesNotMatch === '*' && old) return null;
      const obj = {text, etag: randomUUID()};
      objects.set(k, obj);
      return obj;
    }
  };
  const seller = device(), buyer = device(), visitor = device();
  const nonce = randomBytes(16).toString('hex');
  const id = createHash('sha256').update('listing:' + seller + ':' + nonce).digest('hex').slice(0,32);
  async function send(device, op, rev, extra = {}, expected = 200) {
    const response = await worker.fetch(new Request(origin+'/api/exchange', {
      method: 'POST', headers:{origin, 'content-type':'application/json'},
      body: JSON.stringify({id, device, op, rev, ...extra})
    }), {BUCKET});
    const reply = await response.json();
    assert.equal(response.status, expected, JSON.stringify(reply));
    return reply;
  }
  const create = () => send(seller, 'create', 0, {
    nonce, item:{mode, name:'Campus tee', sample:true, price:350, paid:2500, score:85}
  });
  return {send, create, seller, buyer, visitor};
}

for (const [mode, final] of [['Sell','Sold'], ['Swap','Exchanged'], ['Give away','Given away']]) {
  test(mode + ' requires agreement and both confirmations', async () => {
    const {send, create, seller, buyer, visitor} = session(mode);
    const listing = await create();
    assert.equal(listing.item.price, mode==='Sell' ? 350 : 0);
    assert.ok(!('paid' in listing.item));
    await send(seller,'reserve',1,{},409);
    const reserved = await send(buyer,'reserve',1);
    assert.equal(reserved.status,'Reserved');
    await send(visitor,'reserve',1,{},409);
    await send(seller,'confirm',2,{},409);
    const day = new Date(Date.now() + 33 * 3600000).toISOString().slice(0,10);
    await send(buyer,'propose',2,{day,place:'APU Library entrance',time:'12:15'});
    assert.equal((await send(visitor,'read')).plan, null);
    await send(buyer,'accept',3,{},409);
    await send(seller,'accept',3);
    assert.equal((await send(seller,'confirm',4)).status,'Reserved');
    await send(buyer,'confirm',4,{},409);
    assert.equal((await send(buyer,'confirm',5)).status,final);
    assert.equal((await send(seller,'read')).status,final);
  });
}
test('cancellation opens the listing again and removal expires it', async () => {
  const {send,create,seller,buyer} = session('Sell');
  await create();
  await send(buyer,'reserve',1);
  await send(seller,'remove',2,{},409);
  assert.equal((await send(buyer,'cancel',2)).status,'Available');
  await send(seller,'remove',3);
  await send(buyer,'read',4,{},410);
});

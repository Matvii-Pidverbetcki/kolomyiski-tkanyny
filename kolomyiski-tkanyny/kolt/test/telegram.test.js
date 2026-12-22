'use strict';
const os = require('node:os'), path = require('node:path'), fs = require('node:fs'), http = require('node:http');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-'));
const test = require('node:test'), assert = require('node:assert/strict');
test('замовлення надсилається в Telegram, чужий чат даних не бачить', async () => {
  const got = [];
  const mock = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { got.push(JSON.parse(b)); r.end('{"ok":true,"result":{}}'); }); });
  await new Promise(r => mock.listen(0, r));
  Object.assign(process.env, { TELEGRAM_BOT_TOKEN: 'test', TELEGRAM_CHAT_ID: '111', TELEGRAM_API: 'http://localhost:' + mock.address().port });
  const { db } = require('../db'), tg = require('../telegram');
  db.prepare("INSERT INTO orders(number,name,phone,city,delivery,total_kop) VALUES('KT-000001','Іван','+380501112233','Коломия','pickup',28000)").run();
  await tg.newOrder('KT-000001');
  assert.equal(got[0].chat_id, '111'); assert.match(got[0].text, /Іван/); assert.match(got[0].text, /280,00/);
  assert.match(tg.reply('111', '/orders'), /Іван/); assert.doesNotMatch(tg.reply('999', '/orders'), /Іван/);
  mock.close();
});

'use strict';
// Бот «Коломийські тканини замовлення». Змінні: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID (кілька — через кому).
const { db } = require('./db');
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const CHATS = (process.env.TELEGRAM_CHAT_ID || '').split(',').map(s => s.trim()).filter(Boolean);
const API = process.env.TELEGRAM_API || 'https://api.telegram.org';
const STATUS = { new: 'Нове', confirmed: 'Підтверджене', processing: 'Обробляється', shipped: 'Відправлене', done: 'Виконане', cancelled: 'Скасоване' };
const DELIVERY = { nova_poshta: 'Нова пошта', ukrposhta: 'Укрпошта', pickup: 'Самовивіз' };
const money = k => (k / 100).toFixed(2).replace('.', ',') + ' грн';

async function call(method, body) {
  const r = await fetch(`${API}/bot${TOKEN}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(40000) });
  const j = await r.json(); if (!j.ok) throw new Error(j.description || 'Telegram error'); return j.result;
}
const send = (chat_id, text) => call('sendMessage', { chat_id, text: text.slice(0, 4000) });
// Помилка Telegram не повинна ламати замовлення
async function notify(text) { if (!TOKEN) return; for (const c of CHATS) await send(c, text).catch(e => console.error('Telegram:', e.message)); }

function orderText(o) {
  const items = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id);
  return [`Замовлення ${o.number} — ${STATUS[o.status]}`, '', `Ім'я: ${o.name}`, `Телефон: ${o.phone}`, o.email && `Email: ${o.email}`,
    `Місто: ${o.city}`, `Доставка: ${DELIVERY[o.delivery]}${o.address ? ', ' + o.address : ''}`, o.comment && `Коментар: ${o.comment}`, '',
    ...items.map(i => `• ${i.product_name} (${i.variant_label}) — ${i.qty} ${i.unit} × ${money(i.unit_price_kop)}`), '', `Разом: ${money(o.total_kop)}`].filter(x => x !== false && x !== '' || x === '').join('\n');
}
const newOrder = number => { const o = db.prepare('SELECT * FROM orders WHERE number=?').get(number); return o ? notify('🔔 Нове замовлення!\n\n' + orderText(o)) : null; };
const newMessage = m => notify(`✉️ Нове звернення (${m.kind === 'wholesale' ? 'опт' : 'контакти'})\n\nІм'я: ${m.name}\nТелефон: ${m.phone}\n\n${m.message}`);

const HELP = 'Команди:\n/orders — останні 10 замовлень\n/new — нові замовлення\n/order 1 — деталі замовлення №1';
function reply(chat, text) {
  if (!CHATS.includes(chat)) return `Ваш chat id: ${chat}\nДодайте його в TELEGRAM_CHAT_ID, щоб отримувати замовлення.`;
  const [cmd, arg] = text.trim().split(/\s+/);
  if (cmd === '/orders' || cmd === '/new') {
    const rows = db.prepare(`SELECT * FROM orders ${cmd === '/new' ? "WHERE status='new'" : ''} ORDER BY id DESC LIMIT 10`).all();
    return rows.length ? rows.map(o => `№${o.id} · ${STATUS[o.status]} · ${o.name} · ${o.phone} · ${money(o.total_kop)}`).join('\n') + '\n\nДеталі: /order НОМЕР' : 'Замовлень немає.';
  }
  if (cmd === '/order') { const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(String(arg || '').replace(/\D/g, '')) || 0); return o ? orderText(o) : 'Не знайдено. Приклад: /order 1'; }
  return HELP;
}
async function start() {
  if (!TOKEN) return console.log('Telegram-бот вимкнений (немає TELEGRAM_BOT_TOKEN).');
  let offset = 0; console.log('Telegram-бот запущений.');
  for (;;) {
    try {
      for (const u of await call('getUpdates', { offset, timeout: 30, allowed_updates: ['message'] })) {
        offset = u.update_id + 1;
        const m = u.message; if (m?.text && m.chat.type === 'private') await send(m.chat.id, reply(String(m.chat.id), m.text));
      }
    } catch (e) { console.error('Telegram:', e.message); await new Promise(r => setTimeout(r, 5000)); }
  }
}
module.exports = { newOrder, newMessage, reply, start };

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WAMessage } from 'baileys';
import { Store } from './db.js';
import { canonicalJid, describeMessage, isIgnoredJid, toJid } from './messages.js';

const msg = (message: WAMessage['message']): WAMessage => ({ key: { id: 'X', remoteJid: '1@s.whatsapp.net' }, message });

test('describeMessage: texto, multimedia y mensajes silenciosos', () => {
  assert.deepEqual(describeMessage(msg({ conversation: 'hola' })), { body: 'hola', type: 'text' });
  assert.deepEqual(describeMessage(msg({ extendedTextMessage: { text: 'link' } })), { body: 'link', type: 'text' });
  assert.deepEqual(describeMessage(msg({ imageMessage: { caption: 'foto' } })), { body: 'Imagen: foto', type: 'image' });
  assert.deepEqual(describeMessage(msg({ audioMessage: {} })), { body: 'Audio', type: 'audio' });
  assert.equal(describeMessage(msg({ reactionMessage: { text: '👍' } })), null);
  assert.equal(describeMessage(msg({ protocolMessage: {} })), null);
  assert.equal(describeMessage(msg(null)), null);
});

test('canonicalJid prefiere el número sobre el LID para no duplicar chats', () => {
  const noMap = () => undefined;
  assert.equal(canonicalJid({ remoteJid: '5491148231907@s.whatsapp.net' }, noMap), '5491148231907@s.whatsapp.net');
  assert.equal(canonicalJid({ remoteJid: '123@lid', remoteJidAlt: '5491148231907@s.whatsapp.net' }, noMap), '5491148231907@s.whatsapp.net');
  assert.equal(canonicalJid({ remoteJid: '123@lid' }, () => '5491100000000@s.whatsapp.net'), '5491100000000@s.whatsapp.net');
  assert.equal(canonicalJid({ remoteJid: '123@lid' }, noMap), '123@lid');
  assert.equal(canonicalJid({ remoteJid: '120363@g.us' }, noMap), '120363@g.us');
});

test('toJid acepta números con formato y rechaza basura', () => {
  assert.equal(toJid('+54 9 11 4823-1907'), '5491148231907@s.whatsapp.net');
  assert.equal(toJid('120363@g.us'), '120363@g.us');
  assert.equal(toJid('abc'), null);
});

test('isIgnoredJid descarta estados, canales y difusiones', () => {
  assert.equal(isIgnoredJid('status@broadcast'), true);
  assert.equal(isIgnoredJid('123@newsletter'), true);
  assert.equal(isIgnoredJid('5491148231907@s.whatsapp.net'), false);
});

test('Store: chats ordenados, no leídos, filtros y paginación de mensajes', () => {
  const store = new Store(':memory:');
  store.createSession('s1', 'ventas', null);
  const a = '5491111111111@s.whatsapp.net';
  const b = '5492222222222@s.whatsapp.net';

  store.upsertContact('s1', a, 'Lucía Ferreyra', null);
  const base = { fromMe: false, sender: null, senderName: null, type: 'text', status: 0 };
  assert.equal(store.saveMessage('s1', { ...base, id: 'm1', chatJid: a, body: 'viejo', timestamp: 1000 }), true);
  assert.equal(store.saveMessage('s1', { ...base, id: 'm1', chatJid: a, body: 'viejo', timestamp: 1000 }), false, 'el mismo id no es nuevo');
  store.upsertChat('s1', a, { lastMessage: 'viejo', lastMessageAt: 1000 });
  store.upsertChat('s1', b, { lastMessage: 'nuevo', lastMessageAt: 2000 });
  store.upsertChat('s1', a, { lastMessage: 'desordenado', lastMessageAt: 500 }); // llega tarde: no pisa

  const all = store.listChats('s1');
  assert.equal(all.total, 2);
  assert.deepEqual(all.items.map(c => c.jid), [b, a]);
  assert.equal(all.items[1]?.lastMessage, 'viejo');
  assert.equal(all.items[1]?.name, 'Lucía Ferreyra');
  assert.equal(all.items[0]?.name, '5492222222222');

  assert.deepEqual(store.listChats('s1', { filter: 'contacts' }).items.map(c => c.jid), [a]);
  assert.deepEqual(store.listChats('s1', { filter: 'others' }).items.map(c => c.jid), [b]);
  assert.deepEqual(store.listChats('s1', { search: 'lucía' }).items.map(c => c.jid), [a]);
  assert.deepEqual(store.listChats('s1', { search: '2222' }).items.map(c => c.jid), [b]);

  store.incrementUnread('s1', a);
  store.incrementUnread('s1', a);
  assert.equal(store.getChat('s1', a)?.unread, 2);
  store.upsertChat('s1', a, { name: 'x' }); // un upsert sin unread no lo resetea
  assert.equal(store.getChat('s1', a)?.unread, 2);
  store.markChatRead('s1', a);
  assert.equal(store.getChat('s1', a)?.unread, 0);

  for (let i = 2; i <= 5; i++) store.saveMessage('s1', { ...base, id: `m${i}`, chatJid: a, body: `#${i}`, timestamp: 1000 + i });
  const last = store.listMessages('s1', a, { limit: 2 });
  assert.deepEqual(last.map(m => m.id), ['m4', 'm5'], 'los más recientes, en orden cronológico');
  assert.deepEqual(store.listMessages('s1', a, { limit: 2, before: 1004 }).map(m => m.id), ['m2', 'm3']);

  assert.equal(store.updateMessageStatus('s1', 'm5', 4)?.status, 4);
  assert.equal(store.updateMessageStatus('s1', 'm5', 2)?.status, 4, 'el estado nunca retrocede');

  store.deleteSession('s1');
  assert.equal(store.listChats('s1').total, 0, 'borrar la sesión borra en cascada');
  store.close();
});

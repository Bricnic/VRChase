import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { createGameServer } from '../src/host/server.js';
import { createSnapshotReceiver } from '../src/shared/sync.js';

function mailbox(url) {
  const socket = new WebSocket(url);
  const messages = [];
  socket.on('message', data => messages.push(JSON.parse(data)));
  async function next(predicate) {
    const deadline = performance.now() + 2500;
    do {
      const index = messages.findIndex(predicate);
      if (index >= 0) return messages.splice(index, 1)[0];
      await new Promise(resolve => setTimeout(resolve, 10));
    } while (performance.now() < deadline);
    throw new Error('The host did not send the expected message.');
  }
  const byType = type => next(message => message.type === type);
  const send = value => socket.send(JSON.stringify(value));
  return { socket, messages, next, byType, send };
}

test('offline host lifecycle and authoritative sync over loopback', async t => {
  const server = createGameServer();
  server.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => {
    server.closeSessions();
    server.close(resolve);
  }));
  await once(server, 'listening');
  const origin = `127.0.0.1:${server.address().port}`;
  const health = await fetch(`http://${origin}/health`);
  assert.equal(await health.text(), 'ok');
  const url = `ws://${origin}/session`;
  const desktop = mailbox(url);
  const hunter = mailbox(url);
  const visitor = mailbox(url);
  await Promise.all([desktop.byType('hello'), hunter.byType('hello'), visitor.byType('hello')]);
  desktop.send({ type: 'host' });
  const host = await desktop.byType('joined');
  assert.equal(host.role, 'host');
  assert.match(host.code, /^[A-Z]{4}$/);
  assert.deepEqual((await desktop.byType('snapshot')).snapshot.players, []);

  hunter.send({ type: 'join', code: '0000' });
  assert.equal((await hunter.byType('error')).reason, 'not-found');
  hunter.send({ type: 'join', code: host.code.toLowerCase() });
  const joining = await hunter.byType('joined');
  assert.equal(joining.role, 'hunter');
  const initial = await hunter.byType('snapshot');
  assert.equal(initial.snapshot.players[0].id, joining.id);
  assert.equal((await desktop.byType('snapshot')).snapshot.players[0].id, joining.id);

  hunter.send({ type: 'signal', description: { type: 'offer', sdp: 'm0-test-offer' } });
  const offer = await desktop.byType('signal');
  assert.equal(offer.peerId, joining.id);
  assert.equal(offer.description.sdp, 'm0-test-offer');
  desktop.send({ type: 'signal', peerId: offer.peerId, description: { type: 'answer', sdp: 'm0-test-answer' } });
  assert.equal((await hunter.byType('signal')).description.sdp, 'm0-test-answer');

  const spawn = initial.snapshot.players[0];
  hunter.send({ type: 'move', seq: 1, strafe: 0, forward: 1, yaw: spawn.yaw, x: 10000 });
  const receiver = createSnapshotReceiver();
  receiver(initial);
  let player;
  await hunter.next(message => {
    const state = receiver(message);
    player = state?.players[0];
    return player?.ackSeq === 1;
  });
  assert.ok(Math.hypot(player.x - spawn.x, player.z - spawn.z) > 0);
  assert.ok(Math.abs(player.x) < 100);

  desktop.socket.close();
  await hunter.byType('room-ended');
  visitor.send({ type: 'join', code: host.code });
  assert.equal((await visitor.byType('error')).reason, 'not-found');
});

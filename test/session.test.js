import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { createGameServer } from '../src/host/server.js';
import { FIRST_CHASE_LAYOUT } from '../src/shared/chase-layout.js';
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

test('hunters receive sequential numbers and optional names are disambiguated per room', async t => {
  const server = createGameServer();
  server.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => {
    server.closeSessions();
    server.close(resolve);
  }));
  await once(server, 'listening');
  const url = `ws://127.0.0.1:${server.address().port}/session`;
  const host = mailbox(url);
  const hunters = Array.from({ length: 4 }, () => mailbox(url));
  await Promise.all([host, ...hunters].map(client => client.byType('hello')));
  host.send({ type: 'host' });
  const { code } = await host.byType('joined');
  hunters[3].send({ type: 'join', code: '0000' });
  await hunters[3].byType('error');
  const requests = ['  Jules  ', 'jules', 'Jules', undefined];
  const expected = ['Jules', 'jules (1)', 'Jules (2)', ''];
  for (const [index, hunter] of hunters.entries()) {
    hunter.send({ type: 'join', code, name: requests[index], avatar: ['female', 'invalid'][index] });
    const { id, name, avatar } = await hunter.byType('joined');
    assert.equal(id, String(index + 1));
    assert.equal(name, expected[index]);
    assert.equal(avatar, index === 0 ? 'female' : 'male');
  }
  const { snapshot } = await host.next(message => message.type === 'snapshot' && message.snapshot.players.length === 4);
  assert.deepEqual(snapshot.players.map(player => [player.id, player.name ?? '']),
    expected.map((name, index) => [String(index + 1), name]));
  assert.equal(snapshot.players[0].avatar, 'female');
  assert.equal(snapshot.players[1].avatar, undefined);

  host.send({ type: 'leave' });
  await Promise.all([host, ...hunters].map(client => client.byType('room-ended')));
  host.send({ type: 'host' });
  const nextRoom = await host.byType('joined');
  hunters[0].send({ type: 'join', code: nextRoom.code, name: 'Jules' });
  const nextHunter = await hunters[0].byType('joined');
  assert.equal(nextHunter.id, '5');
  assert.equal(nextHunter.name, 'Jules');
});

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

test('M1 host owns start and release, then both hunters receive the same banked result', async t => {
  const level = {
    id: 'first-chase-network-test', name: 'First Chase',
    bounds: { minX: -8, maxX: 8, minZ: -8, maxZ: 8 },
    spawns: [{ x: -2, z: 0, yaw: 0 }, { x: 2, z: 0, yaw: 0 }],
    obstacles: [],
  };
  const server = createGameServer({ level, chaseLayout: {
    ...FIRST_CHASE_LAYOUT, treasure: { x: -2, z: 0 }, exit: { x: -2, z: -0.85, radius: 0.3 },
    release: { x: 5, z: -6 },
  } });
  server.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => {
    server.closeSessions();
    server.close(resolve);
  }));
  await once(server, 'listening');
  const url = `ws://127.0.0.1:${server.address().port}/session`;
  const desktop = mailbox(url);
  const first = mailbox(url);
  const second = mailbox(url);
  await Promise.all([desktop.byType('hello'), first.byType('hello'), second.byType('hello')]);
  desktop.send({ type: 'host' });
  const { code } = await desktop.byType('joined');
  desktop.send({ type: 'start-round' });
  await desktop.byType('game-notice');
  first.send({ type: 'join', code });
  const hunter = await first.byType('joined');
  second.send({ type: 'join', code });
  await second.byType('joined');
  const getChase = (client, predicate) => client.next(message =>
    message.type === 'snapshot' && predicate(message.snapshot.chase));
  await getChase(desktop, chase => chase.round.phase === 'lobby');
  desktop.send({ type: 'start-round' });
  await getChase(first, chase => chase.round.phase === 'live');
  second.send({ type: 'release-brute' });
  second.send({ type: 'interact' });
  first.send({ type: 'interact' });
  const claimed = await getChase(desktop, chase => chase.treasure.mode === 'carried');
  assert.equal(claimed.snapshot.chase.brute, null);
  assert.equal(claimed.snapshot.chase.treasure.carrierId, hunter.id);
  desktop.send({ type: 'release-brute' });
  await getChase(second, chase => chase.brute !== null);
  first.send({ type: 'move', seq: 1, strafe: 0, forward: 1, yaw: 0 });
  const results = await Promise.all([desktop, first, second].map(client =>
    getChase(client, chase => chase.round.phase === 'results')));
  const round = results[0].snapshot.chase.round;
  assert.equal(round.winner, 'hunters');
  assert.equal(round.banked, 1);
  assert.deepEqual(results.map(result => result.snapshot.chase.round), [round, round, round]);

  second.send({ type: 'leave' });
  await desktop.next(message => message.type === 'snapshot' && message.snapshot.chase.round.phase === 'results' &&
    message.snapshot.players.length === 1);
  desktop.send({ type: 'start-round' });
  const solo = await getChase(first, chase => chase.round.phase === 'live' && chase.round.id === 2);
  assert.equal(solo.snapshot.players.length, 1);
});

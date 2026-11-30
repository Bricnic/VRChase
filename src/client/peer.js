function localDescription(peer) {
  if (peer.iceGatheringState === 'complete') return Promise.resolve(peer.localDescription.toJSON());
  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      peer.removeEventListener('icegatheringstatechange', check);
      const description = peer.localDescription;
      if (description) resolve(description.toJSON());
      else reject(new Error('ICE gathering ended without a local description.'));
    };
    const check = () => { if (peer.iceGatheringState === 'complete') finish(); };
    const timer = setTimeout(finish, 3500);
    peer.addEventListener('icegatheringstatechange', check);
    check();
  });
}

export function createPeerBridge({ role, send, onDelta, onStatus }) {
  if (!globalThis.RTCPeerConnection) {
    return { receiveSignal() {}, broadcast() {}, remove() {}, destroy() {} };
  }
  const peers = new Map();
  let destroyed = false;
  let active = false;

  function setActive(next) {
    if (destroyed || role !== 'hunter' || next === active) return;
    active = next;
    send({ type: 'fast-path', active });
    onStatus(active);
  }

  function remove(peerId) {
    const record = peers.get(peerId);
    if (!record) return;
    peers.delete(peerId);
    record.channel?.close();
    record.peer.close();
    setActive(false);
  }

  function create(peerId) {
    remove(peerId);
    const peer = new RTCPeerConnection({ iceServers: [] });
    const record = { peer, channel: null };
    peers.set(peerId, record);
    peer.addEventListener('connectionstatechange', () => {
      if (peers.get(peerId) === record && ['failed', 'disconnected'].includes(peer.connectionState)) {
        remove(peerId);
      }
    });
    return record;
  }

  function bind(record, channel) {
    record.channel = channel;
    if (role !== 'hunter') return;
    channel.addEventListener('open', () => {
      if (peers.get('host') === record) setActive(true);
    });
    channel.addEventListener('close', () => {
      if (peers.get('host') === record) setActive(false);
    });
    channel.addEventListener('message', event => {
      try { onDelta(JSON.parse(event.data)); } catch { /* The next checkpoint recovers. */ }
    });
  }

  async function sendDescription(peerId, record) {
    const description = await localDescription(record.peer);
    if (peers.get(peerId) === record && !destroyed) send({ type: 'signal', peerId, description });
  }

  async function receiveSignal({ peerId, description }) {
    if (destroyed) return;
    if (role === 'host' && description.type === 'offer') {
      try {
        const record = create(peerId);
        const { peer } = record;
        peer.ondatachannel = event => bind(record, event.channel);
        await peer.setRemoteDescription(description);
        await peer.setLocalDescription(await peer.createAnswer());
        await sendDescription(peerId, record);
      } catch { remove(peerId); }
    } else if (role === 'hunter' && description.type === 'answer') {
      try { await peers.get('host')?.peer.setRemoteDescription(description); } catch { remove('host'); }
    }
  }

  async function offer() {
    try {
      const record = create('host');
      const { peer } = record;
      bind(record, peer.createDataChannel('world-deltas', { ordered: false, maxRetransmits: 0 }));
      await peer.setLocalDescription(await peer.createOffer());
      await sendDescription('host', record);
    } catch { remove('host'); }
  }

  if (role === 'hunter') void offer();
  return {
    receiveSignal,
    remove,
    broadcast(message) {
      const data = JSON.stringify(message);
      for (const { channel } of peers.values()) {
        if (channel?.readyState === 'open' && channel.bufferedAmount < 16 * 1024) {
          try { channel.send(data); } catch { /* The reliable checkpoint still arrives. */ }
        }
      }
    },
    destroy() {
      destroyed = true;
      for (const peerId of peers.keys()) remove(peerId);
    },
  };
}

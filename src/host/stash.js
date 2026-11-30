import { createTreasure } from './treasure.js';

export function createStash(layout) {
  const anchors = layout.treasures ?? [{ id: 'sunstone', ...layout.treasure }];
  const items = anchors.map(({ id, x, z }) => ({ id, anchor: { x, z }, state: createTreasure({ x, z }, layout.exit) }));
  const carried = id => items.find(item => item.state.snapshot().carrierId === id);
  return {
    count: items.length,
    reset: () => items.forEach(item => item.state.reset()),
    pickUp(id, position) {
      if (carried(id)) return false;
      return items.some(item => item.state.snapshot().mode === 'ground' && item.state.pickUp(id, position));
    },
    drop: (id, position) => Boolean(carried(id)?.state.drop(id, position)),
    bank: (id, position) => Boolean(carried(id)?.state.bank(id, position)),
    snapshot(players) {
      return items.map(({ id, anchor, state }) => {
        const loot = state.snapshot();
        const carrier = players.get(loot.carrierId)?.position;
        return { id, anchor, ...loot, ...(carrier ? { x: carrier.x, z: carrier.z } : {}) };
      });
    },
  };
}

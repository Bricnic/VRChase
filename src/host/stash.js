import { createTreasure } from './treasure.js';
import { handTouchesGem, isGemInChest } from '../shared/gem-reach.js';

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
    touch(id, { gemId, from, to }) {
      if (carried(id)) return false;
      const item = items.find(item => item.id === gemId);
      if (!item) return false;
      const gem = { ...item.state.snapshot(), anchor: item.anchor };
      return isGemInChest(gem) && handTouchesGem(from, to, gem) && item.state.pickUp(id, gem);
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

import { DUNGEON_GRID_STEP } from '../shared/dungeon-grid.js';

export function mountDungeonControls(container, { onSelection }) {
  const panel = document.createElement('section');
  panel.className = 'dungeon-controls';
  panel.hidden = true;
  const title = document.createElement('h2');
  title.textContent = 'Dungeon layout';
  const label = document.createElement('label');
  label.textContent = 'Piece to move';
  const picker = document.createElement('select');
  label.append(picker);
  const hint = document.createElement('p');
  hint.textContent = `Select a piece, then click its new position on the ${DUNGEON_GRID_STEP} m grid.`;
  panel.append(title, label, hint);
  container.append(panel);

  let pieces = [];
  picker.addEventListener('change', () => onSelection(pieces[picker.selectedIndex - 1] ?? null));

  function update(level, chase) {
    panel.hidden = chase?.round.phase !== 'lobby';
    if (panel.hidden || pieces.length) return;
    picker.add(new Option('Choose a piece', ''));
    const groups = [
      ['Walls', level.obstacles.map(wall => ({ kind: 'wall', id: wall.id, name: wall.id.replaceAll('-', ' ') }))],
      ['Treasure chests', chase.treasures.map(gem => ({ kind: 'chest', id: gem.id, name: gem.id }))],
      ['Hunter spawns', level.spawns.map((_, id) => ({ kind: 'spawn', id, name: `Spawn ${id + 1}` }))],
      ['Extraction', [{ kind: 'exit', id: 0, name: 'Exit portal' }]],
    ];
    for (const [groupName, entries] of groups) {
      const group = document.createElement('optgroup');
      group.label = groupName;
      for (const piece of entries) {
        pieces.push(piece);
        group.append(new Option(piece.name));
      }
      picker.append(group);
    }
  }

  return { update, destroy: () => panel.remove() };
}

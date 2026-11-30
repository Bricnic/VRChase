# VR Chase M0 framework

One desktop Node process advances the authoritative world in fixed steps. The Dungeon Master browser and the hunter browser draw the same snapshots. Hunter inputs carry a sequence, two bounded movement axes, and a yaw. Only the host commits positions. The headset camera follows the local XR pose inside a movable rig. Head position and orientation are never network-corrected.

Node 22.12+ is required. Run `npm ci`, `npm test`, and `npm run build` from your worktree. A workstream can import the interfaces below or use its own fixture. Keep files and test output in the worktree. The manager owns integration, `src/shared/protocol.js`, and live host and XR wiring.

## Shared data

- Coordinates are metres in Three.js Y-up space. The floor is at Y=0. Yaw zero faces negative Z and positive yaw turns left. Collision boxes and spawns use the XZ plane.
- A level has `{ id, name, bounds:{minX,maxX,minZ,maxZ}, spawns:[{x,z,yaw}], obstacles:[{id,x,z,width,depth,height}] }`. Each obstacle is axis-aligned and centred at `(x,z)`.
- A complete snapshot has `{tick, players:[{id,x,z,yaw,ackSeq}]}`. `tick` increases each fixed simulation step. `ackSeq` is the latest simulated input sequence for that player. Consumers can ignore stale ticks. A delta replaces and removes players by stable ID.
- Initial M0 budgets are 72 fps sustained, 13.8 ms total frame time, fewer than 120 draw calls per eye, and fewer than 400k visible triangles. The test scene uses opaque geometry, no dynamic shadows, and no mandatory external resources.

## Work packages

| Owner area | Files | Contract |
| --- | --- | --- |
| Tuning A1 | `src/shared/tuning.js`, `test/tuning.test.js` | Export `DEFAULT_TUNING` and `validateTuning(overrides = {})` returning validated settings with defaults. Settings are `tickHz:20`, `walkSpeed:3`, `playerRadius:0.25`, `maxHunters:4`, and `inputTimeoutMs:400`. Fail unknown keys and values outside sensible ranges. |
| Level A5 | `src/shared/level.js`, `test/level.test.js` | Export `GRAYBOX_LEVEL` and `loadLevel(data = GRAYBOX_LEVEL)` returning an independent validated level. Use 2+ distinct reachable spawns and a few low-poly obstacle boxes. Reject malformed bounds, spawns, and obstacles. |
| Room codes J1–J2 | `src/host/rooms.js`, `test/rooms.test.js` | Export `ROOM_CODE_ALPHABET`, `isRoomCode(value)`, and `createRoomRegistry({maxHunters=4, ttlMs=14400000, now=Date.now}={})`. Registry methods `create(hostId)` returns a room with `code` and `hostId`, `lookup(code)` returns the room or `null`, `join(code,playerId)` returns `{ok:true,room}` or `{ok:false,reason}` with `not-found`/`full`, `leave(code,playerId)` removes hunter membership, and `close(code,hostId)` returns boolean. Normalize letter case and make expiry testable. |
| Lobby N1/J3 | `src/client/lobby.js`, `src/client/lobby.css` and optional `test/lobby.test.js` | Export `mountLobby(container,{onHost,onJoin,onEnterVr})` returning `{update(state)}`. `onJoin(code)` takes a four-letter code. State supports `{role:'idle'|'host'|'hunter',code='',message='',canEnterVr=false,connecting=false}`. Show desktop hosting, code join, sharing code, messages, and a VR enter button. Keep HTML UI outside the XR scene. |
| Desktop map D1 preview | `src/client/map-view.js` and optional `test/map-view.test.js` | Export `createMapView(container,level)` returning `{render(snapshot),destroy()}`. Build a standalone top-down graybox map from shared level and snapshot data. Provide readable player markers and orientation, adapt to desktop resizing, and accept empty snapshots. Use a canvas or DOM without a second Three.js renderer. |

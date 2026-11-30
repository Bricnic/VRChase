# VR Chase

A desktop Dungeon Master hosts an authoritative world that hunters enter in VR. The default M2 scenario is Cold Mines, with a campfire, heat, traps, a brute, treasure, and extraction. One hunter is enough to start.

The [visual asset register](docs/visual-assets.md) lists the original models and the Poly Haven materials shipped with the game.

Cold Mines has three chests. Return each gem to the cyan extraction ring to win. The Dungeon Master selects a monster type, chooses **Place monster**, and clicks clear floor on the map during setup or live play. In VR, swing a controller within reach to fend off hounds and knock back skeletons. On desktop, press **F**. Use all four arrow keys to look around.

## Run on desktop

Use Node 22.12 or newer.

```powershell
npm ci
npm test
npm run build
npm start
```

Open `http://localhost:4173` in two tabs. In the first, select **Host game**. Join from the second using the displayed code. Use WASD and the arrow keys to check that the host map follows the hunter. **End room** returns hunters to the join screen. The game plays UI, event, cave ambience, and proximity-driven chase music; the toolbar **Mute** button silences it. All shipped audio is CC0 — see `src/client/audio/CREDITS.md`.

## M2 manual Quest 2 test

Open the LAN address on desktop and Quest, create a room, and join as a hunter. Refresh both pages if they were open on the previous build. A second hunter can join before the Dungeon Master starts.

Set a name before joining if you want one. The server numbers hunters in join order. Duplicate names in the same room receive suffixes such as `(1)` and `(2)`.

1. Select **Start round**. In setup, select **Alarm** and click inside a highlighted zone on the map. The hunter waits in place until you select **Begin chase** or the 25-second setup timer expires.
2. Place a **Snare** during live play. The hunter can see a pink alarm and an amber snare, each with a floor ring showing the trigger area. Walk into each ring. The alarm chirps and reveals your position. The snare plays a lower cue and slows movement for 2.5 seconds. Spent traps turn gray.
3. Go through the entrance to the firepit in the first chamber. Pull the trigger or press **E** once while within reach, then stay close for five seconds. Check that the fire lights and that the heat reading rises.
4. Place a brute beyond the camp chamber. Keep the hunter at the fire until it approaches from the deeper tunnel. Leave the fire and check that heat falls again outside its warmth radius. Try placing a hound and a skeleton in a separate round.
5. For a full run, recover the gems from all three chests and return them to the cyan extraction ring. Check comfort during the tunnel turns and any respawn. If taking a performance sample, use the frame panel after exiting VR while still in the room.

To run the earlier arena, set `$env:VR_LEVEL = 'first-chase'` before starting the host. The default is `cold-mines`.

## M1 manual Quest 2 test

Use the LAN setup below. Open the room on a desktop and join as a hunter. One hunter is enough to start or replay the round. Add another hunter on a headset or in a desktop tab to check multiplayer behavior.

1. Start a round on the Dungeon Master map. Find the amber chest, then pull the VR trigger within reach of the gem. In a desktop hunter preview, press **E**. Confirm the other hunter cannot take the same treasure.
2. Release the brute from the Dungeon Master controls. Watch it pursue a hunter and route around obstacles. Let it catch the carrier once. Check that the gem drops at the catch location, the hunter briefly loses movement, and the respawn does not rotate the view.
3. Recover the treasure and walk into the cyan extraction ring to bank it. Squeeze the grip in VR or press **Q** on desktop if you need to drop it. Verify the hunters win and the same result appears on both hunters and the host.
4. Select **Play again** to verify the score, brute, and treasure reset. Note any discomfort while walking, turning, being caught, or respawning.

## M0 manual Quest 2 test

Use the same Wi-Fi network on the desktop and headset. Keep the router and Wi-Fi active and disconnect the network’s internet uplink for the offline test. Install dependencies and build before taking the network offline.

Start the Windows LAN test host from the project directory using your desktop Wi-Fi IPv4 address.

```powershell
npm run quest -- <desktop-wifi-ip>
```

This creates an ignored, self-signed development certificate for that LAN address and does not install it or change your firewall. Open the displayed HTTPS address on both devices. If the headset cannot use immersive WebXR after loading that development origin, retry with a certificate the headset trusts. You can supply that certificate and key as `VR_TLS_CERT` and `VR_TLS_KEY`, with `VR_HOST` set to the desktop’s LAN address, and run `npm start`. Meta also documents a USB localhost route for isolating headset and rendering issues. The USB route can prove immersion and comfort separately from the Wi-Fi gate. [Meta WebXR first steps](https://developers.meta.com/vr/documentation/web/webxr-first-steps/) · [Meta Browser debugging](https://developers.meta.com/vr/documentation/web/browser-remote-debugging/?device=QUEST)

1. Open the local address on the desktop and Quest with internet access off. Create a room on desktop. From the Quest, try a wrong code, then join using the displayed code.
2. Select **Enter VR**. Check that looking around responds directly to your head and the floor sits at the expected height. Use the left stick to walk and the right stick to snap turn. Confirm the desktop map follows the hunter and that collision stops thumbstick movement at walls.
3. Walk and turn around the graybox for at least one minute. Stop if you feel discomfort. On exit, record the FPS, lowest one-second FPS, worst frame, draw calls, and triangles displayed under the room panel. The meter excludes XR visibility pauses and reports unclassified gaps of five seconds or more separately. Target 72 fps sustained with no sustained drops. Use a headset performance capture if the result is borderline or the test feels uneven.
4. Record whether you saw **Direct LAN updates** or **WebSocket updates**. End the desktop room and verify that the headset returns to the join screen.

**M0 discovery scope.** After opening the desktop’s LAN address, room lookup and play are entirely local. This candidate uses a directory served by that address. Zero-configuration multicast discovery from the headset browser remains open.

The [framework contracts and work packages](docs/framework.md) describe the Muse handoff. Each major milestone needs a fresh manual Quest 2 test.

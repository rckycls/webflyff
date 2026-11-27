# Device testing and comparison with the Windows client

For the owner. This file has a part per piece:
- Piece 1, the viewer, first;
- [Piece 2: lobby](#piece-2-lobby), the login, channel and character screens;
- [Piece 3, milestone 1: the world](#piece-3-milestone-1-the-world);
- [Piece 3, milestone 2: collision and tap to walk](#piece-3-milestone-2-collision-and-tap-to-walk);
- [Piece 4, milestone 1: fighting and levelling](#piece-4-milestone-1-fighting-and-levelling);
- [Piece 4, milestone 2: skills](#piece-4-milestone-2-skills);
- [Piece 5, milestone 1: controls and layout](piece5-m1-checkpoint.md), accepted;
- [Piece 5, milestone 2: items](piece5-m2-checkpoint.md), awaiting owner checks.
- [The website: home, sign-up and /play](#the-website-home-sign-up-and-play) (2026-11-11), at the end.

From Piece 4 on, the game is played sideways: hold phones and tablets in landscape for every checklist in the client parts. See [Hold every device sideways](#hold-every-device-sideways).

Piece 1 has three jobs, none of which the automated tests can do for you:

1. [Take reference screenshots](#1-reference-screenshots-from-the-windows-client) in the Windows client and compare them with the viewer on the compare page.
2. [Run the viewer on your four devices](#2-run-the-viewer-on-your-devices) and fill in the results table.
3. Judge pass or fail on the weakest device against the [targets](#3-pass-and-fail).

The automated side is already there: `npm run test:e2e` (pictures, walking without missing ground, the 15 MB first-load budget) and `npm run test:soak` (the 10-minute walk, about 12 minutes). This file is for what only a person with the real devices and the real client can see.

## 0. Start the viewer

On the PC, in `FlyffWeb/`:

```
npm run dev:viewer
```

It needs the converted assets in `dist/assets` (`npm run convert`, about 7 minutes, once). It prints a `Local:` address for this PC (`http://localhost:5173/`) and one or more `Network:` addresses for other devices.

The server answers anyone on your network (`--host`), and it serves everything in `dist/assets`, including `report.json` with the folder paths of this PC. Run it on a trusted home network only, and stop it (`Ctrl` + `C`) when you are done testing.

## 1. Reference screenshots from the Windows client

The compare page is `http://localhost:5173/#/compare`. It lists four spots. Opening one shows the viewer standing on that spot next to your screenshot of the same view in the Windows client (one above the other on a narrow screen). A spot without a screenshot says `no screenshot yet: put apps/viewer/compare/refs/<spot>.png here`. The screenshots load only on the dev server (`npm run dev:viewer`), not on a production build in `npm run preview:viewer`.

### How to take each screenshot

- Same shape as the viewer's frame: run the client **windowed at 16:9** (for example 1280 x 720) and keep the **default camera distance**. Crop to the 3D view only (Windows Snipping Tool, `Win` + `Shift` + `S`), with no UI windows in the picture.
- The character stands still. Stand clear of NPCs, monsters and other players if you can: the viewer has none (out of scope: NPCs and monsters, effects, water animation, weather, sound, UI).
- **Time of day: noon.** The viewer's light is fixed at the client's noon light. If your server lets you set the game time, set it to 12:00; otherwise note the time of day, because shading will differ at other hours.
- Save each picture as a **PNG** named after the spot, in `apps/viewer/compare/refs/`:

| Spot | File | In the Windows client |
| --- | --- | --- |
| `character-male-default` | `compare/refs/character-male-default.png` | A new vagrant with no equipment, standing still, the whole body in view from the front (the character-select screen, or in the world with the camera turned to face the character). |
| `world-start` | `compare/refs/world-start.png` | Madrigal at the start the viewer uses: the world file's camera position, **x 5064, z 4096** (a ravine about 2 km west of Flaris), facing a little east of north (about 11 degrees from north). |
| `flaris-plaza` | `compare/refs/flaris-plaza.png` | Flaris town square: stand at **x 6968, z 3328** and face **south**. |
| `flaris-plaza-east` | `compare/refs/flaris-plaza-east.png` | The same place, facing **east**. |

The numbers are the client's own world coordinates, the ones the mini-map and the server tools show. Directions are fixed by them: **south is towards lower z, east is towards higher x** (north is higher z). If you are unsure which way you face, walk a few steps and watch the coordinates: south must lower z, east must raise x. Then step back to the spot.

`world-start` is the one that depends on how you get to the spot (teleport with your GM tools). If the client will not give you exactly x 5064, z 4096, a few metres either way is fine, because the comparison is by eye.

### What to look at

Compare by eye, spot by spot:

- ground textures and where they blend, fog distance and colour, sky colour;
- where buildings, trees and fences stand, and that none is missing or floating;
- light and shade (see below);
- the character: pose, size on screen, the camera's height and distance behind it.

**One known point to watch: the sun.** The client lights terrain and models with the sun direction it uses at noon, and the viewer copies that exactly (ruling R50; the code and the C++ it follows are in `packages/scene/src/world/lighting.ts`). The client's noon sun is the D3D light `Direction = (0, +0.707, -0.707)`. A D3D `Direction` is the way the light travels, so this light travels **upward** (and toward -z). The vector D3D lights a surface with, from the surface toward the light, is `L = -Direction = (0, -0.707, +0.707)`, which points **down**, and the viewer uses exactly that (in its own frame, where z is negated: `(0, -0.707, -0.707)` toward the sun). So at noon the client lights surfaces from below and from the north: a face reacts to the sun only when its normal points more toward north than up (in D3D numbers, `n.z > n.y`). That is north-facing walls (facing higher z) and undersides. Flat ground (normal up) and east-, west- and south-facing walls get the ambient light alone. The `flaris-plaza` spot faces south, so the walls in front of you there face north: those are the ones the sun lights. (In `flaris-plaza-east` you look at west-facing walls, which stay at the ambient light.) If shading in the comparison looks **inverted** (faces that are bright in the client are dark in the viewer, or the other way round), say so: the sun direction is the first thing to check. "Flip" then means switching to the lit-from-above convention that the client's own continent branch (`__BS_CHANGING_ENVIR`, World3D.cpp:1822-1824) uses, `SetDir(-(0, 0.707, 0.707))`, i.e. `L = (0, +0.707, +0.707)`. In the viewer that is two small edits: the sign of the y component of `towardSun` in `lighting.ts`, and the expectation that pins it, `light.sunDirection[1]` in `packages/scene/test/player.test.ts` (line 152).

### After you approve the comparisons

The pictures the viewer is checked against are the Playwright baselines in `apps/viewer/e2e/__screenshots__/`. They exist for all four spots (`character.spec.ts/character-male-default.png`, `world.spec.ts/world-flaris-start.png` for `world-start`, `world-flaris-plaza.png`, `world-flaris-plaza-east.png`), but they were rendered by the viewer itself, not approved by anyone. Once you are happy with the comparisons, make them the approved baselines. Run this in `FlyffWeb/`:

```
npx playwright test -c apps/viewer/playwright.config.ts --project=dev --update-snapshots
```

It rewrites only the baselines whose pictures changed; the others stay as they are. Then commit the changed pictures (and your `compare/refs/*.png`).

## 2. Run the viewer on your devices

Devices to test: **iPhone**, **Android phone**, **iPad**, **Android tablet**. Browsers: Safari on the iPhone and iPad (iOS / iPadOS 16 or newer), Chrome on the Android devices. Test the desktop browsers (Chrome, Edge, Firefox, Safari) as well, on whatever you have.

### Connect

1. Put the device on the **same Wi-Fi** as the PC (not a guest network: those often keep devices apart).
2. Find the PC's address. In a Command Prompt run `ipconfig` and read the **IPv4 Address** of the adapter you use for the Wi-Fi or the cable, for example `192.168.1.20`. Ignore adapters named `vEthernet`, WSL, Docker, VPN or Bluetooth: those are internal. (The `Network:` lines that `npm run dev:viewer` prints are the same addresses.)
3. On the device, open `http://<that address>:5173`, for example `http://192.168.1.20:5173`.
4. **Windows Firewall** may ask, the first time, whether to let *Node.js JavaScript Runtime* talk on the network. Allow it on **Private networks** only. If the device cannot connect and you clicked Cancel earlier, open Windows Security > Firewall & network protection > Allow an app through firewall, and tick *Node.js JavaScript Runtime* for Private. Also check that Windows calls your Wi-Fi network *Private*, not *Public*.

A phone has no console: **anything that goes wrong shows in the overlay** at the top left of the screen (the `errors:` lines). If the page stays dark, read the overlay first.

### Label the device (once per device)

Tap **set device name** in the overlay and type a name such as `iPhone 13 Safari`. The browser remembers it, and the overlay shows it from then on, so a screenshot of the overlay says which device it is.

### Measure

On each device:

1. Open `#/character` and check that the character animates (a dropdown per slot changes its parts).
2. Open the Flaris plaza: `http://<address>:5173/#/world?world=wdmadrigal&x=6968&z=3328&yaw=180`. Stand still for **1 minute** and read `fps` in the overlay.
3. Walk around Flaris and out of town for a few minutes: the joystick on a touch screen (a full push runs), or `WASD` / the arrow keys with `Shift` to run. Watch the ground: **any gap or hole in the terrain** counts. Note the highest `gpu (est)` you see and the highest `heap` (see "Memory in Chrome" below for how far the heap number can be trusted): together they are the peak memory.
4. Look at the `errors:` lines at the end.

Fill in one row per device:

| Device | Browser | fps in Flaris after 1 minute standing | Peak memory shown (MB), as heap + gpu | Ground gaps seen (yes / no) | Errors in the overlay |
| --- | --- | --- | --- | --- | --- |
| iPhone | Safari | | | | |
| Android phone | Chrome | | | | |
| iPad | Safari | | | | |
| Android tablet | Chrome | | | | |
| PC (built-in graphics) | Chrome | | | | |

**Memory in Chrome and Edge: the heap number is a lower bound.** Unless Chrome is started with `--enable-precise-memory-info`, it reports `usedJSHeapSize` coarsely and can hold it at a stale value (in plain Chromium it sat at a fixed value, 10,000,000 bytes in one run and 16,100,000 in another, while the heap was really about 168 MB). The automated soak test starts its Chromium with that flag; **Chrome on Android cannot be started with it**, so the `heap` in the overlay of an Android phone or tablet, and of any desktop Chrome or Edge you did not start that way, can be too low and can sit still. If it never changes while you walk (typically 9.5 or 15.4 MB), it is the stale value. Treat it as a lower bound, and get a real figure like this:

- **Desktop Chrome or Edge:** press `Shift` + `Esc` for the browser's Task manager and read the viewer tab's *JavaScript memory* column (right-click the header to add it), or open DevTools (`F12`) > More tools > *Performance monitor* and read *JS heap size*. Or close every Chrome window and start it with the flag: `chrome.exe --enable-precise-memory-info http://localhost:5173/` (Edge: `msedge.exe`), after which the overlay's `heap` is exact.
- **Android phone or tablet:** turn on USB debugging, plug it into the PC, open `chrome://inspect/#devices` in desktop Chrome, click *inspect* under the viewer's tab, and use *Performance monitor* (*JS heap size*) or the *Memory* panel there, with the viewer running on the device.

The `gpu (est)` number is the same on every browser and does not depend on any flag: it is the number to compare devices by, and to use for the 10% check. Add the real heap to it when you have one. It adds up the textures and geometry the viewer has uploaded and the canvas's own drawing buffer (colour and depth for every pixel, times the antialiasing samples), so it is higher on a screen with more pixels. The viewer lets go of its copy of a texture once it is on the GPU, so if the overlay ever says the WebGL context was lost, reload the page.

**Memory in Safari and Firefox.** Only Chrome and Edge report the JS heap. Safari and Firefox show `heap n/a`, so for them the peak memory is the `gpu (est)` number alone: write it down as such. (That number is an estimate the viewer adds up itself, and the real total on those browsers is larger. A device that is near the limit on the estimate alone is a fail.)

**The 10-minute walk, by hand, on the weakest device.** The automated soak test does this on the PC. On the weakest device, note `gpu (est)` (and the real heap, if you can get one, see above) after the first minute, walk a closed loop around the same few streets for 10 minutes, and note them again. Write both sets of numbers under the table. The `gpu (est)` figures alone are enough to compare: a heap read from the stale value would make the check meaningless.

## 3. Pass and fail

Judged on the **weakest** test device, against the project's targets:

| Target | How it is checked |
| --- | --- |
| First load at most 15 MB until the character is on screen | automated: `npm run test:e2e` (the `prod` project) |
| No missing ground while running | the table's "ground gaps" column, plus the automated 1,200 m run |
| At least 30 fps on phones and tablets in Flaris | the table, on the four devices |
| At least 60 fps on a PC with built-in graphics | the table, PC row |
| At most about 400 MB of JS heap plus estimated GPU memory | the table's peak memory: the real heap (see "Memory in Chrome and Edge") plus the GPU estimate; Safari and Firefox: the GPU estimate alone |
| After a 10-minute loop walk, memory within 10% of its starting level | automated: `npm run test:soak` (numbers in [conversion-baseline.md](conversion-baseline.md)); by hand on the weakest device, from the two numbers under the table |

Any `errors:` line in the overlay that you cannot explain is a fail too: send a photo of the overlay.

# Piece 2: lobby

For the owner. The lobby is the first real page of the browser client: log in, pick a server and channel, see your characters, create one and delete one. This part of the file checks it on your four devices, over your Wi-Fi, with the PC running the game servers, the gateway and the client.

The automated side is `npm test` (including the gateway tests) and `npm run test:e2e:client` (the lobby in Chromium, against pretend servers; until Piece 4 also in WebKit, Safari's engine). What they cannot tell you is whether a real phone, over real Wi-Fi, gets through your real servers. That is this checklist.

To put the lobby on the internet instead, see [hosting.md](hosting.md).

## Run the live test first

Before you take a phone out, run the live test on the PC. It starts its own gateway and drives the real login flow against your real servers with a test account. If the servers, the gateway or the login flow are broken, it says so with the usual cause, without a phone's Wi-Fi getting in the way, and a phone test would only show you the same failure.

1. Start the game servers (the 7 programs in `Program\`).
2. In `FlyffWeb/`, in PowerShell (in Git Bash use `cp` and forward slashes instead of `Copy-Item`), make your local settings file. Git ignores it, so your test account's password never gets committed:

   ```
   Copy-Item apps\client\test\live.config.example.json apps\client\test\live.config.json
   notepad apps\client\test\live.config.json
   ```

3. Fill in `account`, `password` and `bankPin`: a **throwaway test account** with at least one empty character slot. The test creates a character named `WebTest` and three digits with that Bank PIN, deletes it, then changes the channel and lists the characters again. The long `_comment` at the top of the file explains every setting. Leave the others as they are, except:
   - `certifierPatched`: set to `true` only when the rebuilt `Certifier.exe` is running and `Certifier.ini` has the `Gateway "127.0.0.1"` line (see [server-patches/README.md](../server-patches/README.md)). That switches on the check that one player's wrong password does not block another player.
   - `bannedTestAddress`: leave `null`, unless you added an address to `Program\IPCut.ini` and restarted the account server.
4. Run it:

   ```
   npm run test:live
   ```

   Success: it ends with a line like `Tests  3 passed | 2 skipped (5)` and no `failed`. Tests for settings you left off show as `skipped`; that is fine. With both settings on, all 5 pass. A failure prints what it expected and what happened, with a hint about the usual cause.

The test uses port 8091 for its own gateway, so it does not matter whether `npm run gateway` is running. Wait at least **15 seconds between runs**, and do not run it in a loop: it sends a wrong password on purpose, and, until the new certifier and login server are in place with their `Gateway` lines ([server-patches/README.md](../server-patches/README.md)), the servers' connection limiter never forgets (see "When something goes wrong" below).

## Start the gateway and the client

On the PC, in `FlyffWeb/`.

1. **Find the PC's Wi-Fi address.** In a Command Prompt run `ipconfig` and read the **IPv4 Address** of the Wi-Fi adapter, as in "Connect" in the Piece 1 part above. The phone will open `http://<that address>:5174`.

2. **Make the gateway's settings file** (git ignores it):

   ```
   Copy-Item apps\gateway\gateway.config.example.json apps\gateway\gateway.config.json
   notepad apps\gateway\gateway.config.json
   ```

   The example already lists `http://localhost:5174` and `http://192.168.100.159:5174` (the PC's Wi-Fi address when the file was written) under `allowedOrigins`. **The address you will type on the phone must be in that list, exactly:** `http://`, the PC's address, `:5174`, and no slash at the end. If the PC's address is now different, change the second entry to it, for example:

   ```
   "allowedOrigins": ["http://localhost:5174", "http://192.168.1.20:5174"],
   ```

   The gateway refuses a page that is not listed. Home routers sometimes give the PC a new address after a restart: if the phone stops working one day, check this first.

3. **Start the gateway,** in one PowerShell window:

   ```
   npm run gateway
   ```

   Success: it prints `gateway listening on ws://0.0.0.0:8090` and stays running. It prints a line for every connection (`open ...` and `close ...`), with the device's address; you will use that below. A mistake in the settings file makes it print `gateway: cannot use ...` with the reason and stop.

4. **Start the client,** in a second PowerShell window:

   ```
   npm run dev:client
   ```

   Success: it prints a `Local:` address (`http://localhost:5174/`) and one or more `Network:` addresses. The `Network:` address that matches your Wi-Fi address is the one for the phone.

5. **Try it on the PC first.** Open `http://localhost:5174` in a browser on the PC. You should see **FlyFF**, with a **Log in** form. Log in with a test account: you should reach "Choose a channel". If that fails, fix it here, not on a phone (see "When something goes wrong").

6. **Windows Firewall** may ask, once for each program, whether to let *Node.js JavaScript Runtime* talk on the network. Allow it on **Private networks** only, as in "Connect" above. The gateway (port 8090) and the client (port 5174) both need to be reachable from the phone.

The page finds the gateway by itself: it connects to `ws://<the address in the browser's address bar>:8090`. Nothing to set on the phone.

Both programs answer anyone on your network. Use a trusted home network, use throwaway test accounts (this test setup uses plain `http`, so the password hash travels unencrypted over your Wi-Fi), and stop both windows with `Ctrl` + `C` when you are done.

## Steps on each device

Devices to test: **iPhone**, **Android phone**, **iPad**, **Android tablet**. Browsers: Safari on the iPhone and iPad (iOS / iPadOS 16 or newer), Chrome on the Android devices. Do the PC with Chrome as well, as a reference.

Put the device on the **same Wi-Fi** as the PC (not a guest network), and open `http://<PC Wi-Fi address>:5174`. You should see **FlyFF** and a **Log in** form with Account and Password. A phone has no console: anything that goes wrong shows as a red message on the page. The gateway window shows what the gateway saw.

Do these in order on each device, and write the result in the table below:

1. **Layout.** The page fits the screen width with no sideways scrolling; you can read every label and tap every button. Turn the device sideways and back once.
2. **Log in** with a test account. Success: the heading **Choose a channel**, the server's name, and its channels, each with its player count. A channel marked **Offline** or **Full** cannot be picked.
3. **Pick a channel** that is not Offline or Full. Success: the heading **Your characters**, with three slots; each shows a character (name, level, job) or **Empty — Create**.
4. **Create a character.** Tap **Empty — Create** on an empty slot. Type a name of 4 to 16 letters and digits, starting with a letter (for example `PhoneTest1`; use a different name on each device). Pick Male or Female, change Hair and Head with the + and − buttons, type a Bank PIN of 4 digits (not `0000`) twice, and tap **Create**. Success: back at **Your characters**, with the new character in the slot, under the name you typed.
5. **Delete it.** Tap **Delete** beside it, type its Bank PIN, and tap **Delete**. Success: the slot says **Empty — Create** again.
6. **Stay a while.** Wait **3 minutes** on **Your characters** without tapping anything, with the screen kept on (set the auto-lock to 5 minutes or more for this step; a device that sleeps drops its connection, which is a different test). Then create a character as in step 4, and delete it again as in step 5. Success: both still work. The login server drops a connection that stays silent for 90 seconds, so this checks that the page keeps it alive.
7. **Change channel.** On **Your characters**, tap **Change channel**. Success: the login form shows "Logging in…" for a moment, then **Choose a channel** appears. Pick a channel again: **Your characters**, with the same characters as before.
8. **Wrong password, once.** Tap **Log out**, then log in with the right account and a **wrong** password. Success: you stay on the login form and a red message appears, for example "Login details incorrect.  Please try again." Then **wait 15 seconds** and log in with the right password: it must work. Do not try more than one wrong password in a row: three wrong passwords block that address for 15 minutes.
   - With the old certifier, the 15 seconds block **every** browser device (they all look like one address to it), so do this step on one device at a time.
   - With the rebuilt certifier, only this device is blocked. To check that: during the 15 seconds after a wrong password on one device, log in on another device with the right password. It must work.
9. **Two devices at the same time.** Use two devices and two different test accounts, one each. Log in on both at the same time, pick a channel on both, and get both to **Your characters**; then create a character on one while the other stays open. Success: both work, and the gateway window shows an `open` line for each device with **its own address** (for example `open 192.168.1.31 172.31.238.55:23000` and `open 192.168.1.47 172.31.238.55:23000`).
   - Optional: log in with the **same** account on both. The second device may show **Already connected** with **Disconnect it** and **Cancel**. That is the server's own question, not a fault. Tap **Disconnect it**, then log in again.

## Results

Fill in one row per device, `pass` or `fail`. The last column is for anything odd you saw, and for the exact text of a red message.

| Device | Browser | 1. Layout | 2. Log in, channels | 3. Characters | 4. Create | 5. Delete | 6. Stay a while | 7. Change channel | 8. Wrong password | 9. Two at once | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| iPhone | Safari | | | | | | | | | | |
| Android phone | Chrome | | | | | | | | | | |
| iPad | Safari | | | | | | | | | | |
| Android tablet | Chrome | | | | | | | | | | |
| PC | Chrome | | | | | | | | | | |

## Pass and fail

The lobby passes when **every cell is `pass` on every one of the four devices**. A step fails when:

- it does not end as the step says;
- the page stays on a progress message ("Logging in…", "Loading the characters…") for more than about 30 seconds;
- a red message appears that you cannot explain with this page: send a photo of the screen and of the gateway window;
- part of the page cannot be read or tapped.

## When something goes wrong

| What you see | What it means and what to do |
| --- | --- |
| The page does not open at all on the device | The device is not on the same Wi-Fi, the Wi-Fi keeps devices apart (guest network), or Windows Firewall blocks Node.js: see "Connect" in the Piece 1 part above. Check that `npm run dev:client` is running. |
| **"Cannot reach the game gateway."** when you log in | The page cannot talk to the gateway. Check, in this order: (1) `npm run gateway` is running and printed `gateway listening`; (2) the address in the phone's address bar, `http://<address>:5174`, is **exactly** in `allowedOrigins` in `apps/gateway/gateway.config.json` (then restart the gateway: it reads the file once, when it starts); (3) Windows Firewall lets Node.js through on Private networks, for port 8090 as well. A clue: when you tap **Log in** the gateway window should print an `open` line. If it prints `refused <address> origin`, the address in the address bar is not in `allowedOrigins`. If it prints nothing at all, the request never got in: the firewall or the address is wrong. |
| **"This server address is not allowed."** | The address the servers hand out is not a key under `routes` in the gateway settings. The example has the three routes for `172.31.238.55`; change them if your servers advertise another address. |
| **"The game server is not reachable. Try again later."** | The gateway is running but cannot reach the certifier or the login server. Are the game servers running? The gateway window shows `close ... code=4001` for it. |
| **"Too many connections from your network."** | The gateway allows 32 open connections from one address. Close other tabs of the page on that device, wait a few seconds, and reload. |
| **"Too many connection attempts from your network. Wait a minute and try again."** | The gateway allows 60 new connections from one address in a minute; a login uses 2. Wait a minute. The gateway window shows `refused <address> rate`. |
| **"The game is full right now. Try again in a few minutes."** | The gateway already has 1000 open connections. On a test PC this should never happen: look at the gateway window for `refused … full` lines and for a program opening connections over and over. |
| **"Wrong Password. Cannot log into account for 15 seconds."** | The certifier's lockout after a wrong password: wait 15 seconds. After three wrong passwords in a row it is 15 minutes, with "Wrong Passwords 3 times. Cannot log into account for 15 minutes." |
| **"Already connected"** | The account is logged in somewhere else, or its last session is still closing (this can also follow **Change channel**, if the servers are slow to let go of the old session). Tap **Disconnect it** and log in again, or use another test account. |
| **Every login fails at once, on every device, and it lasts about 10 minutes** | The game servers' own connection-flood limiter (in the certifier and the login server). It counts connections from one address that come less than 200 milliseconds apart, and never forgets them. After 50, it cuts every connection from that address and refuses it for about 10 minutes. Until the new certifier and login server are in place with their `Gateway` lines ([server-patches/README.md](../server-patches/README.md)), all browser players count as the gateway's one address, so repeated quick logins, and repeated `npm run test:live` runs, add up. **Wait about 10 minutes**, or restart the certifier and the login server. See [hosting.md](hosting.md#before-a-public-launch). |

# Piece 3, milestone 1: the world

For the owner. **Enter** on a character now opens the 3D world where the character was saved: the other players, the monsters and the NPCs around it, each with a name tag, moving by the Windows client's own rules. This part checks it on your four devices, two at a time, over your Wi-Fi, with the PC running the game servers, the gateway and the client.

The automated side is `npm test`, `npm run test:e2e:client` (the world against pretend servers, in Chromium; until Piece 4 also in WebKit) and the live world test below. None of it needs Neuz, and nothing here asks you to run Neuz next to the servers.

## Before you start

**Servers in a Hyper-V virtual machine?** Set the VM up with [servers-in-a-vm.md](servers-in-a-vm.md) first. Then everything below that touches the servers happens in the VM (the server swap, the gateway and the live world test), and the client on your PC is started with `GATEWAY_PROXY` set to the VM's gateway address, as that guide's step 6 says. The phones then talk only to your PC.

1. **Put the new world and cache servers in service**, and add the `Gateway "127.0.0.1"` line to `Program\CacheServer.ini`: follow "Put them in service" in [server-patches/README.md](../server-patches/README.md) (read its note about the world server first). With the old world server the browser still enters the world, but it reads only part of what that server sends: other players, monsters and NPCs can be missing or stand still, and this checklist would fail for that reason alone. The overlay tells you which world server is running (step 1 below).
2. **The game files.** `dist/assets` must hold a conversion made with this version (it adds `data/worlds.json` and new fields in the other catalogs). If you are not sure, run `npm run convert -- --only data` in `FlyffWeb/` (a few seconds; the full `npm run convert` is only needed when the `Client` folder changed).
3. **Two throwaway test accounts,** each with a character, or with an empty slot (the live test then makes a character and deletes it at the end). Use characters saved in Flaris; a new character starts there.

## Run the live world test first

As for the lobby: if the servers, the patches or the world session are broken, the PC shows it here, with no phone in the way.

1. Start the game servers (the 7 programs in `Program\`).
2. Open `apps\client\test\live.config.json` (made in the Piece 2 part above) and add the `world` section with the two accounts, as the `_comment` at the top of `live.config.example.json` explains.
3. Run it:

   ```
   npm run test:live:world
   ```

   Success: no `failed`. It checks that both players enter Flaris and see each other, that the one who runs and stops is seen standing within 1 metre of where it says it stands, that every packet from the world server had its table of contents and no message was misread, and that both can leave and enter again.

The same care as for `npm run test:live` applies: wait at least 15 seconds between runs, and never run it in a loop.

## Start the gateway and the client

As in the Piece 2 part ("Start the gateway and the client"): `npm run gateway` in one window, `npm run dev:client` in another, and the phone's address in `allowedOrigins` (with the gateway in a VM and `GATEWAY_PROXY`, only `http://localhost:5174`: see [servers-in-a-vm.md](servers-in-a-vm.md)). Then, on the PC first, open `http://localhost:5174`, log in, pick a channel and tap **Enter** on a character: after "Entering the world…" (which has a **Leave** button too, to give up) you should see the character from behind, in the world, with the **Leave** button at the top right and the overlay at the top left. If that fails, fix it on the PC, not on a phone (see "When something goes wrong" below).

**Moving:** on a touch screen, the joystick at the bottom left (a push walks, a full push runs); on a keyboard, `W` / `S` or the up and down arrows walk forward and back, `A` / `D` or the left and right arrows turn, and holding `Shift` runs. (Since Piece 4, as in the Windows client: the keys run, and `X` toggles between walking and running; `Shift` no longer changes the pace. Where the steps below say Shift, use `X`.)

## Steps, two devices at a time

Pair the devices (for example the iPhone with the Android tablet, then the iPad with the Android phone), one test account each. Do these in order and write the result in the table below. Read the overlay as in "Measure" in the Piece 1 part (`fps`, `heap`, `gpu (est)` and `errors:`), plus one new line, `bundles N   indexed N   messages skipped N   mismatched N`: the packets the world server sent, how many of them had their table of contents, and the messages in them the browser skipped (it doesn't use them yet; this number grows, and that is normal) or misread.

1. **Enter.** Log in on both devices, pick the same channel, and tap **Enter** on a character saved in Flaris. Success: both show the world within about 30 seconds of tapping **Enter** (the first time on a device takes longest), `indexed` is the same number as `bundles` (so the new world server is running), and `mismatched` is 0.
2. **See each other.** Walk the two characters close to each other. Success: each device shows the other player, with its name above it. Walk one of them in a circle: the other device shows it walking the same way, without jumping from place to place, and it stops where it stopped on its own device.
3. **Monsters.** Walk out of town, through the gate, to where the monsters are. Success: monsters stand, wander about and turn, each with a name tag, and their legs move as they walk.
4. **NPCs.** In town, find a few shopkeepers. Success: they stand in their places, dressed, with their names above them.
5. **Name tags fade.** Walk away from a monster: its tag fades and is gone at about 40 metres from the camera. A player's or a shopkeeper's tag lasts to about 100 metres. Success: tags fade instead of popping, and they are readable up close.
6. **Speed and memory.** At the edge of town near the gate, with about 20 monsters and the other player in view, stand still for 1 minute and read `fps`; then walk for a few minutes and note the highest `heap` and `gpu (est)`.
7. **The 10-minute walk** (on the weakest device): note `gpu (est)` (and the real heap, if you have one, as in the Piece 1 part) after the first minute, walk a closed loop around the same few streets for 10 minutes, and note them again.
8. **Leave.** Tap **Leave**. Success: back at the **Log in** form, and on the other device the character disappears.
9. **Sleep.** Enter again, then put the phone to sleep (press its power button) for about 3 minutes and wake it. (Not less: the cache server and the gateway each notice a connection that has gone quiet only after about a minute, so a shorter sleep may not end it.) Success: the page shows "The connection to the game was lost." and the **Log in** form, and logging in again works (if it says "The game closed the connection. If this character was still in the game from an earlier session, wait a moment and try again.", wait a moment and try again).

## Results

| Device | Browser | 1. Enter | 2. See each other | 3. Monsters | 4. NPCs | 5. Name tags | 6. fps after 1 minute | 6. Peak memory (MB), heap + gpu | 8. Leave | 9. Sleep | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| iPhone | Safari | | | | | | | | | | |
| Android phone | Chrome | | | | | | | | | | |
| iPad | Safari | | | | | | | | | | |
| Android tablet | Chrome | | | | | | | | | | |
| PC | Chrome | | | | | | | | | | |

Under the table, write the two sets of numbers from step 7 and which device it was.

## Pass and fail

Milestone 1 passes when every cell of steps 1-5, 8 and 9 is `pass` on every device, and the weakest device meets these targets:

| Target | How it is checked |
| --- | --- |
| At least 30 fps in Flaris with about 20 monsters and 5 players in view | step 6 (with two players here: note how many movers were in view) |
| At most about 400 MB of JS heap plus estimated GPU memory | step 6, read as in the Piece 1 part |
| After a 10-minute walk, memory within 10% of its starting level | step 7 |

If the weakest device misses a target, write down by how much: the fixes (a shorter view distance for movers, fewer far-away details) are chosen from these numbers. Any `errors:` line in the overlay, or a `mismatched` number above 0, that you cannot explain is a fail too: send a photo of the overlay.

## When something goes wrong in the world

| What you see | What it means and what to do |
| --- | --- |
| "Entering the world…" for a long time, then "The server did not answer in time." | The login server or the cache server did not answer. Are all 7 servers running? Is there a `cache` route (port 5400) in `apps/gateway/gateway.config.json`? The gateway window shows an `open` line for `…:5400` when the browser reaches the cache server. |
| "The game closed the connection. If this character was still in the game from an earlier session, wait a moment and try again." | The world server refused the character, usually because its last session (a closed tab, a phone that slept) is still being closed. Wait a moment and log in again. |
| "The connection to the game was lost." | A connection closed while playing. Expected after sleep (step 9); otherwise look in the gateway window for `close` lines, and check that the servers are still running. |
| "Moving to another map isn't supported yet." | The character went through a portal or was moved to another map. Only one map per session works so far. Log in again. |
| "This map isn't available in the browser yet." | The character is saved on a map that was not converted, or `dist/assets` is older than this version: run `npm run convert -- --only data` (see "Before you start"). |
| "The game files on the server are out of date." | `dist/assets` was converted by an older version and lacks the game data this one reads. Run `npm run convert -- --only data` in `FlyffWeb/` (a few seconds) and enter again. |
| "The game files took too long to load. Check the connection and try again." | The map and the characters around the player did not arrive within a minute. Check the device's Wi-Fi and try again; the second try is quicker. If it happens on the PC too, check that `npm run dev:client` is still running. |
| "This browser can't show the 3D world (WebGL is off or not supported)." | The browser has no WebGL 2, which the 3D world needs. Update the browser (on iPhone and iPad: iOS / iPadOS 16 or newer). In Chrome on a PC, turn on "Use graphics acceleration when available" in Settings → System and restart Chrome. |
| Other players or monsters are missing, or stand still, and on the overlay `indexed` stays at 0 while `bundles` grows | The old world server is still running (see "Before you start"). With the new one, `indexed` equals `bundles`. |
| A plain stand-in figure instead of a character or monster | Its model was not converted, or failed to load: the overlay's `errors:` line names it. Send a photo. |
| The other player jumps from place to place, or stops somewhere other than where it stopped on its own device | Write down what each device showed: that is what the movement rules of this milestone are checked for. |

# Piece 3, milestone 2: collision and tap to walk

For the owner. Milestone 2 adds the Windows client's collision: buildings, fences and steep slopes stop you, you slide along walls, bridges and stairs carry you, and the camera stays out of walls. It also adds tap (or click) to walk. You chose to test milestones 1 and 2 together, so do this part at the same sitting, right after the milestone 1 steps above, with the same two devices and accounts.

The automated side: `npm test` (the collision rules against hand-made walls, corners, bridges, stairs and slopes, the camera easing back out from a wall, and the picking), `npm run test:e2e:client` (walking into a Flaris wall, the camera kept out of a Flaris house, tapping the ground, cancelling a tap, the correction sent after bumping into a wall, and another player's correction arriving) and the corpus tests (every collision shape of the real models, and movers crossing Madrigal's real bridges). What they cannot tell you is how it feels on a real phone. That is this checklist.

**Before you start:** the converted game files must include the collision shapes and the new world manifests. If `dist/assets` was converted before this milestone, run `npm run convert` once (about 7 minutes). If it was converted during this milestone, before this version, `npm run convert -- --only data` is enough (a few seconds): it marks the flying monsters, such as the Mothbees.

**Tapping:** on a touch screen, tap the ground once (a quick tap; a drag turns nothing into a walk). On a PC, click the ground with the left mouse button. A small ring marks the spot.

## Steps, two devices at a time

Device A walks; device B watches the same character. Swap roles for the second pair of devices.

1. **Walls.** On A, walk straight into a building in Flaris. Success: the character stops at the wall instead of walking into it. Walk into it at an angle: it slides along the wall. B sees the same: the character stops at the wall, not inside it.
2. **Fences and corners.** Walk into a fence, and into the inside corner of two walls. Success: it stops, and in the corner it stops both ways.
3. **Bridges and stairs.** Walk over a bridge and up a flight of steps, in or around Flaris. Success: the character walks on top of them, not through them, and comes down the other side. B sees it at the same height.
4. **Steep slopes.** Walking (the keys without Shift, or the joystick pushed only part of the way), try to go up a steep hillside or cliff. Success: you can't climb it; on very steep ground the character slides back down. Running (Shift, or the joystick pushed all the way), the character can still work its way up a steep slope slowly, as in the Windows client: that is not a fail.
5. **The camera.** Walk along a building with the camera behind you, and turn so a wall comes between the camera and the character. Success: the camera moves in front of the wall instead of showing the inside of the building. Some trees and fences, and most lamps, are see-through for the camera, as in the Windows client: it stays where it is behind those, while the other trees and fences stop it as a wall does. When the wall is out of the way again the camera glides back out over a moment, rather than jumping.
6. **Tap to walk.** Tap a spot on the ground across the square. Success: the ring appears there, the character walks (or runs, if it was running) to it and stops on the ring, and the ring goes. B sees the character walk there and stop at the same spot.
7. **Tap behind a wall.** Tap a spot behind a building, so the straight path runs into it. Success: the character walks until it reaches the wall and stops there; B sees it stop there too, not run on the spot.
8. **Cancel a tap.** Tap a far spot, and while the character walks there turn with the joystick (or press a turn key, A or D). Success: the walk stops at once and the ring goes. Going straight forward at the pace the walk already has does not cancel it, as in the Windows client: a walk to a tapped spot goes at the pace of your last move (before your first move, at the pace the character was saved with, normally running), so while it runs there Shift+W or the joystick pushed all the way up leaves it alone, and while it walks there W alone or a part push does. W alone while it runs there changes the pace to walking, and a change of pace does cancel it: the walk stops and the ring goes, which is right too.
9. **Taps that do nothing.** Tap another player, a monster or a shopkeeper. Success: nothing happens (choosing a target comes with Piece 4; since Piece 4 the tap selects it, see the Piece 4 part). Tap the trunk of a tree or a fence: the character walks to the ground behind it, as in the Windows client, where only some objects can be tapped.

## Results

| Device | Browser | 1. Walls | 2. Fences, corners | 3. Bridges, stairs | 4. Slopes | 5. Camera | 6. Tap to walk | 7. Tap behind a wall | 8. Cancel | 9. Taps that do nothing | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| iPhone | Safari | | | | | | | | | | |
| Android phone | Chrome | | | | | | | | | | |
| iPad | Safari | | | | | | | | | | |
| Android tablet | Chrome | | | | | | | | | | |
| PC | Chrome | | | | | | | | | | |

## Pass and fail

Milestone 2 passes when every cell is `pass` on every device and milestone 1's checklist above passed at the same sitting. Also note, on the weakest device, the overlay's `fps` in Flaris again: collision adds work every step, and the 30 fps target still applies.

## When something goes wrong in milestone 2

| What you see | What it means and what to do |
| --- | --- |
| The character walks through every building | The converted files have no collision shapes: run `npm run convert` (see "Before you start" above), then reload the page. |
| It stops in front of something that isn't there, or walks through a wall it should hit | Write down where (the nearest landmark) and take a photo: that is what this milestone checks. |
| A tap does nothing on the ground | The tap was a drag (the finger moved more than a few pixels or stayed down longer than a third of a second), or it landed on a player, monster or NPC. Tap again, quickly. |
| On B, the character keeps running on into a wall or a house after A stopped there | B moves its copy of the character by the same rules, so it stops at the same wall by itself. Where A had told the server just before that it would be further on, A's browser sends a correction as it bumps, the server passes it on, and B puts the character back where A stopped: on a slow connection B may show it a step or two into the wall for a moment first, which is expected. If it stays inside, or runs on, the correction did not arrive or was not applied: write down what each device showed. |
| The Mothbees and other flying monsters walk on the ground or stand stuck against walls | The game data was converted before this version: run `npm run convert -- --only data` (a few seconds) and reload the page. Flying monsters stay where the server last put them; their flying comes with a later piece. |

# Piece 4, milestone 1: fighting and levelling

For the owner. Milestone 1 of Piece 4 lets a Vagrant fight in Flaris, as in the Windows client:
- select a monster and attack it, with the combo of your level;
- damage numbers, hit sparks, critical and miss banners, and monsters that hit back;
- the status window (HP, MP, FP and EXP), the target bar and the corners around the target;
- the task bar with the Start menu, and the attack button on touch screens;
- dying, the revive window and the lodestar;
- levelling up, and the Character window with stat points;
- the sword in the hand;
- the whole game held sideways (landscape).

Skills come in milestone 2. Do this checklist on your four devices, two at a time, as for Piece 3.

The automated side:
- `npm test` covers the formulas, the fight rules, the windows and the landscape cover.
- `npm run test:e2e:client` plays whole fights against a pretend server (`fight.spec.ts`), in Chromium as a desktop and as a landscape Android phone.
- The live world test below now also kills an Aibatt on your real servers.

None of it needs Neuz, and nothing here asks you to run Neuz next to the servers.

## Hold every device sideways

From this piece on, the whole game is landscape, from the **Log in** form to the world. While a phone or tablet is held upright, a cover says "Turn your device sideways to play." On a PC whose window is taller than it is wide, the cover says "Make the window wider to play."
- On Android, the first **Log in** or **Enter** tap also puts Chrome in full screen and locks it sideways.
- iPhones and iPads can't be locked by a web page, so turn them by hand.

Use this way of holding the devices for the earlier checklists in this file too.

## Before you start

1. **The game files.** `dist/assets` must hold a conversion made with this version. It adds:
   - the effects and the window pictures;
   - new fields in the catalogs: the monsters' weapons, which items stack, the texts' numbers and the job names.

   If you are not sure, run `npm run convert -- --only effects,ui,data` in `FlyffWeb/`, which takes about a minute.
2. **The VM.** Copy the FlyffWeb folder into the VM again, with its new `dist/assets`. See [servers-in-a-vm.md](servers-in-a-vm.md), step 4. The servers themselves are unchanged: Piece 4 needs no new server program.
3. **Two throwaway test accounts,** as for Piece 3.
   - The first account's character must be **new or low level** (a Vagrant under level 15).
   - It must still carry its starter food.
   - It must stand at Flaris's lodestar, where a new character starts.
   - The live test walks it out of the north gate to fight. A new character fits every point.

## Run the live world test first

In the VM, as in the Piece 3 part:

```
npm run test:live:world
```

Success: no `failed`. Besides the Piece 3 checks, the first account now:
1. checks its inventory (the starter lollipops and biscuit);
2. walks out of the north gate and over the bridge;
3. picks the nearest small Aibatt and kills it;
4. checks that the server counted the kill, and prints the EXP it gave (a server-wide EXP rate or an EXP event changes that number, which is fine);
5. walks back to the lodestar.

It fails if a swing gets no damage back within 3 seconds, or if the server says "Please wait a moment before attacking again." (the attack speed). If the server says the monster is fighting another player, it tries one other Aibatt first. Its message then says what it saw. If it stops with the character still outside the town, the message says so. Walk the character back to the lodestar in the browser before the next run. A character that died is put back at the lodestar by the server when the test logs out.

Wait at least 15 seconds between runs, and never run it in a loop.

## Start the gateway and the client

As in the Piece 3 part: the gateway in the VM, and `npm run dev:client` on your PC with `GATEWAY_PROXY` set to the VM's gateway address (see [servers-in-a-vm.md](servers-in-a-vm.md), step 6). The gateway's `allowedOrigins` then needs only `http://localhost:5174`.

**Fighting:**
- **On a touch screen:** tap a monster to select it. Its name and HP show in the target bar, top centre, and corners appear around it. Tap it again, or press the attack button at the bottom right, to attack.
- **With a mouse:** click to select. Then click the selected monster again, double-click it, or hold the button down on it for half a second, to attack. Holding attacks only while you hold, as in the Windows client.
- The character walks up and swings again and again until the monster dies, or until you move or tap the ground.

**Keys:**

| Key | What it does |
| --- | --- |
| `W`, `S`, `A`, `D` | Move and turn |
| Arrow keys (from Piece 5) | Rotate the camera, in the same reversed direction as dragging |
| `X` | Toggles walking and running. `Shift` no longer changes the pace. |
| `H` | Character window |
| `T` | Status window |
| `F1`-`F9` | The slots of the current bar |
| `1`-`8` | Choose the bar |
| `Escape` | 1. Clears the target. 2. With no target, closes the top window. 3. With nothing to close, opens the Start menu. 4. When you are dead, opens the revive window. |

## Steps, two devices at a time

Pair the devices as before, one test account each. Read the overlay as in the Piece 3 part. Its `errors:` line must stay empty, and `mismatched` must stay 0.

**Browsers.** The automated tests run only in Chromium, the engine of Chrome and Edge. So your iPhone and iPad are the only check for them:
- **iPhone and iPad:** use any browser. Safari, Chrome and Firefox there all run on Safari's engine and behave the same.
- **Android:** use Chrome.
- **PC:** use Chrome. Then do steps 2, 4 and 8 once more in **Firefox** and write the result in the Notes column of the PC row.

1. **Sideways.** On the phones and tablets, start upright. Success: the cover asks you to turn the device, and nothing of the game shows behind it. Turn it: the **Log in** form shows and fits the screen with no scrolling. On Android, the first **Log in** tap goes full screen. Enter the world, then turn the phone upright and back in the middle of a fight. Success: the fight goes on behind the cover, and after you turn back the target's HP shows what happened meanwhile.
2. **The windows.** Success:
   - The status window sits top left, with the character's face, name and level, the HP, MP and FP bars with "value / max", and the EXP bar with a percent.
   - The task bar runs along the bottom. Its first slots show the lollipop and biscuit icons with their counts, greyed: food comes in Piece 5.
   - The Start menu (bottom left) opens with lines big enough for a finger.
   - Tapping each line opens its window: **Character**, **Status**, and **Log out**, which asks first.
3. **The sword in the hand.** Success: your character holds its wooden sword in the right hand. The other device shows the sword in the same hand, moving with the arm as the character runs and fights.
4. **Select and attack.** Walk out of the north gate to the Aibatts. Tap (or click) one. Success:
   - The target bar shows "Aibatt <Lvl 1>" and its HP as "value / max", and white corners appear around it.
   - Tap it again, or press the attack button. The corners turn red, the character runs up to it and swings, and each blow shows a number over the Aibatt and a spark.
   - The other device sees the same swing and the same Aibatt flinching.
5. **The combo.** At level 1, every swing is the same single blow. Watch for the change after you level up:
   - At level 2 the character chains two blows.
   - At level 8, three.
   - When the level reaches 2 and 8, the messages above the task bar say "You are learning new attack patterns!".
6. **Critical and miss.** Keep fighting for a while. Success: now and then a red "critical" banner shows with a bigger number, and a "miss" banner where a blow missed.
7. **Being hit.** Let an aggressive monster attack you, or stand still while an Aibatt you hit hits back. Success: its swing, a number over your character in the other colour, your HP bar going down, and your character flinching.
8. **Level up.** Kill Aibatts until the EXP bar is full. Success:
   - a column of light around the character;
   - "Congratulations! Level up!" across the middle of the screen;
   - the new level in the status window;
   - HP, MP and FP refilled to the new maximum;
   - a line in the messages.
   - The other device sees the light too.
9. **Stat points.**
   - Press `H`, or use **Character** in the Start menu. Success: the Character window shows your name, "Vagrant", your level, the server and the channel, your ATK, DEF, critical and attack speed, STR, STA, DEX and INT, and the Stat Points left (2 for each level since level 1).
   - Press **+** next to STR twice. Success: the counts show, the numbers that would change turn red, and **Apply** and **Reset** light up. **Reset** clears the counts.
   - Place the points again and press **Apply**, then **Yes**. Success: the stats go up, and the Stat Points go down.
   - On a phone, the window may be taller than the space above the task bar. Then it scrolls: drag inside it to reach **Apply**.
10. **Dying and the lodestar.** Let monsters kill your character. A group of aggressive ones works, or a strong monster further out. Success:
    - the death motion, the message "Press ESC and go back to Lodestar(Town) or Lodelight(Field) for resurrecting.", and the revive window in the middle of the screen;
    - **Revive here** is greyed out, and the rest of the screen takes no taps.
    - **Lodestar** takes the character back to Flaris's lodestar, alive, with part of its HP.
    - The other device sees it disappear and come back at the lodestar.
11. **Speed in a fight.** On the weakest device, fight with at least 5 monsters in view, for example at the Aibatt field. Read `fps` on the overlay for a minute.
12. **Log out.** In a fight, use **Log out** in the Start menu. Success: it says "You cannot quit during combat." Out of the fight, wait about 10 seconds, then try again. Success: a box asks first, **OK** goes back to the **Log in** form, and on the other device the character disappears.

## Results

| Device | Browser | 1. Sideways | 2. Windows | 3. Sword | 4. Select, attack | 5. Combo | 6. Critical, miss | 7. Being hit | 8. Level up | 9. Stat points | 10. Dying | 11. fps in a fight | 12. Log out | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| iPhone | Safari | | | | | | | | | | | | | |
| Android phone | Chrome | | | | | | | | | | | | | |
| iPad | Safari | | | | | | | | | | | | | |
| Android tablet | Chrome | | | | | | | | | | | | | |
| PC | Chrome | | | | | | | | | | | | | |

## Pass and fail

Milestone 1 passes when:
- `npm run test:live:world` passed in the VM;
- every cell of steps 1-10 and 12 is `pass` on every device;
- the weakest device keeps **at least 30 fps** in step 11.

If it misses, write down by how much. Any `errors:` line you cannot explain is a fail too, and so is a `mismatched` number above 0: send a photo of the overlay. Milestone 2 (skills) starts after you say milestone 1 works.

**Look closely at these,** because the tests can't judge them:
- the critical banner's edges: they should be crisp, as in the Windows client, not blurred;
- whether a character turned the wrong way swings the right way;
- on an iPhone or iPad: that the world redraws after you turn the device, and that dragging inside a tall window scrolls it;
- that the attack button and the joystick are easy to reach. A window open over the joystick hides it until you move or close the window.

## When something goes wrong in a fight

| What you see | What it means and what to do |
| --- | --- |
| Tapping a monster walks to it instead of selecting it | The tap missed the monster's outline, for example on a giant's far corner. Tap the middle of it. |
| The character swings but no number shows, and the overlay counts nothing | The server answered nothing. Run the live world test: "no DAMAGE within 3 s" there says the same. Check that the world server in the VM is the patched one (Piece 3). |
| "Please wait a moment before attacking again." in the messages | The server thinks the browser swings faster than the character can. Send a photo of the Character window (its attack speed) and the messages. |
| "You cannot attack a monster that is fighting against another player." | Normal when another player hit that monster first: pick another. |
| The Job line in the Character window is empty, or the counts show on a sword in the task bar | `dist/assets` is older than this version: run `npm run convert -- --only data` (see "Before you start") and copy it to the VM again. |
| No sparks, banners or level-up light, but the fight works | The effects were not converted: run `npm run convert -- --only effects,ui,data`. The overlay's `errors:` line names a missing effect. |
| The task bar, Start menu or windows are plain grey boxes | The window pictures were not converted: as above. |
| The cover stays up although the device is sideways | The page is still taller than wide, for example a split screen or a small browser window. Make it wider, or turn off the split screen. |

# Piece 4, milestone 2: skills

For the owner. Milestone 2 gives the Vagrant its skills, as in the Windows client:
- the skill window (`K`, or **Skills** in the Start menu), to spend skill points on Clean Hit, Flurry and Over Cut;
- skills on the task bar and in the action slot, placed with the mouse or a finger;
- using a skill from its slot, and the action slot's chain of skills with `C`, each with its motion and effect, which the other device sees too.

It also brings the two things you asked for after milestone 1:
- **phones reach the game through your PC.** The client on your PC passes the game connection on to the VM, so a phone needs only your PC's address, whatever it is that day;
- **closing the page asks first** while you are in the world.

The automated side:
- `npm test` covers the skill rules, the skill window and the task bar's edits.
- `npm run test:e2e:client` now also plays skills against a pretend server (`skills.spec.ts`), in Chromium as a desktop and as a landscape Android phone.
- The live world test below also uses a skill on your real servers.

None of it needs Neuz.

## Before you start

1. **The game files.** `dist/assets` must hold a conversion made with this version. It adds the skills catalog and the warning box's picture. On your PC the piece4-combat folder already has it. Elsewhere, run this in PowerShell in that folder (about 20 seconds):

   ```
   npm run convert -- --only ui,data --client "C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client"
   ```

   The `--client` part is needed: without it, the converter looks for the game's `Client` folder next to the piece4-combat folder, where there is none, and stops with "client folder not found".
2. **The VM.** Copy the FlyffWeb folder into the VM again, with its new `dist/assets`, as in [servers-in-a-vm.md](servers-in-a-vm.md), step 4:
   - keep your two settings files, `apps\client\test\live.config.json` and `apps\gateway\gateway.config.json`;
   - run `npm ci` again afterwards.
   
   Without the new `dist/assets`, entering the world says "The game files on the server are out of date."
3. **The client on your PC** starts differently now. Stop the old one with `Ctrl` + `C`, then, in PowerShell in the piece4-combat folder:

   ```
   $env:GATEWAY_PROXY = 'ws://<VM-IP>:8090'; npm run dev:client
   ```

   After you stop it, run `Remove-Item Env:GATEWAY_PROXY`. If that window still has the old `VITE_GATEWAY_URL` from milestone 1, the client refuses to start and says so: run `Remove-Item Env:VITE_GATEWAY_URL` and start it again. Details are in [servers-in-a-vm.md](servers-in-a-vm.md), step 6.
4. **The characters.**
   - The live test's first account: a Vagrant of level 1 to 14, standing at Flaris's lodestar, still carrying its starter food. The skill part needs level 3 or higher: with a lower level it is skipped with one sentence, and the rest still runs.
   - For the steps below you need level 3 for Clean Hit, level 5 for Flurry and level 10 for Over Cut. Levelling up takes playing time: Aibatts give less as you rise, so move on to stronger monsters. Steps that need Flurry or Over Cut can wait until your character gets there (see "Pass and fail").

## Run the live world test first

In the VM:

```
npm run test:live:world
```

Success: no `failed`, **and no line saying `Live world test skipped`**. That line means nothing was tested, most often because `appsclient	estlive.config.json` doesn't exist yet: make it from `live.config.example.json` and put your two test accounts in its `world` section, as [servers-in-a-vm.md](servers-in-a-vm.md), step 5, says. Besides the milestone 1 checks, when the first account's character is level 3 or higher it now:
1. spends a skill point on Clean Hit, if it has one left (otherwise it says it skipped that);
2. puts Clean Hit on the first bar's slot `F4`, replacing whatever was there;
3. walks out to a small Aibatt and uses Clean Hit on it;
4. checks that the server answered: the new skill level, the skill's use, and its damage.

As before, if it stops with the character outside the town, the message says so: walk the character back to the lodestar in the browser before the next run. Wait at least 15 seconds between runs.

## Start the gateway and the client

The gateway in the VM as before (`npm run gateway`), and the client on your PC as in "Before you start", item 3. Open `http://localhost:5174` on your PC and `http://<PC-IP>:5174` on phones and tablets, with the address, not the PC's name.

**New keys** (the milestone 1 keys still work):

| Key | What it does |
| --- | --- |
| `K` | Opens and closes the skill window. With points placed and not finished, closing asks first. |
| `F1`-`F9` | Use the slot's skill on the current bar. From Piece 4 a slot's skill is used and items are used from Piece 5: a slot that holds an item (the starter food) is greyed and does nothing when pressed or tapped |
| `C` | Starts the action slot's chain |
| `Escape` | Also closes the skill window, without asking |

**Placing skills:**
- **With a mouse:** drag a skill from the skill window onto a slot of the bar, or onto the action slot (the row of small slots next to the bar). Double-clicking a skill adds it to the action slot. To take one off, drag it off the bar, or right-click it.
- **With a finger:** tap a skill in the window, then tap a slot. To take one off, hold your finger on the slot until a **Remove** line shows, then tap it.

## Steps, two devices at a time

As in milestone 1: pair the devices, one test account each, and keep an eye on the overlay. Its `errors:` line must stay empty, and `mismatched` must stay 0. Browsers as in milestone 1: any browser on iPhone and iPad, Chrome on Android, and Chrome on the PC. Then do steps 3, 4 and 10 once more in **Firefox** and write the result in the Notes column of the PC row.

1. **The phone reaches the game.** On a phone, log in and enter the world. Success: no "Cannot reach the game gateway.", which is what milestone 1 showed.
2. **The skill window.** Press `K`, or tap **Start**, then **Skills**. Success:
   - the window shows Clean Hit, Flurry and Over Cut with their icons, their levels and your Skill Points;
   - holding the pointer on a skill, or tapping it, shows its name, its level and what it costs (Clean Hit: "FP : 5");
   - for a skill you can't raise yet, the tooltip shows in red what it still needs (the character's level, or the skill before it);
   - on a phone, the window may be cut off above the task bar: drag inside it to scroll.
3. **Spending a point** (level 3 or higher). Choose Clean Hit and press **+**. Success: its level and the points change in the window only, and **Reset** puts them back. Press **+** again, then **Finish**. A box with a warning picture asks first; press **Yes**. Success: Clean Hit's level rises and the Skill Points go down. Also check:
   - with points placed but not finished, closing the window asks first;
   - `Escape` closes it without asking;
   - on a phone, **+** and **−** are easy to hit with a finger.
4. **Clean Hit on the bar.** Put Clean Hit on slot `F4` (see "Placing skills"). Success: its icon shows on the slot. Log out and in again. Success: it is still there, because the server keeps the bar.
5. **Using Clean Hit.** Select an Aibatt, then press `F4` or tap the slot. Success:
   - the character walks up to it and swings with the skill's own motion;
   - the skill's effect shows in front of the character, then the damage number;
   - your FP goes down by 5;
   - the other device sees the same swing and the effect.

   On a touch screen, a second tap within about a second of the first is ignored when the character arrives. The Windows client does the same.
6. **A slot is used, not replaced.** On a phone, select an Aibatt, tap a skill in the window, press **+** or **Finish**, then tap the slot that holds Clean Hit (step 4). Success: Clean Hit is used, as in step 5, and the slot still holds Clean Hit: the skill you tapped in the window did not replace it. A slot that holds an item (the starter food) does nothing when you tap it, because items are used from Piece 5: that is not a fail. Then tap the ground just above the bar. Success: the character walks there, and no slot is pressed.
7. **The action slot's chain.** Flurry needs level 5 and Clean Hit at level 3; Over Cut needs level 10 and Flurry at level 3. Put Clean Hit, then Flurry, then Over Cut in the action slot. Success:
   - Flurry can't go first, and nothing goes after Over Cut;
   - with an Aibatt selected, `C` (or the action slot's button) plays the skills one after another, each with its effect;
   - a click or tap in the world during the chain stops it.
8. **Not enough FP.** Use skills until your FP runs out. Success: "Not enough FP." shows in the messages, the character plays nothing for that skill, and the game goes on.
9. **Taking skills off.** Take Clean Hit off the bar and a skill out of the action slot (see "Placing skills"). Success: the slots are empty, and they stay empty after you log in again.
10. **Closing the page asks first.**
    - **PC**, in the world: close the tab. Success: the browser asks whether to leave ("Leave site?" in Chrome). **Cancel** keeps you in the game. After **Log out**, closing the tab doesn't ask.
    - **Android**: reloading the page in the world asks. Closing the tab from the tab list, or swiping Chrome away, doesn't. That is how Android works, not a fault.
    - **iPhone and iPad**: no question at all. Safari doesn't allow it, so write "n/a".

## Results

| Device | Browser | 1. Phone reaches the game | 2. Skill window | 3. Spending | 4. On the bar | 5. Clean Hit | 6. Used, not replaced | 7. Chain | 8. Not enough FP | 9. Taking off | 10. Closing asks | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| iPhone | Safari | | | | | | | | | | | |
| Android phone | Chrome | | | | | | | | | | | |
| iPad | Safari | | | | | | | | | | | |
| Android tablet | Chrome | | | | | | | | | | | |
| PC | Chrome | | | | | | | | | | | |

(Step 1 is for the phones and tablets: write "n/a" for the PC.)

## Pass and fail

Milestone 2 passes when:
- `npm run test:live:world` passed in the VM, with the skill part run, not skipped (a character of level 3 or higher);
- every cell of steps 1-6 and 8-10 is `pass` on every device (or "n/a" where the step says so);
- step 7 passes with Clean Hit and Flurry. Over Cut can be checked later, when a character reaches level 10;
- the full tests below pass.

Any `errors:` line you cannot explain is a fail too, and so is a `mismatched` number above 0: send a photo of the overlay.

**Look closely at these,** because the tests can't judge them:
- the skill effects: in front of the character, facing the monster, as in the Windows client;
- the skill window's look next to the Windows client's;
- on an iPhone or iPad: that holding a finger on a slot shows the **Remove** line, and no copy or select bubble.

## The full tests (yours to run)

From milestone 2 on, the builders run only the quick checks. The long test runs are yours, on your PC, in PowerShell in the piece4-combat folder. Run them one at a time, while you don't use the PC for anything heavy.

| Command | How long | Success |
| --- | --- | --- |
| `npm test` | about 2 minutes | It ends with `Test Files … passed` and no `failed`. |
| `npm run typecheck` | about 1 minute | No lines with `error`. |
| `npm run test:e2e:client` | about 30 minutes | Stop your own `npm run dev:client` first: this test starts its own client on the same port (5174). It ends with `… passed`, maybe a few `skipped`, and no `failed`. |
| `npm run test:e2e` | about 5 minutes | The viewer's tests. No `failed`. |
| `$env:FLYFF_CLIENT = 'C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client'; npm run test:corpus` | about 10 minutes | The tests that read the real game files. No `failed`. Run `Remove-Item Env:FLYFF_CLIENT` afterwards. |

If one fails, send me the lines from the first `failed` (or `error`) down to the end, or a photo of them.

## When something goes wrong with skills

| What you see | What it means and what to do |
| --- | --- |
| "The game files on the server are out of date." when you enter | `dist/assets` has no skills catalog: run `npm run convert -- --only ui,data --client "C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client"` in the piece4-combat folder, and copy `dist/assets` to the VM again. |
| The skill window has no icons, or its box no picture, and the overlay's `errors:` line names a picture | The pictures were not converted: as above. |
| Pressing a skill's slot does nothing | Is the skill at level 0? Spend a point on it first. A skill whose FP you don't have says "Not enough FP.". A slot that holds an item does nothing until Piece 5. |
| **+** stays greyed | You have no Skill Points, the skill is at its top level, or its condition isn't met. The skill's tooltip shows the unmet condition in red: the character's level, or the skill it needs first. |
| A phone says "Cannot reach the game gateway." | The client was not started with `GATEWAY_PROXY` ("Before you start", item 3), or the page was opened with the PC's name instead of its address. See [servers-in-a-vm.md](servers-in-a-vm.md), "When something goes wrong". |
| The client doesn't start and prints `Error: GATEWAY_PROXY …` | That line says what is wrong: usually `VITE_GATEWAY_URL` is still set in that window (`Remove-Item Env:VITE_GATEWAY_URL`). |

## Piece 5 M4 — classic V15 navigation and travel

Run on PC and on iPhone/Android landscape:

- Navigator opens at the top right; N and Start > Navigator toggle it. The original square map, title, zoom buttons and marker art are visible.
- Zoom remains centered on the player. NPC/player/monster filter toggles affect known markers. Rotating the camera turns the viewing arrow.
- Tapping Navigator places a temporary navigation mark and does not walk or attack. Joystick and camera controls still work outside it.
- Indoor worlds show native Navigator dungeon fog. Return to an outdoor map restores terrain artwork and markers.
- Click a nearby resource teleporter, choose Teleporter, and select a native map marker. Verify the server moves the character; a refused request must not move the client locally. Leaving NPC range prevents stale selections.
- Travel to another supported world and back without reconnecting. Verify one HUD/taskbar, retained chat history, authoritative inventory, working controls and no old-world NPCs or duplicate input handlers.
- Confirm mobile toolbar buttons leave room for Navigator and the teleporter selector fits above the taskbar. Chat remains aligned while typing and after sending.

Record device/browser, destination, pass/fail, and any screenshot for each failure. The general M-key world map remains a later piece.

## Mobile UI audit follow-up — 2026-11-02

Automated findings, fixes and exact evidence are in [the mobile UI audit](2026-11-01-mobile-ui-audit.md). Physical checks remain open:

- [ ] Confirm passive chat lets the joystick start, Chat enables scrolling, and Send/outside touch releases keyboard focus.
- [ ] Confirm typing does not hide touch controls or shrink the Start menu; login never requests fullscreen.
- [ ] Check Jump/Attack below Navigator and above the composer with actual safe-area insets; test second-finger Jump while steering.
- [ ] Rotate with Character/Skill open; check centering, close buttons, Bag/Shop footers and item/drop/shop quantity controls above the taskbar.
- [ ] Repeat on Android Chrome and iPhone Safari, including the real software keyboard. Record device/OS/browser versions and failures.

## Piece 6, milestone 0: a target behind a wall

Before this fix, auto-attacking a monster on the other side of a fence or wall disconnected you with "Too much data was sent." after about a second. The character now keeps nudging at the obstacle, as in the Windows client, but asks the server at most 10 times a second.

**What the test character needs:** any character that can attack. For step 3, a Vagrant of level 3 or higher with Clean Hit on the bar.

**Start the client** from the piece6 folder, with the gateway running in the VM as before. In PowerShell on the PC (put in the VM's address; it was 192.168.100.141 last time):

```
cd C:\Users\silec\Desktop\FlyFF\Bakbak\FlyffWeb-worktrees\piece6
$env:GATEWAY_PROXY = 'ws://<VM-IP>:8090'
npm run dev:client
```

Open `http://localhost:5174` on the PC and `http://<PC-IP>:5174` on the phone.

**Steps**, on the phone and on the PC:

1. **Auto-attack across an obstacle.** Find a monster on the other side of a fence, a wall or a building corner, so that walking straight at it runs into the obstacle. Select it, then press the attack button (phone) or click it again (PC). Success: the character walks into the obstacle and keeps nudging at it; after 30 seconds you are still in the game, and "Too much data was sent." never shows.
2. **Around the obstacle.** With the auto-attack still on, walk around the obstacle with the joystick or the keys, then select the monster and attack again. Success: once the way is clear, the character reaches the monster and fights it.
3. **A skill across an obstacle.** Tap the ground first, to turn the auto-attack off. Select a monster behind the obstacle again and use Clean Hit from the bar. Success: the character bumps into the obstacle once and stops, and you stay in the game. (If the monster is close enough for the skill's reach through the obstacle, "This action has been blocked by an obstacle.." shows instead: that is the Windows client's rule too, and also a pass.)
4. **A skill during the auto-attack.** Turn the auto-attack on again against the monster behind the obstacle and, while the character nudges at it, use Clean Hit. Success: within a moment the skill walks up (or shows the "blocked by an obstacle" line), and then the character goes back to nudging. It must not stand still with nothing happening.
5. **Sliding past the end of an obstacle.** Stand so that a monster is diagonally past the end of a fence or a building corner, so that the straight line to it scrapes along the obstacle. Turn the auto-attack on. Success: the character slides along the obstacle at about normal walking speed, rounds its end and attacks, and you stay in the game. Write in Notes roughly how many seconds it took.

## Results

| Device | Browser | 1. Auto-attack across | 2. Around it | 3. Skill across | 4. Skill during auto-attack | 5. Sliding past | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Phone | | | | | | | |
| PC | Chrome | | | | | | |

## Pass and fail

Milestone 0 passes when every cell above is `pass`, and the browser tests below pass. If you are disconnected, write down the message and how long it took, and send a photo of the overlay.

**The browser tests (yours to run),** on the PC in PowerShell in the piece6 folder, with your own `npm run dev:client` stopped first (the tests start their own on port 5174):

| Command | How long | Success |
| --- | --- | --- |
| `npm run test:e2e:client -- fight.spec.ts skills.spec.ts` | about 15-25 minutes | It ends with `… passed`, maybe a few `skipped`, and no `failed`. |

If it fails, send me the lines from the first `failed` down to the end.

## Piece 6, milestone 1: the world map

M (or **Start → World Map**) opens the classic V15 world map. It shows the continent you stand on, with nine picture buttons down the left: the whole world, the seven continents, and **Monster Info**. As in the Windows client, the map is only for Madrigal: in a dungeon, M prints "You can not use the Map in this Dungeon." instead. On the web it also has a close button at its top right, which the Windows client does not have.

**What the test character needs:** any character in Flaris. For step 7, a way into a dungeon world, such as Mars Mine (see the step), and the way back.

**Start the client** from the piece6 folder, as in milestone 0 (`cd C:\Users\silec\Desktop\FlyFF\Bakbak\FlyffWeb-worktrees\piece6`, `$env:GATEWAY_PROXY = 'ws://<VM-IP>:8090'`, `npm run dev:client`). Open `http://localhost:5174` on the PC and `http://<PC-IP>:5174` on the phones.

**Steps**, on the PC, an Android phone and an iPhone:

1. **Opening.** In Flaris, press M on the PC, or tap **Start**, then **World Map**. Success: the Flaris map fills the game view, with the Flaris button drawn pressed. On a phone the whole picture and all nine buttons are visible, nothing is cut off at the notch or the bottom.
2. **Where you are.** Success: the arrow sits where you stand in Flaris, with your name above it in green. Turn the camera (right-drag on the PC, a swipe on the phone), close the map and open it again: the arrow now points the way the camera looks.
3. **The buttons.** Press each button in turn, the world and the seven continents. Success: each one shows its own picture and is drawn pressed. On every continent other than Flaris, your arrow is hidden. On the world picture it shows again, over Flaris.
4. **Monster Info.** Back on the Flaris map, press **Monster Info**. Success: small monster pictures appear on the map. Hover one with the mouse, or tap it on the phone. Success: a box lists "Lv.1 Small Aibatt" and the others, the last name in red, then "Booty : Twinkle Stone". Press Monster Info again: the pictures go away.
5. **Nothing moves.** With the map open, press W, tap the map, and drag on it. On the iPhone, also tap along the very bottom edge of the screen, by the home bar. Success: your character does not move, attack or turn, nothing under the map opens, and the map stays open.
6. **Closing.** On the PC: M closes it, Escape closes it, and the close button at the top right closes it. On the phone: the close button. Success: the game is back as before.
7. **In a dungeon.** Go into a dungeon world. The Flaris teleporter only takes you to dungeon entrances in Madrigal, so take it to one, for example Mars Mine's, and walk through the entrance until the loading screen moves you inside. With a game-master character, your server's teleport command to world 200 (Mars Mine) works too. Then press M, or Start → World Map. Success: "You can not use the Map in this Dungeon." appears in red, and no map opens. Come back to Flaris.
8. **The teleporter map still works.** Talk to the Flaris teleporter NPC and choose a destination. Success: you are moved, as in Piece 5.

## Results

| Device | Browser | 1. Opening | 2. Where you are | 3. Buttons | 4. Monster Info | 5. Nothing moves | 6. Closing | 7. Dungeon | 8. Teleporter | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PC | Chrome | | | | | | | | | |
| Android phone | Chrome | | | | | | | | | |
| iPhone | Safari | | | | | | | | | |

## Pass and fail

Milestone 1 passes when every cell above is `pass` and the tests below pass.

**Look closely at these,** because the tests can't judge them: the map's picture, buttons and arrow next to the Windows client's. The continent names are drawn in the game's own button pictures, so Harmonin's button reads "Shaduwar", as in the Windows client.

**The tests (yours to run),** on the PC in PowerShell in the piece6 folder, with your own `npm run dev:client` stopped first:

| Command | How long | Success |
| --- | --- | --- |
| `npm run test:e2e:client` | about 30-40 minutes | It ends with `… passed`, maybe a few `skipped`, and no `failed`. |
| `$env:FLYFF_CLIENT = 'C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client'; npm run test:corpus` | about 10 minutes | No `failed`. Run `Remove-Item Env:FLYFF_CLIENT` afterwards. |

If one fails, send me the lines from the first `failed` down to the end.

## Piece 6, milestone 2: music and sound

The game's own music and sound, as the Windows client plays them. The music follows where you walk: the title track on the login screen, then each region's track in the world. The death, level-up, NPC and boss tracks cut in over it, and the region's track comes back from its start when they end. Effects come from the animations (swings, being hit, dying), footsteps, hits, criticals, skills, potions, equipping, picking up, gold, the shop, dropping items and every button. **Start → Option** has the Windows client's two sliders, **BGM** and **Sound Effect**. The browser remembers them.

**Before you start:** the iPhone check (step 9) needs the MP3 copies of the music, which FFmpeg makes. Install it once (`winget install --id Gyan.FFmpeg -e`), open a new PowerShell, and in the piece6 folder run `npm run convert -- --only audio,data --client "C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client"` (about a minute). It ends with `0 failed`.

**What the test character needs:** a character in Flaris that can fight, with a potion, a piece of equipment to put on and take off, and some penya. For step 6, a monster that can kill it, or a way to die. For step 5, a level-up close by, or a game-master character.

**Start the client** from the piece6 folder, as in milestone 0. Turn the sound up on each device. On the iPhone, put the ring/silent switch on ring: in silent mode it mutes the whole game, music included.

**Steps**, on the PC, an Android phone and an iPhone:

1. **The title track.** Open the page and wait. Success: no sound before you touch anything. Tap the Account field, or click it. Success: the title music starts, and keeps playing through the server and character lists.
2. **The town.** Enter Flaris. Success: the title music stops while it loads, then the Flaris town music plays. Each button you press clicks.
3. **The field and another town.** Walk north out of Flaris, to about x 7100, z 3638 (the stats panel shows where you are). Success: the field music starts. Teleport or walk to Saint Morning. Success: its own town music.
4. **The fight.** Attack a monster. Success: each swing has its sound, each hit its weapon sound, a critical its own, and the monster's hurt and death cries play. Your footsteps patter while you run. Use a skill. Success: its sounds play with its animation.
5. **The jingles.** Level up. Success: a short level-up tune cuts in, and the region's music comes back from its start after it. Talk to Benku in Flaris. Success: his dialog plays its own tune.
6. **Dying.** Let a monster kill you. Success: the death tune plays.
7. **Items.** Drink a potion, put on and take off a piece of equipment, pick up an item, and buy and sell at a shop. Success: each has its sound, and the gold changes ring.
8. **The Option window.** Tap **Start → Option**. Move **BGM** to 0: the music goes quiet, and the game goes on. Move **Sound Effect** to 0: no more effects. Put both back, reload the page and open the window again. Success: the sliders are where you left them.
9. **The browser's rules.** Switch to another tab or app for a minute during a fight, then come back. Success: everything was quiet while you were away, the music carries on, and no burst of old sounds plays. On an iPhone before iOS 18.4, the music plays at all (from its MP3 copy).

## Results

| Device | Browser | 1. Title | 2. Town | 3. Field and Saint Morning | 4. Fight | 5. Jingles | 6. Dying | 7. Items | 8. Option | 9. Browser rules | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PC | Chrome | | | | | | | | | | |
| Android phone | Chrome | | | | | | | | | | |
| iPhone | Safari | | | | | | | | | | |

## Pass and fail

Milestone 2 passes when every cell above is `pass` and the tests of the milestone 3 section pass (the two milestones are tested together).

**Listen closely to these,** because the tests can't judge them: left and right. A monster on the right of the screen should sound from the right. The Windows client's own left and right could not be checked here, so tell me if it sounds wrong. Also tell me any sound that plays twice.

## Piece 6, milestone 3: reconnect

When the game's connection drops on its own, the world now stays on screen, frozen, behind a box in the game's look. The box shows why, with **Reconnect** and **Back to login**. One tap logs you back in, to the same channel and character. Nothing you did before is sent again. The login is kept in memory only, for 5 minutes after the drop. The Windows client has no such box: this is the web's own.

**What the test character needs:** any character in Flaris, and its password. For step 4, a second device or browser to log the same account in from.

**Start the client** from the piece6 folder, as in milestone 0, with the servers and the gateway in the VM.

**Steps**, on the PC and an Android phone (the iPhone too, if you have time):

1. **The gateway stops.** In the VM, stop the gateway while you stand in Flaris. Success: the world freezes behind the box, which says the connection was lost. Nothing moves, and the keys do nothing.
2. **Reconnect.** Start the gateway again, wait 15 seconds (the server keeps a character outside a safe zone for 15 s), and tap **Reconnect**. Success: the box reads "Reconnecting…", the loading screen comes, and you stand in the game again, where the server says, with your items and HP. The keys work again: you can walk, and Escape opens the menu.
3. **Too soon** (phone only; write `n/a` for the PC, which reaches the VM inside itself, so its network cannot be cut this way). A gateway restart frees the account at once, so this step cuts the phone's network instead and leaves the gateway running. Turn airplane mode on while you stand in Flaris. When the box shows (it can take up to a minute), turn airplane mode off, wait for the network to come back, and tap **Reconnect** at once. Success: the box says "This account is still in the game. Wait a minute, then tap Reconnect." Wait a minute and tap again. Success: you are back in. If it still says the account is in the game, wait another minute, try again, and note how long it took.
4. **The same account elsewhere.** Stand in Flaris on the first device. On the second device, log the same account in. It says the account is already connected: tap **Disconnect it**, log in again, and enter the world. The first device now shows the box, as its connection was closed. Tap **Reconnect** on the first device. Success: the box says the account is still in the game, and the second device stays in the game: nothing kicks it.
5. **The 5 minutes.** Drop the connection again and wait 5 minutes without tapping. Success: the box says "The saved login has expired.", and only **Back to login** is left.
6. **Back to login.** Tap it. Success: the login form, with your account name already filled in.

## Results

| Device | Browser | 1. Stop | 2. Reconnect | 3. Too soon | 4. Elsewhere | 5. 5 minutes | 6. Back to login | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PC | Chrome | | | | | | | |
| Android phone | Chrome | | | | | | | |
| iPhone | Safari | | | | | | | |

## Pass and fail (milestones 2 and 3 together)

Milestones 2 and 3 pass when every cell of both tables is `pass` and the tests below pass.

**The tests (yours to run),** on the PC in PowerShell in the piece6 folder, with your own `npm run dev:client` stopped first:

| Command | How long | Success |
| --- | --- | --- |
| `winget install --id Gyan.FFmpeg -e`, then a new PowerShell and `npm run convert -- --only audio,data --client "C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client"` | about 5 minutes | The convert ends with `0 failed`. |
| `npm run test:e2e:client` | about 40-50 minutes | It ends with `… passed`, maybe a few `skipped`, and no `failed`. |
| `$env:FLYFF_CLIENT = 'C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client'; npm run test:corpus` | about 10 minutes | No `failed`. Run `Remove-Item Env:FLYFF_CLIENT` afterwards. |

If one fails, send me the lines from the first `failed` down to the end.

## Piece 6, milestone 5: performance and memory

How fast the game draws and how much memory it holds on each of your devices, measured with the Stats panel. M5 is judged on the **weakest** device against the targets:
- at least 30 fps in Flaris, standing and running, with the HUD open and monsters and players in view;
- at most about 400 MB (the `gpu (est)` and `heap` numbers added up);
- after a 10-minute loop, memory within 10% of its start.

**What changed in the Stats panel:**
- It has a new line, `draws … triangles …`: what the world drew in its last frame.
- Its `fps` is the real one. Before M5 it could never show under 4.
- Its fps line ends with `cpu … ms` (Part B): the time the page's own script took per frame. When `frame` is well over `cpu`, the device's graphics chip is what holds it back; when they are close, its processor.

**One round of readings covers both parts of M5.** Take them on the build with Part B in it (the piece6 folder as it is now).

**What Part B changes that you can see:** small objects far away (fences, flowers, lamps past 60 m; most others past 250 m) are no longer drawn, as in Neuz, which uses the same distances. Say whether that is all right (the "Look" line below).

**Start the client** from the piece6 folder, with the servers and the gateway in the VM, as in milestone 3:

```bash
$env:GATEWAY_PROXY = 'ws://192.168.100.141:8090'; npm.cmd run dev:client
```

**Open the Stats panel:**
- On a phone or tablet, tap **Stats** in the row of small buttons.
- On the PC, it is always open at the top left.
- On each device, tap **set device name** once, so the panel says which device it is.

**What the test character needs:** any character in Flaris. For players in view, a second account logged in on another device in Flaris.

**The three spots.** Stand still for 10 seconds before each reading.
1. **The Flaris square** (x 6968, z 3328, as the panel shows), standing still, with the Navigator and the chat open as they open by default.
2. **Running:** run around the square for 30 seconds, and read the panel at the end while still running.
3. **The field north of Flaris** (about x 7100, z 3638), with monsters in view. Read once standing, then once in the middle of a fight with one.

**At each spot, write down:** fps, frame (ms), cpu (ms), gpu (est), heap (`n/a` on Safari), draws and triangles. Do it on the iPhone, the Android phone, the iPad and the Android tablet, and on the PC as a reference.

**On the iPhone and the iPad (Safari):** also check that the character's face in the status window, the picture in the inventory and the characters in the lobby all appear, within a few seconds. M5 reads them back from the graphics chip in a new way, tested only in Chrome.

**The 10-minute walk, on the weakest device** (the one with the lowest fps at spot 3):
1. In Flaris, after a minute, note `gpu (est)` and `heap`.
2. Walk a closed loop around the same few streets for 10 minutes.
3. Back where you started, note them again.

## Results

| Spot | Device | Browser | fps | frame ms | cpu ms | gpu (est) | heap | draws | triangles | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1. Square | iPhone | Safari | | | | | | | | |
| 1. Square | Android phone | Chrome | | | | | | | | |
| 1. Square | iPad | Safari | | | | | | | | |
| 1. Square | Android tablet | Chrome | | | | | | | | |
| 1. Square | PC | Chrome | | | | | | | | |
| 2. Running | iPhone | Safari | | | | | | | | |
| 2. Running | Android phone | Chrome | | | | | | | | |
| 2. Running | iPad | Safari | | | | | | | | |
| 2. Running | Android tablet | Chrome | | | | | | | | |
| 2. Running | PC | Chrome | | | | | | | | |
| 3. Field, standing | iPhone | Safari | | | | | | | | |
| 3. Field, standing | Android phone | Chrome | | | | | | | | |
| 3. Field, standing | iPad | Safari | | | | | | | | |
| 3. Field, standing | Android tablet | Chrome | | | | | | | | |
| 3. Field, standing | PC | Chrome | | | | | | | | |
| 3. Field, fighting | iPhone | Safari | | | | | | | | |
| 3. Field, fighting | Android phone | Chrome | | | | | | | | |
| 3. Field, fighting | iPad | Safari | | | | | | | | |
| 3. Field, fighting | Android tablet | Chrome | | | | | | | | |
| 3. Field, fighting | PC | Chrome | | | | | | | | |

The 10-minute walk on ____ (the weakest device): after 1 minute, gpu (est) ____, heap ____; after 10 minutes, gpu (est) ____, heap ____.

## Pass and fail

Look (Part B: far small objects not drawn, as in Neuz): all right / not all right ____

There is no pass or fail for you here. Send me the table, and I'll compare it with the targets. Part B has made the fixes the PC's measurements called for; if the weakest device still misses 30 fps, its `frame` and `cpu` columns say which lever is next (the ground's level of detail, as Neuz draws it, if the graphics chip; per-frame work if the processor). Anything that changes the look on a phone is shown to you before it is kept.

**The tests (yours to run),** on the PC in PowerShell in the piece6 folder, with your own `npm run dev:client` stopped first:

| Command | How long | Success |
| --- | --- | --- |
| `npm.cmd run test:e2e:client` | about 10-15 minutes (it now draws on the PC's GPU) | It ends with `… passed`, maybe a few `skipped`, and no `failed`. |
| `npm.cmd run test:soak:client` | about 12 minutes | `1 passed`. Send me its `lap …` lines. |
| `npm.cmd run test:firstload:client` | about 3 minutes | `1 passed`, at about 10.7 MiB against 15 MiB. Send me its `first load:` line. |
| `npm.cmd run test:perf:client` | about 1 minute | The frame in the phone view with the processor slowed 4 times, a stand-in for a weak phone's. Send me its `frame rate:` line, pass or fail: it may still fail running (see the checkpoint). |

If something else fails, send me the lines from the first `failed` down to the end.

## Piece 7, milestone 0: the classic NPC dialogue

Talking to an NPC now works as in the Windows client. A tap on an NPC within 20 steps opens its menu beside it, or runs its only entry at once. The menu is a white box listing the NPC's entries in the game's order, with entries the browser cannot do yet greyed. **Dialog** opens the 512 × 320 dialogue window with the NPC's picture on the left, the text page by page with the arrow button, the keyword buttons below, and Yes / No / OK buttons on the last page. **Trade** and **Teleport** open the shop and the teleporter as before. A tap on an NPC farther away walks you to it, and a second tap opens the menu. While the dialogue is open you cannot move, as in the Windows client (it holds the keys and hides the joystick); it closes when the NPC leaves, on its close button, on Escape, or when the NPC ends the talk. A tap on the text also turns the page. Quest lines show in the dialogue (**New Quest**, **Quests in Progress**), but taking and handing in quests is milestone 1.

**What the test character needs:** any job, level 1 to 15, in Flaris, with at least one item in the inventory to drop, and enough penya for one shop item.

**Start the client** from the piece7 folder: stop your own `npm run dev:client` first (it may be running from the piece6 folder), then in PowerShell, with the servers and the gateway in the VM:

```
cd C:\Users\silec\Desktop\FlyFF\Bakbak\FlyffWeb-worktrees\piece7
$env:GATEWAY_PROXY = 'ws://<VM-IP>:8090'
npm run dev:client
```

**Steps**, on the PC and a landscape phone:

1. **Julia's menu.** Tap Julia (Flaris, by the square). Success: a white menu at her right shoulder: Dialog, Trade, then Deposit, Guild Ranking, Guild Duel ranking, Overall guild ranking and Enter quiz event greyed. No Guild Warehouse.
2. **Dialog.** Tap **Dialog**. Success: the dialogue window opens near the top (centred on the phone), with Julia's picture on the left and the title "Dialog". Her greeting shows, with **Introduction** and **Farewell** below. If she has a quest for you, **New Quest** is on its own row. A long text scrolls inside its box.
3. **Pages and keys.** Tap **Introduction**. Success: her answer replaces the text, and the title reads "Introduction". Where the text has more pages, the small arrow at the right (or a tap on the text) moves on, and Yes / No / OK buttons show only on the last page. Tapping two keys quickly sends only the first. If she offers a quest with Yes / No, tap **New Quest**: the list shows, and the Yes / No buttons are gone.
4. **The shop from the menu.** Close the dialogue, tap Luda (the shop next to Julia), and choose **Trade**. Success: her shop opens as before. Buy one item.
5. **The teleporter.** Tap the Flaris teleporter NPC and choose **Teleport**. Success: the map of destinations opens as before.
6. **Walking up.** Stand about 30 steps from an NPC and tap it. Success: no menu yet. You walk up to it, and a second tap opens the menu.
7. **Moving closes the menu.** Tap Julia to open her menu, then press **W** (or push the joystick). Success: the menu closes. (The open dialogue does not let you move at all, as in the Windows client.)
8. **After a drop.** Drop an item, then at once tap an NPC and choose **Dialog**. Success: nothing opens for 3 seconds. After that it opens.
9. **Escape** (PC only). Open the menu and press Escape: it closes. Open the dialogue and press Escape: it closes.
10. **An NPC with one entry the browser cannot open.** Tap the Flaris hair shop NPC (or the bank-only NPC). Success: a menu with that one entry, greyed (for example "Beauty Shop" or "Deposit"); tapping it does nothing.
11. **An NPC's music.** Tap Benku (MaFl_Benku, in Flaris) and choose **Dialog**, with the music on (Start → Option). Success: his own track starts when the dialogue opens, not before. If you cannot find him, write `n/a`.

## Results

| Device | Browser | 1. Menu | 2. Dialog | 3. Pages | 4. Shop | 5. Teleporter | 6. Walk up | 7. Moving | 8. Drop | 9. Escape | 10. One entry | 11. Music | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PC | Chrome | | | | | | | | | | | | |
| Android phone | Chrome | | | | | | | | | n/a | | | |
| iPhone | Safari | | | | | | | | | n/a | | | |

## Pass and fail

Milestone 0 passes when every cell of the table is `pass` (or `n/a` where it says so) and the tests below pass.

**The tests (yours to run),** on the PC in PowerShell in the piece7 folder, with your own `npm run dev:client` stopped first:

| Command | How long | Success |
| --- | --- | --- |
| `npm test` | about 2 minutes | `Tests … passed`, and no `failed`. |
| `npm run typecheck` | about 1 minute | It ends with no `error`. |
| `npm run test:e2e:client` | about 10 minutes | It ends with `… passed`, maybe a few `skipped`, and no `failed`. |
| `$env:FLYFF_CLIENT = 'C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client'; npm run test:corpus` | about 10 minutes | No `failed`. Run `Remove-Item Env:FLYFF_CLIENT` afterwards. |

The piece7 folder's `dist/assets` already has the NPC pictures and the dialogue's pictures. For another folder's assets, run `npm run convert -- --client "C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client" --only "WndDialogEx*,wndButtEnter*,QuestUiPaper*,char*,data"` there (about 1 minute, ends with `0 failed`).

If one fails, send me the lines from the first `failed` down to the end.

## Piece 7, milestone 1: quests

Quests now work as in the Windows client. **Q** (or Start → **Quest Diary**) opens the quest window: four tabs (Scenario, General, Request Office, Event), a tree of folders and quests, and a filter (All Quests, In Progress, Completed). A tap on a quest opens its detail beside the list: what to do, the conditions with their counts, and the rewards. The box before a quest ticks it for the **tracker**, the list of up to five quests at the right edge of the screen, 220 px down (on a phone, under the shortcut buttons). A condition with a place marks it on the world map. Taking and handing in quests happens in the NPC dialogue, which now shows each quest's levels and the yellow paper for a quest ready to hand in. The kill counts, "Quest Complete!" and the cancel line show among the messages and in the chat, with the quest jingles.

On a phone the quest window fills the screen: the list on the left, the detail on the right.

**What the test characters need:**
- a new Vagrant of level 1 to 5, in Flaris, for the starter quest;
- a Vagrant of level 15 (a GM account helps), for the Mercenary chain;
- any character of level 30 or more, in Flaris, for a quest to abandon.

**Start the client** from the piece7 folder as for milestone 0 (stop your own `npm run dev:client` first):

```
cd C:\Users\silec\Desktop\FlyFF\Bakbak\FlyffWeb-worktrees\piece7
$env:GATEWAY_PROXY = 'ws://<VM-IP>:8090'
npm run dev:client
```

**Steps**, on the PC and a landscape phone:

1. **Take a starter quest.** With the level 1 to 5 Vagrant, talk to Losha (Flaris) and take **A Vagrant's First Steps (1)**: in the dialogue, **New Quest**, the row "[1~5] A Vagrant's First Steps (1)" with the green paper, then Yes. Success: "You've received the quest" (or the server's own line) among the messages, and **Q** shows the quest under General › Flaris, with its detail "Defeat Small Aibatt (0/15)".
2. **Progress and the tracker.** Tick the quest's box. Success: the quest and its row show at the right edge. Kill a Small Aibatt. Success: "Defeat Small Aibatt (1/15)" among the messages and in the chat, and the tracker and the detail say 1/15.
3. **Hand it in.** Kill the rest, then talk to Luda. Success: under **Quests in Progress** the row has the yellow paper. Hand it in. Success: the rewards' lines, "Quest Complete!" and the end jingle; the quest leaves the tracker, and with the filter on **Completed** it shows grey.
4. **The Mercenary chain.** With the level 15 Vagrant, take **The Path of the Mercenary** from Mustang (the row reads "[15~15] The Path of the Mercenary"), finish it, then take and finish **Mercenary Arms** (Mustang to Andy). Success: each quest shows under General › 1st Job Change while it runs, and moves to Completed at its end. Stop before the job change itself (milestone 2).
5. **Abandon a quest.** With the level 30 character, take **Revenge of Red Bang Troupe** from Luda. Open **Q**, tap the quest, then the remove button at the bottom left. Success: a box asks "Are you going to cancel the quest?" (or the server's text). Cancel does nothing; OK removes the quest, and "Revenge of Red Bang Troupe quest has been cancelled." shows. The remove button stays greyed while no quest is selected, for a completed quest, and while an NPC dialogue is open.
6. **A sixth box.** With five quests ticked (or as many as you have, then skip), tick a sixth. Success: it stays unticked, and a line says you cannot check more. If you cannot get six quests, write `n/a`.
7. **A destination.** In a quest's detail (or the tracker), tap a condition with a place, such as "Defeat Small Aibatt". Success: the world map opens on the whole continent with a blinking mark at the place; the continent's own button (Flaris) shows it there too. Close the map and open it again with **M**: the mark is still there. It goes when that quest ends.
8. **The phone panel and the tracker** (phone only). Open the quest window. Success: it fills the screen above the task bar, the list on the left, the detail on the right, both scroll, and the joystick hides. Close it. Success: the tracker sits under the shortcut buttons, clear of the joystick, the attack and jump buttons and the task bar; with four or more ticked quests it scrolls.

## Results

| Device | Browser | 1. Take | 2. Tracker | 3. Hand in | 4. Mercenary | 5. Abandon | 6. Sixth box | 7. Destination | 8. Phone | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PC | Chrome | | | | | | | | n/a | |
| Android phone | Chrome | | | | | | | | | |
| iPhone | Safari | | | | | | | | | |

## Pass and fail

Milestone 1 passes when every cell of the table is `pass` (or `n/a` where it says so) and the tests below pass.

**The tests (yours to run),** on the PC in PowerShell in the piece7 folder, with your own `npm run dev:client` stopped first:

| Command | How long | Success |
| --- | --- | --- |
| `npm test` | about 2 minutes | `Tests … passed`, and no `failed`. |
| `npm run typecheck` | about 1 minute | It ends with no `error`. |
| `npm run test:e2e:client` | about 10 minutes | It ends with `… passed`, maybe a few `skipped`, and no `failed`. |
| `$env:FLYFF_CLIENT = 'C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client'; npm run test:corpus` | about 10 minutes | No `failed`. Run `Remove-Item Env:FLYFF_CLIENT` afterwards. |

The piece7 folder's `dist/assets` already has the quest catalog (`data/quests.json`) and the quest window's pictures. For another folder's assets, run `npm run convert -- --client "C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client" --only "ButtRemoveQuest*,ButtClose*,ButtCheck*,ButtDestination*,buttTree*,data"` there (about 1 minute, ends with `0 failed`).

If one fails, send me the lines from the first `failed` down to the end.

## Piece 7, milestone 2: jobs and their weapons

The first jobs now play as in the Windows client. A job change updates the Character and Skill windows, with the level-up effect, its music and the chat line. The Mercenary's, Assist's and Acrobat's weapons swing with their own combos (the yoyo from 6 m, two swings). The wand charges while held and shoots on release, with the gauge over your head and a missile that grows with the charge. The bow shoots arrows, needs them in the arrow slot, and charges like the wand. Other players' wand and bow shots are seen. The first-job skills cast, fly and hit, and buffs show their icons and change your numbers. (The quest that gives the Mercenary job is milestone 1. Here the jobs come from GM commands.)

**The test characters:** make them with GM commands. Start with `/level Vagrant 15`, then `/changejob Mercenary` (or Acrobat, Assist, Magician). Give each a first-job weapon: the Petal Sword, a Plim Stick and Overam Knuckles, the Itun yoyo, the Woodness Bow with arrows, the Seal Wand. Spend skill points on two skills, and put the skills on the task bar. A second browser player helps with steps 4 and 6.

**Start the client** from the piece7-m2 folder. Stop your own `npm run dev:client` first. Then, in PowerShell, with the servers and the gateway in the VM:

```
cd C:\Users\silec\Desktop\FlyFF\Bakbak\FlyffWeb-worktrees\piece7-m2
$env:GATEWAY_PROXY = 'ws://<VM-IP>:8090'
npm run dev:client
```

**Steps**, on the PC and a landscape phone:

1. **The change.** Use `/changejob Magician` on a level 15 Vagrant. Success:
   - the level-up effect and its music play;
   - the line "Welcome to the wonderful world of Magicians!" shows;
   - the Character window reads Magician;
   - the open Skill window shows the Magician panel (PC) and the Magician skills.
2. **Mercenary.** Fight an Aibatt with the Petal Sword, then with an axe. Success: the swings chain into the combo of your level. Use Splmash: its effect plays and the Aibatt loses HP. With a shield, use Protection: its effect stays on you for its time.
3. **Acrobat.**
   - **Yoyo:** with the Itun yoyo, attack from far. Success: you stop about 6 m away, swing twice, and the yoyo flies out and back. A wall between you prints "This action has been blocked by an obstacle.." and you do not swing.
   - **Bow, no arrows:** take the arrows off and attack. Success: "Equip arrows first." and no shot.
   - **Bow, with arrows:** put the arrows on. A tap shoots at once. A press held on the Aibatt fills the gauge over your head, and the let-go shoots. Held to full, it shoots by itself.
   - **Junk Bow:** three arrows fly, and four hits land.
4. **Assist.** Fight with the Plim Stick, then the Overam Knuckles. Select the second player with a tap: no attack starts. Success:
   - Healing on yourself and on that player casts (a cyan glow while casting), then heals;
   - the healed player reads "<your name> uses Healing.";
   - Heap Up on that player shows its icon on their screen, and their Character window's STA rises.
5. **Magician.** Equip the Seal Wand. Success:
   - a press held on an Aibatt fills the gauge, and the missile is bigger the longer you hold;
   - a quick tap shoots a small missile;
   - a second tap on the Aibatt does not start an auto-attack;
   - on the phone, the Attack button held does the same as the held press;
   - Mental Strike casts and hits;
   - Boomerang casts, flies and hits.
6. **Others' shots.** The second player shoots the wand and the bow at a monster. Success: you see their motion and the missile or the arrow, and its hit.
7. **A ranged monster.** If a ranged monster is near Flaris, let it attack you. Success: its missile flies at you and your HP drops. If none is near, write `n/a`.

## Results

| Device | Browser | 1. Change | 2. Mercenary | 3. Acrobat | 4. Assist | 5. Magician | 6. Others | 7. Ranged monster | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PC | Chrome | | | | | | | | |
| Android phone | Chrome | | | | | | | | |
| iPhone | Safari | | | | | | | | |

## Pass and fail

Milestone 2 passes when every cell of the table is `pass` (or `n/a` where it says so) and the tests below pass.

**The tests (yours to run),** on the PC in PowerShell in the piece7-m2 folder, with your own `npm run dev:client` stopped first:

| Command | How long | Success |
| --- | --- | --- |
| `npm test` | about 2 minutes | `Tests … passed`, and no `failed`. |
| `npm run typecheck` | about 1 minute | It ends with no `error`. |
| `$env:FLYFF_CLIENT = 'C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client'; npm run test:corpus` | about 5 minutes | `… passed`, and no `failed`. |
| `npm run test:e2e:client` | about 10 minutes | It ends with `… passed`, maybe a few `skipped`, and no `failed` (`jobs.spec.ts` is the new file). |

## Piece 7, milestone 3: Blinkwings and scrolls

The Town Blinkwing, the place Blinkwings and the Scroll of Return now work from the inventory and the task bar, as in the Windows client.

- **The cast.** Using a Blinkwing starts the server's 10-second cast (the Scroll of Return's is 4 seconds). The character stands with the Blinkwing's ready effect around it, and a gauge fills over its head. The other players see the effect too.
- **Cancelling.** Walking forward or back, jumping, tapping the ground, using a skill, attacking or being hit cancels the cast. Turning does not.
- **The move.** When the cast ends, the server moves the character: in the same world the camera follows, and another world goes through the loading screen.
- **The Scroll of Return.**
  - Using it first asks with a box, then a window to choose Flaris, "Sain City" or "Darken City".
  - Its 4-hour buff icon always blinks.
  - Double-clicking that icon (two taps on a phone) brings you back to where you used it.
- **Refusals** show the Windows client's lines. Using a Blinkwing while walking says "You can use it when you stand up."; a level that is too low is the server's refusal, after the cast.

**What the test characters need:**
- any character in Flaris with some penya, for Marche's shop;
- a GM account, to give a Blinkwing of Volcan (item 4811) and a Scroll of Return (item 10469).

**Start the client** from the piece7 folder as for milestone 0 (stop your own `npm run dev:client` first):

```
cd C:\Users\silec\Desktop\FlyFF\Bakbak\FlyffWeb-worktrees\piece7
$env:GATEWAY_PROXY = 'ws://<VM-IP>:8090'
npm run dev:client
```

**Steps**, on the PC and a landscape phone:

1. **Buy Blinkwings.** Talk to Marche (Flaris' magic shop) and open the third tab. Success: it sells the Blinkwings of Flaris, Saint Morning and Darkon and the Town Blinkwing. Buy a Town Blinkwing and a Blinkwing of Saint Morning.
2. **A Town Blinkwing from the task bar.** Walk out of town, put the Town Blinkwing on the task bar and use it (F1, or a tap). Success:
   - the ready effect plays around the character;
   - the gauge over the head fills over 10 seconds;
   - the character then stands at Flaris' revival point;
   - the count in the bag goes down by one.
3. **Cancel by walking.** Use a Blinkwing, then walk forward (W, or the joystick) during the cast. Success: the effect and the gauge go, and the character stays where it is. Turning alone (A and D) does not cancel it.
4. **Refused while walking.** Hold W (on the phone, hold the joystick) and use a Blinkwing. Success: "You can use it when you stand up." shows, and nothing happens.
5. **Another world.** As a GM, give yourself a Blinkwing of Volcan and use it from the bag (double-click, or a tap then **Use**). Success: after the cast, the loading screen, then Volcane.
6. **The Scroll of Return.** As a GM, give yourself a Scroll of Return and use it.
   - Success: a box asks whether to use the item; OK opens "Choose the Village to Return" with Flaris checked.
   - Pick "Sain City" and OK. Success: after 4 seconds the character is in Saint Morning, and the scroll's icon blinks among the buffs.
   - Double-click the icon (two quick taps on the phone). Success: after 4 seconds the character is back where it used the scroll, and the icon goes.
   - Known gap: after logging out and back in while the scroll's 4 hours run, its icon (and so its way back) is missing; the browser does not read the own character's buffs at entry yet. A change of world keeps it.
7. **The phone** (phone only). Do steps 2, 3 and 6 on the phone. Success:
   - the gauge sits over the head;
   - the village window is whole on the screen, with readable text, and its radios and OK can be tapped;
   - the joystick hides while the window is open.

## Results

| Device | Browser | 1. Buy | 2. Town | 3. Cancel | 4. Refused | 5. World | 6. Scroll | 7. Phone | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PC | Chrome | | | | | | | n/a | |
| Android phone | Chrome | | | | | | | | |
| iPhone | Safari | | | | | | | | |

## Pass and fail

Milestone 3 passes when every cell of the table is `pass` (or `n/a` where it says so) and the tests below pass.

**The tests (yours to run),** on the PC in PowerShell in the piece7 folder, with your own `npm run dev:client` stopped first:

| Command | How long | Success |
| --- | --- | --- |
| `npm test` | about 2 minutes | `Tests … passed`, and no `failed`. |
| `npm run typecheck` | about 1 minute | It ends with no `error`. |
| `$env:FLYFF_CLIENT = 'C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client'; npm run test:corpus` | about 5 minutes | `… passed`, apart from two known stale tests in `tools/convert/test/gameData.corpus.test.ts` ("writes every catalog without a failure" and "skills: the levels are the rows …"), which fail on main too. |
| `npm run test:e2e:client` | about 10 minutes | It ends with `… passed`, maybe a few `skipped`, and no `failed` (`travel-items.spec.ts` is the new file). |

## Piece 7, milestone 4: parties

Parties now work as in the Windows client. A player's menu (a right click on the PC, a second tap on a phone) invites, and the other player's box says Yes or No. The party window (P, or Start → Party) shows the members, the party's level, EXP and points, Leave, Hand Over, the item and EXP modes and the advanced party, with a Skill tab. The quick view shows each member's HP. Members' names are green, their HP bars float over them, they show on the Navigator and the world map, and the chat's Party view talks to the party. An advanced party's skills go on the task bar; their effects, icons and lines show.

**The test characters:** two browser players (two accounts) in Flaris, near each other. Give one GM rights for `/partylevel <level> [points]` (`/plv`, GM level 3).

**Start the client** from the piece7-m4 folder. Stop your own `npm run dev:client` first. Then, in PowerShell, with the servers and the gateway in the VM:

```
cd C:\Users\silec\Desktop\FlyFF\Bakbak\FlyffWeb-worktrees\piece7-m4
$env:GATEWAY_PROXY = 'ws://<VM-IP>:8090'
npm run dev:client
```

**Steps**, on the PC and a landscape phone (A is the GM, B the other player):

1. **Forming.** A opens B's menu (PC: a right click on B; phone: tap B, then tap B again) and taps "Invite to join party". Success:
   - B sees "A invites you to join the party. Do you accept?" and taps Yes;
   - A sees "Party has been created." and "B has joined the party."; B sees "A has joined the party.";
   - both see the other's name in green, and an HP bar over the other's head.
2. **The windows.** P (and Start → Party). Success:
   - the party window and the quick view open; P again closes both;
   - on the phone, the window fills the screen and the quick view sits under the status window;
   - a tap on B's row selects B as the target; as an Assist, Healing on B works (milestone 2).
3. **EXP.** Kill a monster near each other. Success: the window's EXP (and, at a level up, the points) change.
4. **Chat.** In the chat's Party view, A types a line. Success: B gets the line in the Party view, and a bubble over A.
5. **Lead and leave.**
   - A selects B's row and taps Hand Over. Success: B is the leader (the "L" moves, B's name is green in the windows).
   - B leaves (Leave, then Yes). Success: "You have left the party." for B and "B has left the party." for A.
   - Form the party again; the leader selects the other's row and taps Leave (a kick), then Yes. Success: the party ends for both.
6. **Advanced.** The leader types `/plv 10`, then taps Change in the party window. Success:
   - "Convert to an Advanced Party?", OK, then the name box with "Advance Party";
   - a name like `1abc` is refused with its box; a good name (letters, 4 to 16) is sent, and the window shows it;
   - `/plv 20 100`: the Skill tab shows the 8 skills, Linked Attack black, the higher ones red;
   - drag Call and Linked Attack to the task bar and use them: Call's marks show over the leader (and over each member, pointing to the leader); Linked Attack's icon shows at the top of the screen with its time, and the line "The party skill Linked Attack has been used." shows.
7. **Far.** Walk apart until the other is out of view. Success: the other's row turns grey, the HP bar goes, and the world map (M) shows the other's yellow arrow and name within about 10 s.
8. **A Windows player in the party.** Part of milestone 6's live session: write `n/a` here.

## Results

| Device | Browser | 1. Forming | 2. Windows | 3. EXP | 4. Chat | 5. Lead and leave | 6. Advanced | 7. Far | 8. Windows | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PC | Chrome | | | | | | | | n/a | |
| Android phone | Chrome | | | | | | | | n/a | |
| iPhone | Safari | | | | | | | | n/a | |

## Pass and fail

Milestone 4 passes when every cell of the table is `pass` (or `n/a` where it says so) and the tests below pass.

**The tests (yours to run),** on the PC in PowerShell in the piece7-m4 folder, with your own `npm run dev:client` stopped first:

| Command | How long | Success |
| --- | --- | --- |
| `npm test` | about 2 minutes | `Tests … passed`, and no `failed`. |
| `npm run typecheck` | about 1 minute | It ends with no `error`. |
| `$env:FLYFF_CLIENT = 'C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client'; npm run test:corpus` | about 5 minutes | `… passed`, and no `failed`. |
| `npm run test:e2e:client` | about 10 minutes | It ends with `… passed`, maybe a few `skipped`, and no `failed` (`party.spec.ts` is the new file). |

## Piece 7, milestone 5: flying

The rides now fly, as in the Windows client: brooms, boards and sticks, from level 20 (the Beginner's stick at any level).

- **Taking off and landing.** Using a ride from the task bar or the bag takes off; using it again (or the ride's slot in the inventory, or **Land** on the phone) lands, and the character falls to the ground. The ride is drawn under the character, and the camera follows behind it and tilts with it.
- **Flying on the PC.** Space starts and stops the thrust, W dives (only above the ground), S climbs, A and D turn, and holding the right mouse button steers with the mouse. X turns the turbo on and off once the turbo has fuel: the view widens, the camera comes in close, and a gauge over the head shows the turbo's fuel, with the speed beside it. The arrows still turn the camera.
- **Flying on the phone** (remade 2026-11-28). Push the stick to fly; let go, or pull it back, and the flier glides to a hover. Sideways turns: a slight push turns gently, a full push at the broom's full rate. Hold **Climb** (up arrow, the Action Slot button's place) or **Dive** (down arrow, Jump's place) to go up or down; on the let-go the nose levels by itself. **Turbo** (flame) and **Land** (curved arrow onto the ground) sit to their left. Attack and the quick slots stay in the air.
- **Fighting in the air.** Only flying monsters can be fought in the air (and only walking ones on the ground). Click or tap one to select it (the Windows client needs Tab; Tab works too; nothing else can be picked in the air, and NPCs' menus wait for the ground), then hold the left button, Insert, or the phone's Attack: the swing hits within 3 m; a wand fires when the target is in front within 64 m. Z follows the selected target. No skills in the air.
- **Places without flight.** Flying into a place where flight is forbidden puts the character down, as the Windows client does. Taking off there is refused with "You cannot fly here."
- **Others flying** are seen on their rides, tilting as they climb and dive.

**What the test characters need:**
- a level 20 character with some penya in Flaris, for Dior's shop (the Magic Broom and the Accelor Fuel);
- a second account (any level), to watch from.

**Start the client** from the piece7 folder as for milestone 0 (stop your own `npm run dev:client` first):

```
cd C:\Users\silec\Desktop\FlyFF\Bakbak\FlyffWeb-worktrees\piece7
$env:GATEWAY_PROXY = 'ws://<VM-IP>:8090'
npm run dev:client
```

**Steps**, on the PC and a landscape phone:

1. **Buy a ride.** Talk to Dior in Flaris and buy a Magic Broom and an Accelor Fuel. Success: both are in the bag.
2. **Take off from the task bar.** Put the broom on the task bar and use it (F1, or a tap). Success: the character sits on the broom, in the air, and the flying music plays (the first time; another track after that).
3. **Fly.** Press Space, then steer with W/S and A/D, and with the mouse while the right button is held. Success: the character flies along its nose, climbs and dives, and turns; Space again stops the thrust and it glides to a stop; the camera stays behind and tilts with the nose.
4. **Turbo.** Use the Accelor Fuel while flying, then press X with the thrust on. Success: the gauge over the head fills, the view widens and the camera comes in close; the gauge empties, and the turbo stops by itself when it is empty.
5. **Fight in the air.** Fly to a Small Mothbee near Flaris, select it (a click, or Tab) and hold the left button. Success: the character swings at it within reach and the damage numbers show; a ground monster cannot be selected for an attack in the air.
6. **No flight there.** Fly into a place where flight is forbidden. Success: the character is put down there and falls to the ground.
7. **Land from the bag.** Take off again, then double-click the broom in the bag (or its slot in the inventory). Success: the character falls to the ground and stands. Over water or a cliff edge it may refuse to land: try again over open ground.
8. **Seen by another.** Log the second account in beside the first and fly with the first. Success: the second sees the first on its broom, moving and tilting smoothly.
9. **The phone** (phone only). Do steps 2 to 7 on the phone: fly with the stick alone, turn gently and sharply, hold **Climb** and **Dive** while the stick steers, tap **Turbo** with fuel, then **Land**. Use a potion from a quick slot in the air. Success: no button needs to be held to fly; the four flight buttons show only while flying, cover neither the stick, Attack nor a quick slot, show their pictures, and do what they say; the nose is level a moment after Climb or Dive is let go.

## Results

| Device | Browser | 1. Buy | 2. Take off | 3. Fly | 4. Turbo | 5. Fight | 6. No flight | 7. Land | 8. Seen | 9. Phone | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PC | Chrome | | | | | | | | | n/a | |
| Android phone | Chrome | | | | | | | | | | |
| iPhone | Safari | | | | | | | | | | |

## Pass and fail

Milestone 5 passes when every cell of the table is `pass` (or `n/a` where it says so) and the tests below pass.

**The tests (yours to run),** on the PC in PowerShell in the piece7 folder, with your own `npm run dev:client` stopped first:

| Command | How long | Success |
| --- | --- | --- |
| `npm test` | about 2 minutes | `Tests … passed`, and no `failed`. |
| `npm run typecheck` | about 1 minute | It ends with no `error`. |
| `$env:FLYFF_CLIENT = 'C:\Users\silec\Desktop\FlyFF\Bakbak\Blouflash VS22 V15\Client'; npm run test:corpus` | about 5 minutes | `… passed`, apart from two known stale tests in `tools/convert/test/gameData.corpus.test.ts` ("writes every catalog without a failure" and "skills: the levels are the rows …"), which fail on main too. |
| `npm run test:e2e:client` | about 10 minutes | It ends with `… passed`, maybe a few `skipped`, and no `failed` (`flight.spec.ts` is the new file). |

## 2026-11-05: Buff Pang, the buff icons, and premium items

- **Buff Pang.** Its menu's **Get Buffed!** works: a low-level character gets its buffs, and their icons show.
- **The buff icons move.** Press an icon and drag: the whole group follows, stays on the screen, and keeps its place until the page is reloaded (also after a Blinkwing to another world). A press beside the icons still goes to the world.
- **On a phone the buff icons are half size.** The PC is unchanged.
- **Premium items and scrolls are used** from the bag and the task bar as in the Windows client: buff scrolls, Amplification (ES) scrolls, Full Shout, Common Bank, Party Skill Full, Activition, Upcut Stone, Velocity, Blessing, Re-Stat, Re-Skill, boxes, and the like. Their buffs show with the item's icon and the time left under it ("59min", "3hr"); stacked ES scrolls share one icon with small copies under it; a premium timer (Full Shout, Common Bank ...) shows only in its last 30 minutes, as in the Windows client. Some ask first (the protection and smelting scrolls, Blessing, Re-Skill, Re-Stat): OK uses them.
- **Not in the browser:** items that need a second item (upgrade cards, awakening scrolls) or open a window the browser lacks (name and guild name change, Custody, hair and face coupons, sex change, transmute, character seal, party summon, class change, pets, maps, tickets, monster summon, batteries).

**What the test characters need:** a level 1-30 character in Flaris, by Buff Pang; and, in its bag, a few premium items from the web shop or a GM (for example an ES scroll, a Full Shout 15, a Scroll of SProtect, a Re-Skill, a gift box).

**Start the client** from the buffs-premium folder (stop your own `npm run dev:client` first):

```
cd C:\Users\silec\Desktop\FlyFF\Bakbak\FlyffWeb-worktrees\buffs-premium
$env:GATEWAY_PROXY = 'ws://<VM-IP>:8090'
npm run dev:client
```

**Steps**, on the PC and a landscape phone:

1. **Buff Pang.** Talk to Buff Pang in Flaris and choose **Get Buffed!** Success: four buff icons show (Quick Step, Haste, Heap Up and Accuracy, for an hour); a character above level 30 gets a line saying the level range instead.
2. **Move the icons.** Press a buff icon and drag it across the screen. Success: the group follows and stays where it is let go; dragged at an edge, it stops at the edge; a tap beside the icons still walks.
3. **Phone size** (phone only). Success: the buff icons are half the size they were, and their numbers still read.
4. **A buff scroll.** Use an ES scroll from the task bar. Success: its icon shows with "59min" under it; the tooltip (PC) says the EXP bonus and the time left.
5. **A premium timer.** Use a Full Shout 15. Success: it is used (the bag's count goes down); its icon shows only in its last 30 minutes, as in the Windows client.
6. **A box.** Use a Scroll of SProtect (or Re-Skill from the bag). Success: a box asks first; Cancel does nothing, OK uses it.
7. **A gift box.** Use a gift box. Success: the items it gives arrive in the bag, with a line naming each.

## Results

| Device | Browser | 1. Buff Pang | 2. Move | 3. Phone size | 4. Buff scroll | 5. Timer | 6. Box | 7. Gift box | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PC | Chrome | | | n/a | | | | | |
| Android phone | Chrome | | | | | | | | |
| iPhone | Safari | | | | | | | | |
| iPad | Safari | | | | | | | | |

### More checks for the same branch (second round, 2026-11-05)

8. **Sunstone.** Double-click a Sunstone in the bag (phone: tap it, then **Use**), then click a weapon or armour piece in the bag. Success: the cursor changes and an effect plays on the character; about 4 s later the item becomes +1 (or the failure line shows). From +3, a box asks first. A ring is refused with "This item cannot be used."
9. **Moonstone.** The same with a ring or earring. Success: it becomes +1.
10. **Element and socket cards, random scrolls, awakening scrolls.** The same flow; a random scroll asks once more after the wait.
11. **Cancel.** Start with a Sunstone, then right-click the bag or walk. Success: the cursor and effect go; nothing is sent.
12. **Item tooltips.** Hover items in the bag's right-most column. Success: the tooltip is whole and wide, next to the item, never thin with many short lines.
13. **Awakenings after a teleport.** With an awakened item worn, note the Character window's stats, then use a Blinkwing. Success: the stats stay the same after the trip.
14. **Cool-down.** Use a food item with a cool-down from the task bar. Success: a light sweep runs over its slot (and its bag cell) until it can be used again.
15. **Batteries, Funny Coin, Awakening Protection.** Each asks first; OK uses it.
16. **Name change.** Use a Scroll of Name Change, type a new name, OK. Success: a name under 4 letters or starting with a digit is refused in a box; a good one renames the character (its name tag too) with "Player name successfully changed."
17. **Tickets.** Use a Kebaras ticket outside Kebaras: choose Channel 1 or 2. Success: the character goes to Kebaras on that channel. Used inside Kebaras, it asks "Would you like to leave?" and OK brings you back.
18. **Sex change.** Unequip the armour, use the Transy scroll, pick a face. Success: the character turns into the other sex with that face; with armour on it says to unequip first.
19. **Element change.** Use a Sokchang scroll, click a weapon with an element upgrade in the bag, choose an element. Success: the weapon's element changes.
20. **Transmute.** Use a transmute scroll, click an unequipped armour piece. Success: a box shows the piece and its other-sex twin; OK changes it.
21. **Party summon.** As party leader, use a party summon scroll. Success: the members get a box; double-clicking the summon icon in the buffs then asks, and OK brings them to the leader.
22. **Friend summon.** Use a friend summon scroll, type a friend's name. Success: the friend is asked; on OK they come to you.
23. **Monster summon** (in Madrigal). Use a monster summon scroll, then click the ground near you. Success: a monster appears; too far away says so.

## The website: home, sign-up and /play

The site (2026-11-11) has a home page at `/`, account creation at `/sign-up/` and the game at `/play/`. **Home and sign-up are the exception to "hold it sideways":** check them upright (portrait) and sideways (landscape) on every device. Only `/play/` shows the "Turn your device sideways" cover.

**Before you start:** the game servers, the gateway and the web service running in the VM (`npm run web` there, with `apps/web/web.config.json` and the login from `apps/web/sql/Install-WebLogin.ps1`), and the dev server on your PC (`npm run dev:client`, which passes `/api` to the web service: set `:WEB_API = 'http://<VM-IP>:8091'` first when the web service runs in the VM, make it listen on the VM's address in `listen.host`, and set `siteOrigin` to the page address the devices use, `http://<PC-IP>:5174`, or every sign-up is refused). Open `http://<PC-IP>:5174/` on each device.

Steps on each device, upright and then sideways:

1. **Home.** The game's art fills the page, with the FlyFF logo at the top, the **Closed Beta** label, a big gold **Play** button, the status (`Online · N players`, or `Offline`), and a small **Sign up** under it. Scroll: **News** with the closed beta post, then **About** with the text, "Screenshots coming soon" and the devices line. Success: nothing is cut off, nothing scrolls sideways, the text is easy to read, and upright there is no "turn your device" cover.
2. **Status.** Stop the web service in the VM, reload the home page. Success: "Status unavailable", and **Play** still works. Start it again.
3. **Sign up.** Tap **Sign up**. Success: the form fits, tapping a field does not zoom the page, and the phone's keyboard does not start the account name with a capital letter. Type a 3-letter name and press **Sign up**: the length message shows under the name. Then make a real account (a new name, a password with a letter and a number, the same again in Confirm). Success: "Account created." with **Play now**.
4. **Log in with it.** Tap **Play now**. Success: `/play/` opens with the new name already in the login form. Type the password and log in: the server list shows, as with any account.
5. **Limits** (one device is enough). Make two more accounts from the same network, then a fourth. Success: the fourth says "Too many sign-ups from your network. Try again later." (a restart of the web service clears it).
6. **Page not found.** Open `http://<PC-IP>:5174/no-such-page`. Success: "Page not found" with a **Home** button.

### Results

| Device | Home upright | Home sideways | Sign-up upright | Sign-up sideways | Logs in at /play | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Android phone |  |  |  |  |  |  |
| Android tablet |  |  |  |  |  |  |
| iPhone |  |  |  |  |  |  |
| iPad |  |  |  |  |  |  |
| PC browser |  |  |  |  |  |  |

**Pass:** every device passes steps 1 to 4 upright and sideways, and step 5 once. On iPhone and iPad also check that the game at `/play/` enters the world on the hosted site (with the security headers, which the dev server does not send), as part of [docs/hosting.md](hosting.md) step 9.

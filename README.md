# HALF FORCE

A physics melee game for VR (Quest) and the browser, inspired by Half Sword. Built from scratch with three.js and WebXR — no assets from any other game.

**Current map: The Yard** — a walled medieval fighting yard in real metres: limewashed rubble walls, a covered timber gallery on brackets with heraldic banners, a keep with a steep spire, a slim turret, studded doors under pent roofs, and a fenced fighting pit with a gate gap. You can walk the yard, enter the pit, and climb the stair to the gallery.

## The player
A green monkey in a quilted gambeson (hood, lacing, belt, baldric, sword on the back), built to the reference sheet:
head, torso, two arms with furry hands, no legs. In VR your head is the headset and the arms reach to your hands by IK.
A mirror in the pit lets you see yourself; on desktop press **V** for third person. The same model is used in VR,
third person, the mirror and for the training dummy (in first-person VR only your own head is hidden).

The reference has no legs, so off VR the monkey **knuckle-walks**: each hand stays planted where it touched down
(it does not slide), lifts only when the body has passed it, and the hands take turns. Landing spots are found on the
real geometry, so the hands climb the stair tread by tread. The body bobs on each landing, sways onto the supporting
hand, leans into speed and settles when you stop.

Everyone **blinks**, winces when hit, shuts their eyes when knocked out, and moves their mouth when they talk.

## Training mode
**TRAINING** puts you in the pit with one stationary dummy (the same monkey). It balances on its knuckles, shifts its
weight, breathes and watches you; shove it hard enough and it falls as a jointed ragdoll.

**The sword** rides in a scabbard on your back. In VR reach over your right shoulder and squeeze grip on the hilt to
draw it; put the other hand on the grip to hold it two-handed (the blade lines up between your hands). Let go near the
shoulder and it slides back into the scabbard; let go anywhere else and it drops, and you can pick it up again. On
desktop **F** draws or sheathes, **click** swings, **E** shoves.

A fast edge-on hit **cuts** the dummy: the mesh is split along the blade's plane at runtime and both sides are
capped (stylized cotton stuffing, no anatomy). Pieces keep falling with physics and can be cut again (capped at 26
pieces). **R**, the **X** button, or ringing the **bell** by the pit rebuilds the dummy and frees every cut mesh.

## The market, coins and crates
Put someone out cold (fists, shoves, anything blunt) and you get **5** of the silver coin with the dizzy face; kill them and
you get **5** of the red coin with the skull. One reward per opponent; the bell brings a fresh one. The **gate** in the yard
wall leads to the **market**, a medieval square with two stalls. Four crates: *scrap* (10 silver), *iron* (25 silver),
*knight's* (20 red) and *royal* (50 red). Better crates look the part and hold better weapons; the odds are on the sign.
There are 17 weapons, edged and blunt; rolling one you already own pays part of the price back. The tailor sells hats, masks,
collars, capes and a shield: stand by one to try it on in the mirror. In VR touch a thing and squeeze; on desktop press E.

**The menu** is on your left wrist: the left controller's menu button, or a tap on the watch. Point with the right hand and
pull the trigger, or poke it. It has your weapons and where you carry them, clothes, name, fur and cloth colours, settings
(sound, blood, slow motion, turning, buzz, shadows, name tag, new opponents, height) and travel. On desktop it's **M**.
Everything is saved in the browser it was earned in.

## Names and the owner
Change your **display name** (the one over your head) in the menu, under Settings or You. One name is taken: *Ali*. Typing
`/*Ali` asks for the owner's code; the code opens an encrypted signing key (`js/owner.js`). Neither is in this repository.
The device then remembers him. The owner gets a gold name, a crown, an entrance, his own guns (`js/arsenal.js`) and blades,
and a menu of powers: size, damage, speed, jump, flight, ammo, riches, and things to do to the opponent (`js/court.js`).
He can also make **gift links**: signed, so nobody else can make one, and each opens once on a device.
Coins and powers live in the browser, so this guards the name and the gifts, not somebody editing their own copy of the game.

## Playing together
Up to six in a room. The menu's **Play** page has quick play, the list of open public rooms, private rooms with a code (or a
link), rooms only your friends can see, and your friends. First to ten wins the round. Fight with anything: blades clash,
bullets, fists and thrown furniture hurt, and you can pick each other up and throw each other (grip in VR, G on desktop).
- `js/net.js` finds rooms through public MQTT relays and connects players straight to each other (WebRTC, everyone to
  everyone): there is no host and no server of ours. Room set-up messages are encrypted with a key made from the code.
- `js/party.js` is the other players: thirty updates a second each way, drawn a moment behind so they stay smooth; hits, deaths,
  scores, shared loose objects. Every message is checked before it's believed; the owner proves himself by signature.
- `js/revolver.js` is the Long Six, a long-barrelled revolver everyone has (Menu, Arms, tap to change guns). Six chambers,
  each empty, live or spent; the trigger turns the cylinder and fires whatever comes under the hammer. **R** (A / X in VR)
  swings the cylinder out and snaps it in, **C** (B / Y) spins it, a click (or rounds held behind it) loads one at a time,
  and the empties fall out when the muzzle points up. Held straight up for over a second, the live rounds fall too.
- `js/voice.js` is voice chat: off until you switch it on (the menu's Play page, or **B**), and the
  microphone is open only while you're in a room. Open mic or hold B to talk; anyone can be silenced with the loudspeaker by
  their name. Voices come from each monkey's mouth in 3D, get quieter and duller with distance or when he turns away, are
  muffled by walls, and echo the way the place around you would (rays measure how far the walls are, what they're made of
  and how much is open sky). In VR, switch voice on before putting the headset on the first time, so the browser can ask.
- `check.html` tests whether a network can play. About one pair of networks in ten won't connect directly; that would need
  a paid relay (TURN) added to `ICE` in `js/net.js`.

## Fair play (`js/vault.js`)
The game runs in the player's own browser, so it can be made hard to cheat, not impossible. What is in place:
- the published page runs one closed file (`game.<hash>.js`), checked against a hash, under a strict content policy;
  nothing in the game is reachable from the console;
- the save is encrypted with a key the browser won't export; edited, planted or put-back saves are noticed and undone;
- the owner's items count only with his signature; coins are masked in memory and balanced; crate rolls use the browser's
  cryptographic random numbers; rewards stop while the clock runs too fast; wrong owner codes shut the lock for a while.

**Building.** Edit `js/` and `src/page.html`, then `node tools/build.mjs` (needs `terser`). It writes `index.html` and the
game file: don't edit those by hand. `--dev DIR` makes an open page for testing; never publish that one.

## Movement (VR)
Gorilla Tag style, after Another Axiom's open-source GorillaLocomotion (MIT): no sticks. Your hands collide with
everything; a hand that touches stays put, and pushing or pulling on it moves your body. Let go while moving and you
keep your speed (x1.1, capped at 6.5 m/s). Walls, fences, braces, roofs, the tower and the spire are all climbable.
Collisions are exact (signed-distance shapes swept by sphere tracing): see `js/world.js` and `js/gorilla.js`.

## Effects (procedural, no canned sequences)
Every effect is generated at runtime from the physics. Each contact becomes an impact event (position, normal,
relative velocity, the two bodies, their materials and the impact energy) and what you see depends on all of it:
- **Droplets** are simulated (gravity, air drag by size, flutter for fibres) and collide with the yard and with moving
  surfaces: the dummy's pieces, the sword and your own body. Sizes follow a power law and every burst is randomised.
- **Blood is a liquid** (blood.js), not pictures. *On bodies and steel* each part holds a small 3D grid of how much blood is
  where and how wet. *Runs* are drops that crawl over the real surface: down whichever way is down now, along wet paths, slower
  as they thin, soaking into cloth, dripping off edges, thrown off by a fast move. *On the ground* it is a depth in
  millimetres on tiles of 64 x 64 cells: it spreads, fills dips, joins up, slides down walls, drips off ledges, soaks into dirt
  and stays on stone. A wound lying on the ground feeds a growing pool; a hand put in it splashes, parts it and comes away red.
- **Head shots** (headshot.js): three wounds, `through`, `split` and `burst`, cut into the real layers of the head from where
  the bullet went in and which way it was going, over a few frames. Later shots add to them (four at most).
- **The yard** also keeps dust scuffs, pale scratches with sparks on stone and gouges with splinters in wood.
- **Cloth, leather, fur and steel** take marks in each part's own 3D frame (no UVs, no seams, no stretching): quilted
  linen soaks blood up and keeps its weave, leather and fur hold a glossy film, steel loses its shine. Marks follow the
  stance, your hands and the ragdoll, survive being cut in two, and rub off onto the floor or a hand while wet.
- **Cut faces** are real sections: every tissue is its own solid, cut and capped on its own. They bleed for a few seconds from emitters that ride on the tumbling pieces; blood runs down whichever way is
  down; stuffing fibres drift and settle.
- Ringing the bell (or R / X) rebuilds the dummy and cleans your body and the sword; marks on the yard fade on their own.
- **Slices peel** (rip.js, `sliced`): a blade's cut leaves muscle, fat, tendon, vessels, threads and (in the body) gut strung
  across it, starting on the section's own tissues and snapping one by one as it opens. They settle and cost nothing once
  the pieces lie still.
- **Guts by hand:** reach into a cut-open body, close your hand and pull (desktop: G while looking at the opening, then walk
  back). About a metre comes out, then the end tears free. Pick it up anywhere along it. Two to a piece.
- **Organs wobble** when knocked and flatten when squeezed. Blood flies in joined ropes that thin out and bead.
- **No hitch:** a few cuts are made behind the loading screen (`warmUp`), and what spills follows over the next frames.
- **Quest 3S:** three instanced draw calls for all particles, one for all yard marks, fixed pools (no allocation while
  playing), separate VR and desktop budgets (`FX.QUALITY` in `js/fx/core.js`), fewer particles far from you.

## The body
The monkey is sculpted offline from distance fields (`tools/gen_monkey.py`, `tools/sdf.py`) and baked to
`models/monkey.bin`. Under the gambeson are closed solids for skin and fat, 60-odd muscles, a full upper-body skeleton
(skull and teeth, spine, ribs, collarbones, shoulder blades, pelvis, arm and hand bones), brain, lungs, heart, liver,
stomach, gut, kidneys and the main vessels, round a hollow chest. A whole part draws only its outside; once cut, its
inside is drawn too. **N** (or **Y** on the left controller) cycles the dummy: clothed, muscles, skeleton and organs, skeleton.
A stroke through one half of the torso goes through both.

**Wounds are real openings.** A slash or saw carves a wedge out of every tissue it reaches, deeper with every hit on the
same line, until the part comes off. Cut arteries spurt in time with a slowing heartbeat, organs a cut sets loose slide
out as pieces of their own, a wet blade drips and throws blood off in fast swings, and blood loss weakens the dummy
until it drops (an arm cut most of the way through drops it at once).

## Controls
- **Phone or tablet** (pad.js): a stick under the left thumb (to the rim: run), drag on the right to look, and buttons for
  punch / swing / shoot (drag it to aim), jump, grab / throw, shove / use, pull, aim, reload, sword and gun. They change with
  what you hold. The picture softens itself if the phone is slow.
- **The start screen** is one button. In a headset it goes straight into VR; on a computer with a headset, VR is on the menu's
  **Controls** page, which also lists every control for what you're playing on.
- **Desktop:** click to look · WASD move · Shift run · Space jump · V third person
- **Desktop (training):** F draw / sheathe · click swing, or punch with empty hands · M menu · E shove, or use a gate or a counter · R reset the dummy
- **VR:** push off the ground and walls with your hands · right stick snap turn · grip/trigger close the hands · grip over the right shoulder draws the sword · X resets the dummy
- **Phone:** left thumb moves · right thumb looks · tap to jump

## Files
- `js/arena.js` — the map (geometry merged by material, solids for walking)
- `js/world.js` — walking collision (capsule vs boxes, steps, gravity)
- `js/main.js` — renderer, light, player, VR session, training mode
- `js/monkey.js` — the monkey model (parts, IK); `js/avatar.js` — the player's body
- `js/gait.js` — procedural knuckle-walk; `js/gorilla.js` — VR locomotion
- `js/phys.js` — cannon.js world; `js/sword.js` — sword, scabbard, grips, cutting; `js/dummy.js` — training dummy
- `js/slicer.js` — runtime cutting: each tissue split and capped (triangulation: `vendor/earcut.min.js`, ISC)
- `js/bank.js` — coins and the save; `js/arms.js` — weapons, crates and odds; `js/wear.js` — clothes and dyes
- `js/market.js` — the market; `js/menu.js` — the menu and the watch; `js/realm.js` — rewards, buying, travel
- `js/fx/` — effects: `core.js` (quality, pooling, impact detection), `particles.js`, `materials.js` (dynamic
  materials, surface and clothing controllers), `environment.js` (marks on the yard), `character.js` (character and
  ragdoll integration), `fx.js` (what each kind of impact looks like)

**Physics and collisions.** Body parts collide as chains of balls measured from their own models (`js/phys.js`), joints bend
only as far as real ones, and a fast blade is stepped twice as finely so it can't jump through a rail. The standing dummy
stops your hands and body and is pushed or knocked over by them. Stones, buckets, a stool and a crate are loose
(`js/props.js`); grab them, or any loose limb, with grip in VR or G on desktop, and throw them. `js/kit.js` models the
sword, scabbard, bell post, barrels, stones and props.

**Pulling it apart** (`js/rip.js`). Take hold of two parts of the dummy and pull (on desktop, hold T at what you're looking
at): the head comes off with its spine, an arm pops out of its shoulder, a forearm off at the elbow, a hand at the wrist,
and the body splits down the middle, ribs first, or in two at the waist if you pull lengthwise, guts strung between. Muscle, tendon, vessels, nerves, fat and
cloth each stretch and break in their own way. Every part that comes off can still be cut, held and thrown.

**The pistol** (`js/gun.js`). The HF-9, a made-up 9 mm service pistol that works mechanically: 15 rounds you can see in the
magazine, one in the chamber, a slide that strips, ejects and locks open, a hammer that must be cocked. In VR, draw it from
your right hip, take magazines from your left; the trigger fires, A drops the magazine (or pull it out by hand), a new one
rides up the inside of the grip until it clicks, the slide is racked by hand and B lets it go. On desktop: Q, click, right
click, R, C. Bullets are real objects in flight: they go through soft things, ricochet off stone at a shallow angle, and
leave a small hole going in and a big one coming out.

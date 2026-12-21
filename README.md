# HALF FORCE

A physics melee game for VR (Quest) and the browser, inspired by Half Sword. Built from scratch with three.js and WebXR — no assets from any other game.

**Current map: The Yard** — a walled medieval fighting yard in real metres: limewashed rubble walls, a covered timber gallery on brackets with heraldic banners, a keep with a steep spire, a slim turret, studded doors under pent roofs, and a fenced fighting pit with a gate gap. You can walk the yard, enter the pit, and climb the stair to the gallery.

## The player
A green monkey in a quilted gambeson (hood, lacing, belt, baldric, sword on the back), built to the reference sheet:
head, torso, two arms with furry hands, no legs. In VR your head is the headset and the arms reach to your hands by IK.
A mirror in the pit lets you see yourself; on desktop press **V** for third person.

## Movement (VR)
Gorilla Tag style, after Another Axiom's open-source GorillaLocomotion (MIT): no sticks. Your hands collide with
everything; a hand that touches stays put, and pushing or pulling on it moves your body. Let go while moving and you
keep your speed (x1.1, capped at 6.5 m/s). Walls, fences, braces, roofs, the tower and the spire are all climbable.
Collisions are exact (signed-distance shapes swept by sphere tracing): see `js/world.js` and `js/gorilla.js`.

## Controls
- **Desktop:** click to look · WASD move · Shift run · Space jump · V third person
- **VR:** push off the ground and walls with your hands · right stick snap turn · grip/trigger close the hands
- **Phone:** left thumb moves · right thumb looks · tap to jump

## Files
- `js/arena.js` — the map (geometry merged by material, solids for walking)
- `js/world.js` — walking collision (capsule vs boxes, steps, gravity)
- `js/main.js` — renderer, light, player, VR session

# HALF FORCE

A physics melee game for VR (Quest) and the browser, inspired by Half Sword. Built from scratch with three.js and WebXR — no assets from any other game.

**Current map: The Yard** — a walled medieval fighting yard in real metres: limewashed rubble walls, a covered timber gallery on brackets with heraldic banners, a keep with a steep spire, a slim turret, studded doors under pent roofs, and a fenced fighting pit with a gate gap. You can walk the yard, enter the pit, and climb the stair to the gallery.

## Controls
- **Desktop:** click to look · WASD move · Shift run · Space jump
- **VR:** left stick walk (click to run) · right stick snap turn · A jump · grip/trigger close the hands
- **Phone:** left thumb moves · right thumb looks · tap to jump

## Files
- `js/arena.js` — the map (geometry merged by material, solids for walking)
- `js/world.js` — walking collision (capsule vs boxes, steps, gravity)
- `js/main.js` — renderer, light, player, VR session

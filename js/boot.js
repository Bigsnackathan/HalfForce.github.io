/* The body and the save first, then the game. If something stops it, say what. */
const stuck = m => { const b = document.getElementById('play'); if (b.disabled) b.textContent = m; };
addEventListener('error', e => stuck(/WebGL/i.test(e.message || '') ? 'THIS BROWSER HAS 3D TURNED OFF' : 'SOMETHING BROKE - REFRESH'));
Promise.all([MONKEY.load('models/monkey.bin?v=' + SUMS.v), OWNER.ready.then(() => BANK.load())]).then(() => startGame()).catch(e => { stuck('COULD NOT LOAD - REFRESH'); console.error(e); });

// Calm titles (lib/titles.js). The first table is the owner's approved list
// (design/reviews rounds 23 and 27).
const test = require('node:test');
const assert = require('node:assert/strict');
const { calm } = require('../../lib/titles.js');

const table = (name, rows) => test(name, () => { for (const [from, to = from] of rows) assert.equal(calm(from), to); });

table('calm titles: shouted titles get headline capitals', [
  ['THIS CHANGED EVERYTHING!!! 😱🔥', 'This Changed Everything!'],
  ['WHY THE NEW IPHONE CAN’T BEAT A 5 YEAR OLD GPU???', 'Why the New iPhone Can’t Beat a 5 Year Old GPU?'],
  ['WE MET ELON MUSK IN LONDON 🚨 (GONE WRONG)', 'We Met Elon Musk in London (Gone Wrong)'],
  ['I SPENT 100 HOURS IN THE WORLD’S QUIETEST ROOM!!', 'I Spent 100 Hours in the World’s Quietest Room!'],
  ['NASA’S PLAN TO LAND ON THE MOON BY 2028', 'NASA’s Plan to Land on the Moon by 2028'],
  ['THIS KEYBOARD IS INSANE!!', 'This Keyboard Is Insane!'],
  ['WHAT US TARIFFS MEAN FOR IT JOBS', 'What US Tariffs Mean for It Jobs'],
  ['WHY THE US IS BANNING TIKTOK', 'Why the US Is Banning TikTok'],
  ['THEY LIED TO US', 'They Lied to Us'],
  ["I'M QUITTING MY JOB: HERE IS WHY", "I'm Quitting My Job: Here Is Why"],
  ["DON'T BUY A MACBOOK AIR UNTIL YOU SEE THIS", "Don't Buy a MacBook Air Until You See This"],
  ['HOW TO GET SIX-PACK ABS WITH NO GYM', 'How to Get Six-Pack Abs with No Gym'],
  ['MR BEAST GAVE ME $10,000', 'Mr Beast Gave Me $10,000'],
  ['CONOR O’BRIEN IS BACK', 'Conor O’Brien Is Back'],
]);

table('calm titles: one shouted word in a calm title takes the title’s own style', [
  ['I tried living on $1 a day and it was INSANE', 'I tried living on $1 a day and it was insane'],
  ['Why You Should NEVER Buy This Car', 'Why You Should Never Buy This Car'],
  ['How the FBI CAUGHT him', 'How the FBI caught him'],
  ['I Ate the WORLD’S BIGGEST Burger', 'I Ate the World’s Biggest Burger'],
  ['The end is insane ☠️', 'The end is insane'],
  ['So this happened?!?!', 'So this happened?!'],
  ['24 HOURS IN THE CAR… I had to abandon the challenge! 🚗😥', '24 hours in the car… I had to abandon the challenge!'],
  ['Insane Strength 🥶 #gym #strong', 'Insane Strength #gym #strong'],
]);

table('calm titles: left alone', [
  ['GTA VI Trailer 2'],
  ['Two streamers and their LIVE GTAVI reactions'],
  ['A new podcast, presented by THE WEEK'],
  ['The quiet genius of city buses'],
  ['QUEEN - WE WILL ROCK YOU'],
  ['INSANE - AP DHILLON | GURINDER GILL | SHINDA KAHLON (Official Music Video)'],
  ['INSANE (With Lyrics) // AMV // Hazbin Hotel'],
  ['【MV】夜の電車 / あおい'],
  ['ПОЧЕМУ Я УШЁЛ!!!'],
  ['WIR SIND ZURÜCK UND ES IST GEIL!!!'],
  ['POR QUE EL MUNDO CAMBIA'],
  ['PIZZA DRONES EXPLODE'],
  ['How NVIDIA and AMD make a GPU'],
  ['My favourite S.H.I.E.L.D. scene'],
  ['Why I left #VANLIFE and @SOMEONE'],
  ['WH-1000XM5 vs QC45'],
  ['PM Modi on the UP Election'],
  ['Entrené SIN PARAR durante 24 HORAS seguidas'],
  ['Wir testen UNGLAUBWÜRDIGE Produktversprechen'],
  ['I ❤️ NY'],
  ['🔥🔥🔥'],
  [''],
]);

test('calm titles: never empty, never longer, and settled after one pass', () => {
  for (const t of ['!!!', '😱', 'A', 'OMG!!! 😱😱', 'WHY?!?!?! 🤯', '1 2 3', 'THE THE THE', '- - -', '(((INSANE)))', "'''", 'WHY'.repeat(400)]) {
    const once = calm(t);
    assert.ok(once.length > 0 && once.length <= t.length, t);
    assert.equal(calm(once), once, t);
  }
});

'use strict';
// Made-up videos and channels for the playground, from the round 5 review page. No real creators.
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// No red: hues near YouTube red move to amber.
const hue = h => { h = ((Math.round(h) % 360) + 360) % 360; return h >= 335 ? 28 + (h - 335) : h <= 20 ? 28 + h : h; };

const NAMES = ['Northbound Kitchen', 'Pixel Foundry', 'Quiet Engineering', 'Tidewater Tales', 'Atlas Orion', 'Field Notes Daily',
  'Copper & Clay', 'The Long Take', 'Marrow Sound', 'Slow Cartography', 'Bright Lathe', 'Hollow Pine Studio', 'Lumen Lab',
  'Second Breakfast', 'Weekend Machinist', 'Paper Planes Co', 'Midnight Diner Talk', 'Foxglove Garden', 'Brickline Builds',
  'Static & Signal', 'Velvet Analog', 'Ocean Kettle', 'Rook & Raven Chess', 'Driftwood Physics', 'Amber Frame', 'Grain & Grit',
  'Small Engine Club', 'The Patient Coder', 'Kilnworks', 'Sundial Science', 'Harbor Lights Music', 'Folded Maps',
  'Little Big Numbers', 'Moss & Stone', 'Overclocked Owl', 'Cinder Trail', 'Plainspoken Finance', 'Outer Rim Astronomy',
  'Juniper Bakes', 'Tin Can Radio', 'Bluebird Woodshop', 'Nightjar Cinema', 'Gravel & Gears', 'Maple Mechanics',
  'The Thrifty Chef', 'Polar Notes', 'Saltwater Sketches', 'Quantum Teacup', 'Ironbark Fitness', 'Lantern Lit Stories',
  'Runway Robotics', 'Granite Peak Hikes', 'Sable Synth', 'Echo Valley Folk', 'Wanderwork Vans', 'Honeycomb Design',
  'Clockwork Math', 'Paperback Club', 'Riverbend Fishing', 'Kite & Compass', 'Signal Hill Retro', 'Basalt Audio',
  'Orchard Tech', 'Neon Arcade Lane', 'Glasshouse Plants', 'Fieldfare Birding'];
const TITLES = ['I rebuilt a 1978 synth from a box of spare parts', 'The cheapest way to eat well for a whole week',
  "Why bridges don't fall down (most of the time)", 'A quiet morning in a Kyoto woodshop',
  'I tried every budget mechanical keyboard so you don’t have to', 'How maps lie: the projection problem, explained',
  'Sourdough at 4,000 metres: what changes', 'The fastest way to learn a new codebase', 'Restoring a rusted hand plane to a mirror finish',
  "Three chords, ten songs: a beginner's evening", 'What happens to a city when the trains stop',
  'Building a cabin desk from one sheet of plywood', 'The night sky this month: planets, meteors, one comet',
  'Rating every chess opening I’ve ever lost to', 'Rewiring a 60-year-old radio, start to finish',
  'A gentle intro to compound interest (with cake)', 'Why your houseplants keep dying, and the one fix',
  'Van life, winter edition: the honest version', 'Every tool I own, ranked by how often I use it',
  'Brushless motors, explained with a bike wheel', 'The forgotten arcade games of 1983', 'A 20-minute routine that actually sticks',
  'Birdsong at dawn: 12 species in 10 minutes', 'Painting the coast in one hour, in watercolour',
  'How a pencil is made, at a 100-year-old factory', 'I asked a statistician to check my budget',
  'Fixing the drip: a plumbing lesson for renters', 'The physics of a perfect skipping stone', 'Making a mug from clay I dug myself',
  "Fly fishing a river that hasn't been mapped", 'A slow tour of a seed library', 'Tuning a 1990s drum machine for modern sets',
  'The best free design tools nobody talks about', 'Building a robot arm for under 100 dollars',
  "How tides really work (it's not just the moon)", 'Hiking the ridge before the storm', 'Retro console repair: the capacitor swap',
  'An honest review of my first year of woodworking', 'What I learned from 100 days of drawing hands',
  'The maths behind a fair coin toss', 'Folk songs from a valley with no road', 'Five dinners from one roast chicken',
  'Inside a working lighthouse', 'Learning Rust in public: week 6', 'The tiny house that fits on a trailer', 'Why vinyl came back, by the numbers'];

const CHANNELS = NAMES.map(name => { const seed = hash(name); return { name, seed, hue: hue(seed % 360) }; });
const CH = Object.fromEntries(CHANNELS.map(c => [c.name, c]));

function thumbCSS(seed) {
  const r = rng(seed ^ 0x9e3779b9), h = hue(r() * 360), h2 = hue(h + 30 + r() * 60), comp = hue(h + 180);
  const kind = Math.floor(r() * 6), lx = (.2 + r() * .6).toFixed(2), ly = (.15 + r() * .4).toFixed(2);
  const bg = (a, b) => `<defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><radialGradient id="l" cx="${lx}" cy="${ly}" r=".75"><stop stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="320" height="180" fill="url(#b)"/>`;
  let s = '';
  if (kind === 0) {
    s = bg(`hsl(${h},42%,56%)`, `hsl(${h2},40%,28%)`)
      + `<rect x="196" y="44" width="76" height="76" rx="14" transform="rotate(14 234 82)" fill="hsl(${h},28%,84%)"/><rect x="176" y="118" width="124" height="62" rx="10" fill="hsl(${h2},32%,18%)"/>`
      + `<rect x="22" y="48" width="${Math.round(108 + r() * 34)}" height="26" rx="5" fill="#fff" opacity=".95"/><rect x="22" y="82" width="${Math.round(70 + r() * 40)}" height="26" rx="5" fill="hsl(${comp},80%,64%)"/>`;
  } else if (kind === 1) {
    const sx = Math.round(60 + r() * 200);
    s = bg(`hsl(${h},50%,74%)`, `hsl(${h2},42%,50%)`)
      + `<circle cx="${sx}" cy="62" r="20" fill="hsl(42,95%,86%)"/>`
      + `<path d="M0 120 60 78l40 26 50-40 60 46 50-30 60 34v66H0z" fill="hsl(${h2},28%,42%)"/>`
      + `<path d="M0 140 50 112l60 22 70-30 60 28 80-18v66H0z" fill="hsl(${h2},30%,30%)"/>`
      + `<path d="M0 158q80-20 160-4t160-6v32H0z" fill="hsl(${h2},34%,18%)"/>`;
  } else if (kind === 2) {
    s = bg(`hsl(${h},22%,20%)`, `hsl(${h},28%,9%)`)
      + `<circle cx="160" cy="90" r="66" fill="hsl(${h},12%,7%)"/>`
      + [56, 46, 36].map(rr => `<circle cx="160" cy="90" r="${rr}" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="2"/>`).join('')
      + `<circle cx="160" cy="90" r="20" fill="hsl(${h2},70%,62%)"/><circle cx="160" cy="90" r="3" fill="hsl(${h},20%,8%)"/>`
      + `<path d="M118 52a62 62 0 0 1 40-18" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="3" stroke-linecap="round"/>`;
  } else if (kind === 3) {
    s = bg(`hsl(30,38%,48%)`, `hsl(24,40%,30%)`)
      + [24, 58, 96, 128, 160].map(y => `<path d="M0 ${y}q160 ${Math.round(r() * 10 - 5)} 320 0" stroke="#000" stroke-opacity=".08" fill="none"/>`).join('')
      + `<rect x="60" y="40" width="110" height="18" rx="4" transform="rotate(-12 115 49)" fill="hsl(210,8%,78%)"/><rect x="160" y="34" width="44" height="20" rx="5" transform="rotate(-12 182 44)" fill="hsl(${comp},70%,52%)"/>`
      + `<rect x="190" y="96" width="80" height="44" rx="6" fill="hsl(210,6%,30%)"/><circle cx="110" cy="122" r="22" fill="none" stroke="hsl(210,8%,80%)" stroke-width="6"/>`;
  } else if (kind === 4) {
    let grid = '';
    for (let x = 20; x < 320; x += 24) grid += `<path d="M${x} 0v180" stroke="#fff" stroke-opacity=".06"/>`;
    for (let y = 18; y < 180; y += 24) grid += `<path d="M0 ${y}h320" stroke="#fff" stroke-opacity=".06"/>`;
    s = bg(`hsl(${h},28%,18%)`, `hsl(${h2},30%,9%)`) + grid
      + `<path d="M24 ${Math.round(140 + r() * 20)}C90 150 110 ${Math.round(30 + r() * 40)} 170 50s90 ${Math.round(40 + r() * 60)} 130 ${Math.round(20 + r() * 40)}" fill="none" stroke="hsl(${comp},85%,70%)" stroke-width="4" stroke-linecap="round"/>`
      + `<circle cx="170" cy="50" r="6" fill="#fff"/><rect x="22" y="22" width="96" height="20" rx="4" fill="#fff" opacity=".9"/>`;
  } else {
    s = bg(`hsl(${h},36%,60%)`, `hsl(${h2},38%,38%)`)
      + `<ellipse cx="170" cy="92" rx="76" ry="70" fill="#f4f1ea"/><circle cx="170" cy="92" r="50" fill="hsl(${hue(h + 20)},55%,52%)"/>`
      + `<circle cx="152" cy="80" r="12" fill="hsl(${comp},55%,58%)"/><circle cx="186" cy="104" r="10" fill="hsl(95,40%,45%)"/><circle cx="182" cy="74" r="7" fill="#fff" opacity=".8"/>`
      + `<rect x="262" y="30" width="10" height="120" rx="5" fill="hsl(210,8%,82%)"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice">${s}<rect width="320" height="180" fill="url(#l)"/></svg>`;
  return `url('data:image/svg+xml;utf8,${encodeURIComponent(svg)}') center / cover`;
}
function deck(r) { const d = TITLES.slice(); for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } let k = 0; return () => d[k++ % d.length]; }
const AGES = ['2 hours ago', '5 hours ago', '9 hours ago', '1 day ago', '1 day ago', '2 days ago', '3 days ago', '4 days ago', '6 days ago', '1 week ago', '2 weeks ago', '3 weeks ago'];
function makeVideo(ch, r, nextTitle, age) {
  const t = nextTitle();
  const mins = 3 + Math.floor(r() * 38), secs = Math.floor(r() * 60);
  const dur = r() < .12 ? `1:${String(2 + Math.floor(r() * 50)).padStart(2, '0')}:${String(secs).padStart(2, '0')}` : `${mins}:${String(secs).padStart(2, '0')}`;
  const v = r(); const views = v < .3 ? `${(1 + r() * 9).toFixed(1)}K` : v < .8 ? `${Math.floor(10 + r() * 890)}K` : `${(1 + r() * 3).toFixed(1)}M`;
  return { ch, title: t, dur, views, age: age || AGES[Math.floor(r() * AGES.length)], thumb: thumbCSS(hash(t + ch.name) ^ Math.floor(r() * 1e6)) };
}

// A store feed: [[channel, videos], ...], plus single-video channels to fill 48.
function storeFeed(spec, ones, seed, loopFirst) {
  const r = rng(seed), nextTitle = deck(rng(seed + 1));
  const channels = spec.map(([n, count]) => ({ ...CH[n], count })).concat(ones.map(n => ({ ...CH[n], count: 1 })));
  const stat = ByteCore.loopStat(channels.map(c => c.count));
  channels.sort((a, b) => b.count - a.count);
  channels.forEach((c, i) => { c.loop = !stat.varied && i < stat.loopCount; });
  let pool = [];
  channels.forEach(ch => { for (let k = 0; k < ch.count; k++) pool.push(ch); });
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  if (loopFirst) {
    // A loop feed looks like one: loop channels fill two of every three top slots.
    const loops = pool.filter(c => c.loop), rest = pool.filter(c => !c.loop), out = [];
    for (let i = 0; i < 18; i++) out.push((i % 3 !== 2 ? loops : rest).shift());
    pool = out.concat(loops, rest).filter(Boolean);
  }
  // No channel twice in a row near the top.
  for (let i = 1; i < 24; i++) if (pool[i].name === pool[i - 1].name) { const j = pool.findIndex((c, k) => k > i + 1 && c.name !== pool[i].name && c.name !== pool[i - 1].name); if (j > 0) [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const videos = pool.map(ch => makeVideo(ch, r, nextTitle));
  return { channels, stat, videos };
}
const FEEDS = {
  loop: storeFeed([['Lumen Lab', 9], ['Atlas Orion', 8], ['Kilnworks', 6], ['Polar Notes', 5], ['Second Breakfast', 3], ['Folded Maps', 2], ['Basalt Audio', 2]],
    ['Tidewater Tales', 'Copper & Clay', 'Marrow Sound', 'Bright Lathe', 'Foxglove Garden', 'Velvet Analog', 'Sundial Science', 'Juniper Bakes', 'Nightjar Cinema', 'Granite Peak Hikes', 'Echo Valley Folk', 'Orchard Tech', 'Fieldfare Birding'], 41, true),
  varied: storeFeed([['Field Notes Daily', 4], ['Copper & Clay', 3], ['Slow Cartography', 3], ['Bright Lathe', 2], ['Juniper Bakes', 2], ['Tin Can Radio', 2], ['Sundial Science', 2]],
    NAMES.filter(n => !['Field Notes Daily', 'Copper & Clay', 'Slow Cartography', 'Bright Lathe', 'Juniper Bakes', 'Tin Can Radio', 'Sundial Science'].includes(n)).slice(0, 30), 17, false),
};
// Some are shouting (Calm titles), some you have started, a few are old, huge or nearly unseen: what the map looks for.
const LOUD = ['THIS CHANGED EVERYTHING!!! 😱', 'I Ate ONLY Eggs For 30 DAYS 🥚🔥', 'You\u2019re Doing It WRONG!!!', 'The TRUTH About Cheap Headphones...', 'WHY IS NOBODY TALKING ABOUT THIS?!', 'I Built a BOAT in 24 HOURS 🚤'];
const ODD = { age: ['9 years ago', '4 years ago', '2 years ago'], views: ['312', '1.4K', '2.8K', '6.1M', '11M'], dur: ['2:30', '3:45', '4:10', '1:58'] };
function season(videos, seed) {
  const r = rng(seed);
  videos.forEach((v, i) => {
    if (i % 7 === 1) v.title = LOUD[(i - 1) / 7 % LOUD.length];
    if (r() < .11) v.watched = 15 + Math.floor(r() * 70);
    if (r() < .05) v.age = ODD.age[Math.floor(r() * 3)];
    if (r() < .08) v.views = ODD.views[Math.floor(r() * 5)];
    if (r() < .09) v.dur = ODD.dur[Math.floor(r() * 4)];
  });
  return videos;
}
season(FEEDS.loop.videos, 7);
season(FEEDS.varied.videos, 11);
// The rest of Home, loaded as you scroll or by Analyze feed.
const MORE = (() => {
  const r = rng(99), nextTitle = deck(rng(100)), top = FEEDS.loop.channels.slice(0, 7);
  return season(Array.from({ length: 168 }, () => makeVideo(r() < .55 ? top[Math.floor(r() * r() * 7)] : CHANNELS[Math.floor(r() * CHANNELS.length)], r, nextTitle)), 13);
})();
// The Shorts shelf.
const SHORTS = (() => {
  const r = rng(57);
  const t = ['One-minute knife sharpening', 'This bridge sings in the wind', 'Tiny desk, big sound', 'Folding a map the right way', 'Sourdough scoring in 30 seconds', 'The loudest owl in the forest', 'Rust in one minute', 'Capacitor swap speedrun'];
  const v = ['1.2M views', '864K views', '2.4M views', '311K views', '5.1M views', '97K views', '1.8M views', '640K views'];
  return t.map((title, i) => ({ title, views: v[i], thumb: thumbCSS(hash(title) ^ Math.floor(r() * 1e6)) }));
})();

// Calm titles (KIV-69): takes the shouting out of a video title. "THIS CHANGED
// EVERYTHING!!! 😱🔥" -> "This Changed Everything!". English only, by rules
// and the word lists below, on the device; when unsure, a word stays as it is.
//
// Pure: no DOM, no chrome.* calls. Loaded like lib/core.js: a plain script
// before content.js (global ByteTitles), and require()'d by the unit tests.
// The rules and lists are BYTE's own (other title extensions' are GPL).
(function (root) {
  'use strict';

  const set = words => new Set(words.trim().split(/\s+/));

  // Lowercase inside a title: "This Is the End".
  const SMALL = set(`a an the and but or nor for of in on at to by as from with vs into onto over per via than`);

  // Words that say "this is English". None is a common word in the other
  // languages that write whole titles in Latin capitals.
  const ENGLISH = set(`the this that these those of my your our their his her you we they i i'm i've i'd i'll you're we're they're it's
    is are was were be been have has had having do does did don't doesn't didn't can't won't isn't aren't wasn't what why how when where who which
    and with for from about after before without because if it its to at by than then there here just only every everything everyone nothing nobody
    never always again finally actually really would could should will get gets got getting make makes made making go goes going went
    new best worst most more biggest first last year years day days hour hours world people man woman life money time home house car food
    vs all out up down into over under not no one two three ten thousand million than too very but say said thing things later`);

  // Common in German, Dutch, French, Spanish, Portuguese, Italian, Turkish,
  // Indonesian and Filipino titles, and not English words.
  const FOREIGN = set(`der das und ist nicht ich du wir sie ein eine einen dem den mit für auf von zu im wie warum alles neue
    het een van voor niet dit dat wat hoe waarom met op te de la le les un une des du est pas que qui pour dans sur avec mon ma mes je tu il elle nous vous ce cette
    el los las una por para con sin del al lo se su mi tu es son como qué porque más muy todo nuevo mejor
    o os as um uma não do da dos das em no na com seu sua eu ele ela você isso como mais
    che di gli per non sono della delle nel questo questa come più tutto ve bir bu ne için ile çok en da mı
    yang dan ini itu di ke dari untuk ang ng mga sa ko mo ito hindi`);

  // Words titles shout on their own, inside an otherwise calm title.
  const SHOUTED = set(`insane insanely crazy never ever always everything everyone nobody nothing anything
    amazing incredible unbelievable impossible shocking shocked scary terrifying horrible terrible awful disgusting dangerous deadly illegal secret secrets hidden banned
    destroyed destroys destroy ruined ruins ruin broke broken breaks exposed exposes explained revealed reveals finally actually literally really very so too
    huge massive giant biggest smallest largest greatest best worst most least cheapest fastest easiest hardest strongest weirdest craziest scariest ultimate perfect
    free now today tonight stop stopped quit quitting don't do not no yes only just more all every must need this that these those is are was were will can can't cannot won't
    wrong right true truth lie lies lied real fake honest warning urgent breaking alert attention please help wow omg hate love loved lost win wins won winning fail fails failed
    epic extreme extremely super mega ultra crazy wild gone going goes went dead died die killed killer kill fight war attack attacked attacks caught arrested fired
    review reviews tutorial guide update updated news live full new brand first last final again forever back here why how what when who where which
    big bigger small little long short hot cold fast slow easy hard good great bad better worse old young rich poor
    watch watching look see try trying tried buy buying bought sell make making made get getting got before after without with and or the my your you i me we they he she it
    money million billion thousand hours days minutes seconds years people world challenge edition version part reaction reacts later everywhere regret realistic viral hour day week month year say says honestly literally trust`);

  // Stay as they are, in any title.
  const ACRONYMS = set(`AI AC DC AR VR XR TV PC PS HP LG GE GM EA IBM AMD ARM RTX GTX GT RX CPU GPU NPU RAM ROM SSD HDD USB HDMI LED OLED QLED LCD HDR UHD HD FHD QHD FPS RPG MMO MMORPG NPC DLC PVP PVE RTS MOBA GTA COD CSGO LOL WOW
    API SDK HTML CSS SQL PHP AWS GCP IOT SEO URL PDF JSON XML HTTP VPN DNS IP LAN WAN NFC GPS SIM ESIM SMS QR OS UI UX IDE CLI LLM LLMS NLP ML AGI GPT RAG CRUD REST ORM CI CD
    NASA ESA ISRO JAXA FBI CIA NSA DEA ATF IRS FDA CDC WHO NATO UN EU UK USA UAE USSR NYC NYPD LAPD LA DC SF NBA NFL NHL MLB MLS UFC WWE AEW WWF FIFA UEFA NCAA PGA F1 ICC IPL BCCI NASCAR ESPN BBC CNN NBC ABC CBS HBO MTV PBS NPR
    CEO CFO CTO COO VC IPO ETF ROI GDP LLC NFT NFTS BTC ETH DIY ASMR POV FAQ AMA AKA ETA RIP TBH IMO FYI DIY BFF OMG WTF GOAT MVP VIP VHS CD DVD DJ MC EP LP MV OST AMV EDM RNB BTS TXT ITZY IVE NCT SNL RSVP
    DNA RNA HIV AIDS ADHD ADD OCD PTSD IQ EQ BMI MRI ICU ER CPR UV UFO UFOS EV EVS SUV SUVS ATV RV BMW VW KFC BMX MIT UCLA NYU USC USMC SWAT IED RPM MPH KPH PSI BTU LSD THC CBD MDMA MAGA GOP POTUS SCOTUS TSA ICE DHS DOJ
    II III IV VI VII VIII IX XI XII XIII XIV XV XVI XVII XVIII XIX XX XXX WWI WWII PHD PM AM OK`);

  // Their own way of writing, when a shouted title hides it.
  const BRANDS = new Map(Object.entries({
    IPHONE: 'iPhone', IPHONES: 'iPhones', IPAD: 'iPad', IPADS: 'iPads', IPOD: 'iPod', IMAC: 'iMac', IOS: 'iOS', IPADOS: 'iPadOS', MACOS: 'macOS', MACBOOK: 'MacBook', MACBOOKS: 'MacBooks', AIRPODS: 'AirPods',
    YOUTUBE: 'YouTube', YOUTUBER: 'YouTuber', YOUTUBERS: 'YouTubers', TIKTOK: 'TikTok', LINKEDIN: 'LinkedIn', WHATSAPP: 'WhatsApp', PAYPAL: 'PayPal', EBAY: 'eBay', GITHUB: 'GitHub', GITLAB: 'GitLab', DOORDASH: 'DoorDash',
    CHATGPT: 'ChatGPT', OPENAI: 'OpenAI', DEEPMIND: 'DeepMind', DEEPSEEK: 'DeepSeek', SPACEX: 'SpaceX', PLAYSTATION: 'PlayStation', NVIDIA: 'NVIDIA', GEFORCE: 'GeForce', THINKPAD: 'ThinkPad', LASTPASS: 'LastPass',
    JAVASCRIPT: 'JavaScript', TYPESCRIPT: 'TypeScript', WORDPRESS: 'WordPress', POSTGRESQL: 'PostgreSQL', MYSQL: 'MySQL', MONGODB: 'MongoDB', NEXTJS: 'Next.js',
    MRBEAST: 'MrBeast', PEWDIEPIE: 'PewDiePie', MCDONALDS: 'McDonalds', "MCDONALD'S": "McDonald's", LEBRON: 'LeBron', DEVOPS: 'DevOps', KPOP: 'Kpop',
    MR: 'Mr', MRS: 'Mrs', MS: 'Ms', DR: 'Dr', ST: 'St', JR: 'Jr', SR: 'Sr', FT: 'ft', VS: 'vs', HMM: 'Hmm', SHH: 'Shh', PSST: 'Psst',
  }));

  // The only two-letter words that may be lowered: any other pair is an acronym.
  const TWO = set(`am an as at be by do go he hi if in is it me my no of oh on or so to up us we ox ah ha yo ed al jo bo`);

  const COUNTRY_AFTER = new Set(['', ...set(`the in what why how when if a this new does is will vs and inside every`)]);

  const SHOUTED_PAIRS = set(`no so do my is`);

  // Songs keep their names as their artists write them.
  const MUSIC = /\b(official|lyrics?|lyrical|audio|music|song|songs|album|remix|mashup|slowed|reverb|sped up|bass boosted|instrumental|karaoke|acoustic|cover|feat|ft|prod|amv|mv|visuali[sz]er|playlist|mixtape|edit)\b/i;

  const LETTER = /\p{L}/gu, NOT_LATIN = /[^\p{Script=Latin}]/u;
  const PICTURE = '(?:\\p{Regional_Indicator}{2}|(?![#*0-9\\u00a9\\u00ae\\u2122\\u203c\\u2049])\\p{Extended_Pictographic}(?:\\ufe0f|\\ufe0e|\\p{Emoji_Modifier})*(?:\\u200d\\p{Extended_Pictographic}(?:\\ufe0f|\\p{Emoji_Modifier})*)*)';
  const EMOJI_START = new RegExp(`^(?:\\s*${PICTURE})+\\s*`, 'u');
  const EMOJI_INNER = new RegExp(`\\s*(?:${PICTURE}\\s*)+(?=[(\\[|]|(?:#\\S+\\s*)+$)`, 'gu'); // "… 🚨 (GONE WRONG)", "… 🔥 #cars"
  const EMOJI_END = new RegExp(`\\s*(?:${PICTURE}\\s*)+$`, 'u');
  const WORD = /[\p{L}\p{M}\p{N}'\u2019]+/gu;

  const plain = w => w.toLowerCase().replace(/\u2019/g, "'").replace(/^'+|'+$/g, '');
  const letters = w => w.replace(/[^\p{L}]/gu, '');
  const isCaps = w => { const l = letters(w); return l.length > 1 && l === l.toUpperCase() && l !== l.toLowerCase(); };
  const capital = w => w.replace(/\p{L}/u, c => c.toUpperCase());

  // Runs of marks shrink to one: "!!!" -> "!", "?!?!" -> "?!".
  function calmMarks(t) {
    return t.replace(/\u203c\ufe0f?/g, '!!').replace(/\u2049\ufe0f?/g, '!?')
      .replace(/[!?]{2,}/g, m => (!m.includes('?') ? '!' : m.includes('!') ? '?!' : '?'));
  }

  // The title's words with where they stand. `held`: hashtags, handles, web
  // addresses, words with digits and dotted letters, which nothing touches.
  function wordsOf(t) {
    const out = [];
    for (const m of t.matchAll(WORD)) {
      const at = m.index, text = m[0], end = at + text.length;
      const before = t.slice(0, at), glued = before.match(/\S*$/)[0];
      const held = /\d/.test(text) || /[#@]/.test(glued) || /:\/\/|www\./i.test(glued)
        || (letters(text).length === 1 && (/^\.\p{L}/u.test(t.slice(end)) || /\p{L}\.$/u.test(before)));
      const starts = !out.length || /[:.!?\u2013\u2014|([{"\u201c\u2026~\u2022\/]\s*$|\s-\s*$/.test(before);
      out.push({ at, end, text, held, starts, hyphen: /\p{L}-$/u.test(before), caps: !held && isCaps(text) });
    }
    if (out.length) out[out.length - 1].last = true;
    return out;
  }

  // A lone capital word in place of the shouted one. `title`: every word gets
  // a capital, as in headlines; otherwise only a name-like place does.
  function calmWord(w, title, prev) {
    const upper = letters(w.text).toUpperCase(), key = plain(w.text), low = w.text.toLowerCase();
    if (/^i['\u2019]/.test(low)) return capital(low); // I'm, I've
    const brand = BRANDS.get(w.text.toUpperCase().replace(/\u2019/g, "'")) || BRANDS.get(upper);
    if (brand) return w.starts && !/^i[PMO]|^eB|^mac/.test(brand) ? capital(brand) : brand;
    // NASA’S: the ending is lowered, the name isn't.
    const own = /^(.+)(['\u2019]S)$/.exec(w.text);
    if (own) return calmWord({ ...w, text: own[1] }, title, prev) + own[2].toLowerCase();
    if (ACRONYMS.has(upper) && !(upper === 'AM' && prev === 'i')) return w.text;
    // "the US", "what US tariffs" are the country; "they lied to US" isn't.
    if (upper === 'US' && COUNTRY_AFTER.has(prev)) return w.text;
    if (upper.length === 2 && !TWO.has(key)) return w.text;
    if (!/[AEIOUY\u00c0-\u024f]/.test(upper)) return w.text;
    if (/^[od]['\u2019]\p{L}{2,}/u.test(low)) return capital(low.slice(0, 2)) + capital(low.slice(2)); // O'Brien
    if (w.starts) return capital(low);
    if (!title) return low;
    return SMALL.has(key) && !w.last && !w.hyphen ? low : capital(low);
  }

  // "QUEEN - WE WILL ROCK YOU": a short name, a dash, and no sentence before it.
  function artistFirst(t) {
    const m = /^(.{2,48}?)\s[-\u2013\u2014|]\s/.exec(t);
    if (!m) return false;
    const w = wordsOf(m[1]);
    return w.length > 0 && w.length <= 4 && w.every(x => x.caps || x.held || !letters(x.text)) && !w.some(x => plain(x.text) !== 'the' && plain(x.text) !== 'and' && (ENGLISH.has(plain(x.text)) || SHOUTED.has(plain(x.text))));
  }

  function calm(title) {
    const raw = String(title || '').replace(/\s+/g, ' ').trim();
    const all = raw.match(LETTER);
    if (!all || all.some(c => NOT_LATIN.test(c))) return raw; // another script: not ours to judge
    const english = [], foreign = [];
    for (const w of wordsOf(raw)) {
      const k = plain(w.text);
      if (ENGLISH.has(k) || (SHOUTED.has(k) && !FOREIGN.has(k))) english.push(k);
      if (FOREIGN.has(k)) foreign.push(k);
    }
    if (foreign.length > english.length || (/[\u00c0-\u024f]/.test(raw) && !english.length)) return raw;

    let t = calmMarks(raw);
    const bare = t.replace(EMOJI_START, '').replace(EMOJI_END, '').replace(EMOJI_INNER, ' ').trim();
    if (/[\p{L}\p{N}]/u.test(bare)) t = bare;
    if (!english.length || MUSIC.test(t) || artistFirst(t)) return t;

    const words = wordsOf(t);
    const sized = words.filter(w => !w.held && letters(w.text).length > 1);
    const shouting = sized.filter(w => w.caps);
    if (!shouting.length) return t;
    // Mostly capitals: the whole title is lowered, and gets headline capitals.
    const whole = shouting.length >= 2 && shouting.length / sized.length >= 0.6;
    // Otherwise: does the rest of it capitalise its words?
    const others = sized.filter((w, i) => i && !w.caps && !SMALL.has(plain(w.text)) && letters(w.text).length > 2);
    const headline = whole || (others.length > 0 && others.filter(w => /^\p{Lu}/u.test(letters(w.text))).length / others.length > 0.5);

    // Runs of two or more shouted words, most of them known ones. "by THE
    // WEEK" is a name.
    const lowered = new Set();
    if (whole) shouting.forEach(w => lowered.add(w));
    else {
      let run = [], after = '';
      const flush = () => {
        const known = run.filter(w => [SHOUTED, ENGLISH, SMALL].some(list => list.has(plain(w.text)) || list.has(plain(w.text).replace(/'s$/, ''))));
        const names = run.filter(w => ACRONYMS.has(letters(w.text).toUpperCase()) && !known.includes(w)).length; // calmWord keeps them
        if (after === 'by') { run = []; return; }
        if (run.length > 1) { if (known.length > (run.length - names) / 2) run.forEach(w => lowered.add(w)); }
        // On its own, a pair of capitals is more often a place than a word: UP, IT, US.
        else known.filter(w => letters(w.text).length > 2 || SHOUTED_PAIRS.has(plain(w.text))).forEach(w => lowered.add(w));
        run = [];
      };
      let last = '';
      for (const w of words) { if (w.caps) { if (!run.length) after = last; run.push(w); } else if (letters(w.text).length > 1 || w.held) flush(); last = plain(w.text); }
      flush();
    }

    let out = '', at = 0, prev = '';
    for (const w of words) {
      let next = w.text;
      if (lowered.has(w)) next = calmWord(w, headline, prev);
      else if (whole && w.text === 'A' && !w.starts && !w.last && !w.hyphen && !w.held) next = 'a';
      out += t.slice(at, w.at) + next;
      at = w.end;
      prev = plain(w.text);
    }
    return out + t.slice(at);
  }

  const Titles = Object.freeze({ calm });
  if (typeof module === 'object' && module.exports) module.exports = Titles;
  else root.ByteTitles = Titles;
})(typeof globalThis !== 'undefined' ? globalThis : this);

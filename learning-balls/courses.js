// Learning Balls: the courses (what you learn). The track, gates, voice and scores are the same for every course
// (game.js); a course only says WHAT to find and WHAT the choices look like. To add a course, copy one block below.
//
//   build(rnd)            -> the list of things to find, each:
//       id      the right answer (equals the id of exactly one choice)
//       opt     how the right answer looks (drawn on gates, the progress strip, and as a hint after a miss)
//       prompt  what the voice says:  [{ text, lang, alt }]   lang defaults to en-US; alt is said by the
//               English voice when the device has no voice for lang (for example no Chinese voice)
//       cheer   what the voice says after a right answer
//       show    optional picture in the question bubble: { text, font } or { count, emoji }
//   options(item, n, rnd) -> n choices in random order, one of them right. A choice is
//       { id, text, font: 'latin'|'zh' }  or  { id, shape, shapeColor }  or  { id, color }   plus say: [...]
//   ordered: true  -> things come in order (A, B, C ...) and a miss is asked again at the very next gate
//            false -> mixed order; a miss comes back two gates later
(function () {
  'use strict';
  const en = (t) => [{ text: t }];
  const zh = (t, alt) => ({ text: t, lang: 'zh-TW', alt: alt });
  function shuffle(a, rnd) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  const pickN = (pool, n, rnd) => shuffle(pool, rnd).slice(0, n);
  // The right answer plus others. With 3+ lanes one of the others is usually a look-alike (b for d, 6 for 9):
  // that is the skill, telling close things apart quickly. The first easy 2-lane gates never use look-alikes.
  function choose(rightId, pool, n, rnd, alike) {
    const out = [rightId];
    const sims = shuffle(((alike && alike[rightId]) || []).filter((x) => pool.indexOf(x) >= 0 && x !== rightId), rnd);
    if (n >= 3 && sims.length && rnd() < 0.8) out.push(sims[0]);
    const rest = shuffle(pool.filter((x) => out.indexOf(x) < 0), rnd);
    while (out.length < n && rest.length) out.push(rest.pop());
    return shuffle(out, rnd);
  }

  const UP = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const LOW = UP.map((c) => c.toLowerCase());
  // how to SAY each letter name (speech engines read a lone "A" as "uh")
  const NAME = { A: 'ay', B: 'bee', C: 'see', D: 'dee', E: 'ee', F: 'eff', G: 'jee', H: 'aitch', I: 'eye', J: 'jay', K: 'kay',
    L: 'el', M: 'em', N: 'en', O: 'oh', P: 'pee', Q: 'cue', R: 'are', S: 'ess', T: 'tee', U: 'you', V: 'vee', W: 'double you',
    X: 'ex', Y: 'why', Z: 'zee' };
  const WORD = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
    'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
  const ALIKE_UP = { B: ['D', 'P', 'R'], D: ['B', 'O', 'P'], P: ['R', 'B', 'F'], R: ['P', 'B', 'K'], E: ['F', 'B'], F: ['E', 'P'],
    O: ['Q', 'C', 'D', 'G'], Q: ['O', 'G'], C: ['G', 'O'], G: ['C', 'O', 'Q'], M: ['N', 'W'], N: ['M', 'H', 'Z'], W: ['M', 'V'],
    V: ['W', 'Y', 'U'], U: ['V', 'J'], I: ['L', 'T', 'J'], L: ['I', 'J'], T: ['I', 'Y'], J: ['I', 'L', 'U'], K: ['X', 'R'],
    X: ['K', 'Y'], Y: ['V', 'X', 'T'], H: ['N', 'A'], A: ['H', 'V'], S: ['Z'], Z: ['S', 'N'] };
  const ALIKE_LOW = { b: ['d', 'p', 'q', 'h'], d: ['b', 'p', 'q'], p: ['q', 'b', 'd'], q: ['p', 'g', 'd'], m: ['n', 'w'], n: ['m', 'u', 'h'],
    u: ['n', 'v'], w: ['m', 'v'], i: ['l', 'j', 't'], l: ['i', 't'], j: ['i', 'g'], g: ['q', 'j'], h: ['n', 'b'], a: ['o', 'e', 'd'],
    e: ['c', 'o', 'a'], c: ['e', 'o'], o: ['c', 'a'], f: ['t'], t: ['f', 'l'], v: ['w', 'u', 'y'], y: ['v', 'g'], k: ['h', 'x'],
    x: ['k'], s: ['z'], z: ['s'], r: ['n'] };
  const letterOpt = (c) => ({ id: c, text: c, font: 'latin', say: en(NAME[c.toUpperCase()]) });
  const numOpt = (n) => ({ id: String(n), text: String(n), font: 'latin', say: en(WORD[n] || String(n)) });
  function alikeNums(n, lo, hi) {
    const special = { 6: [9, 8], 9: [6, 8], 1: [7], 7: [1], 2: [5], 5: [2, 6], 3: [8], 8: [3, 6] };
    const c = (special[n] || []).concat([n + 1, n - 1, n + 10, n - 10, n + 2, n - 2]);
    if (n >= 10 && n <= 99) c.unshift(Number(String(n).split('').reverse().join('')));
    return c.filter((x, i) => x >= lo && x <= hi && x !== n && c.indexOf(x) === i);
  }
  const range = (a, b) => { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; };
  function numChoices(right, n, rnd, lo, hi) {
    const pool = range(lo, hi);
    const alike = {}; alike[right] = alikeNums(right, lo, hi);
    // numbers: the others are always close by (so it is about really reading or counting, not guessing)
    const out = [right];
    const near = shuffle(alike[right].slice(0, 4), rnd);
    while (out.length < n && near.length) out.push(near.pop());
    const rest = shuffle(pool.filter((x) => out.indexOf(x) < 0), rnd);
    while (out.length < n && rest.length) out.push(rest.pop());
    return shuffle(out, rnd).map(numOpt);
  }

  const SHAPES = [
    ['circle', 'circle'], ['square', 'square'], ['triangle', 'triangle'], ['star', 'star'], ['heart', 'heart'],
    ['rectangle', 'rectangle'], ['oval', 'oval'], ['diamond', 'diamond'], ['hexagon', 'hexagon'], ['moon', 'moon']
  ];
  const SHAPE_ALIKE = { circle: ['oval'], oval: ['circle'], square: ['rectangle', 'diamond'], rectangle: ['square'],
    diamond: ['square', 'triangle'], triangle: ['diamond'], hexagon: ['circle'], star: ['heart'], heart: ['star'], moon: ['circle'] };
  const BRIGHT = ['#ff5d8f', '#3ab0ff', '#ffb31a', '#3fcf74', '#a66bff', '#ff7a1a'];
  const COLORS = [['red', '#e8312f'], ['orange', '#ff8a1a'], ['yellow', '#ffd60a'], ['green', '#2fbf4f'], ['blue', '#2f6bff'],
    ['purple', '#8a3ffc'], ['pink', '#ff7ab6'], ['brown', '#8b5a2b'], ['black', '#1b1b1f'], ['white', '#ffffff'], ['gray', '#9a9aa3']];
  const COLOR_ALIKE = { red: ['orange', 'pink'], orange: ['red', 'yellow'], yellow: ['orange'], green: ['blue'], blue: ['purple', 'green'],
    purple: ['blue', 'pink'], pink: ['red', 'purple'], brown: ['orange', 'black'], black: ['gray', 'brown'], white: ['gray'], gray: ['white', 'black'] };
  const ZH_NUM = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  const ZH_SAY = ['', 'ee', 'are', 'sahn', 'suh', 'woo', 'leo', 'chee', 'bah', 'jee-oh', 'shur'];
  const ZH_ALIKE = { '一': ['二', '三'], '二': ['三', '一', '十'], '三': ['二', '一'], '四': ['五', '六'], '五': ['四', '六'],
    '六': ['八', '七'], '七': ['九', '十'], '八': ['六', '九'], '九': ['七', '十'], '十': ['七', '九'] };
  const WORDS = ['the', 'and', 'a', 'I', 'to', 'is', 'you', 'it', 'in', 'my', 'we', 'go', 'see', 'can', 'look', 'like', 'me',
    'up', 'big', 'red', 'run', 'play', 'he', 'she', 'no', 'yes', 'mom', 'dad', 'cat', 'dog'];
  function wordAlike(w) {
    return WORDS.filter((x) => x !== w && (x[0].toLowerCase() === w[0].toLowerCase() || (x.length === w.length && x.slice(-1) === w.slice(-1))));
  }
  const COUNT_EMOJI = ['🍎', '⭐', '🐟', '🚗', '🌸', '🦆', '🍓', '🐞', '⚽', '🎈', '🦖', '🍩'];

  const ALL_THEMES = ['sky', 'candy', 'space', 'sunset'];
  const themesFrom = (t) => [t].concat(ALL_THEMES.filter((x) => x !== t));

  const COURSES = [
    {
      id: 'abc', title: 'ABC Raceway', icon: 'ABC', badge: '🏁', theme: 'sky', song: 'sky', key: 0, bpm: 126, lead: 'chip', ordered: true,
      build: () => UP.map((c) => ({ id: c, opt: letterOpt(c), prompt: en('Find ' + NAME[c] + '!'), cheer: en(NAME[c] + '!') })),
      options: (it, n, rnd) => choose(it.id, UP, n, rnd, ALIKE_UP).map(letterOpt)
    },
    {
      id: 'abc-mix', title: 'ABC Shuffle', icon: 'KQB', badge: '🔀', theme: 'sunset', song: 'night', key: 0, bpm: 124, lead: 'saw', ordered: false,
      build: (rnd) => pickN(UP, 12, rnd).map((c) => ({ id: c, opt: letterOpt(c), prompt: en('Find ' + NAME[c] + '!'), cheer: en(NAME[c] + '!') })),
      options: (it, n, rnd) => choose(it.id, UP, n, rnd, ALIKE_UP).map(letterOpt)
    },
    {
      id: 'abc-low', title: 'abc Candy Lane', icon: 'abc', badge: '🍭', theme: 'candy', song: 'sky', key: 2, bpm: 128, lead: 'square', ordered: true,
      build: () => LOW.map((c) => ({ id: c, opt: letterOpt(c), prompt: en('Find little ' + NAME[c.toUpperCase()] + '!'), cheer: en('little ' + NAME[c.toUpperCase()] + '!') })),
      options: (it, n, rnd) => choose(it.id, LOW, n, rnd, ALIKE_LOW).map(letterOpt)
    },
    {
      id: 'match', title: 'Big & Little', icon: 'Aa', badge: '🤝', theme: 'sunset', song: 'night', key: 3, bpm: 126, lead: 'chip', ordered: false,
      build: (rnd) => pickN(UP, 12, rnd).map((c) => ({
        id: c.toLowerCase(), opt: letterOpt(c.toLowerCase()), show: { text: c, font: 'latin' },
        prompt: en('Big ' + NAME[c] + '! Find little ' + NAME[c] + '!'), cheer: en('Big ' + NAME[c] + ', little ' + NAME[c] + '!')
      })),
      options: (it, n, rnd) => choose(it.id, LOW, n, rnd, ALIKE_LOW).map(letterOpt)
    },
    {
      id: 'num', title: '123 Speedway', icon: '123', badge: '🚀', theme: 'space', song: 'sky', key: -2, bpm: 132, lead: 'saw', ordered: true,
      build: () => range(1, 20).map((n) => ({ id: String(n), opt: numOpt(n), prompt: en('Find ' + WORD[n] + '!'), cheer: en(WORD[n] + '!') })),
      options: (it, n, rnd) => numChoices(Number(it.id), n, rnd, 0, 20)
    },
    {
      id: 'count', title: 'Counting Canyon', icon: '🍎🍎', badge: '🔢', theme: 'candy', song: 'night', key: 0, bpm: 120, lead: 'chip', ordered: false,
      build: (rnd) => shuffle(range(1, 10), rnd).map((n) => ({
        id: String(n), opt: numOpt(n), show: { count: n, emoji: COUNT_EMOJI[Math.floor(rnd() * COUNT_EMOJI.length)] },
        prompt: en('Count them! How many?'), cheer: en(WORD[n] + '!')
      })),
      options: (it, n, rnd) => numChoices(Number(it.id), n, rnd, 1, 10)
    },
    {
      id: 'plus', title: 'Plus Planet', icon: '1+2', badge: '➕', theme: 'space', song: 'sky', key: 0, bpm: 130, lead: 'square', ordered: false,
      build: (rnd) => {
        const pairs = [];
        range(1, 5).forEach((a) => range(1, 5).forEach((b) => pairs.push([a, b])));
        return pickN(pairs, 12, rnd).map((p) => ({
          id: String(p[0] + p[1]), opt: numOpt(p[0] + p[1]), show: { text: p[0] + ' + ' + p[1], font: 'latin' },
          prompt: en(WORD[p[0]] + ' plus ' + WORD[p[1]] + '?'), cheer: en(WORD[p[0]] + ' plus ' + WORD[p[1]] + ' is ' + WORD[p[0] + p[1]] + '!')
        }));
      },
      options: (it, n, rnd) => numChoices(Number(it.id), n, rnd, 0, 10)
    },
    {
      id: 'minus', title: 'Minus Moon', icon: '5−2', badge: '➖', theme: 'sunset', song: 'night', key: 2, bpm: 128, lead: 'saw', ordered: false,
      build: (rnd) => {
        const pairs = [];
        range(2, 10).forEach((a) => range(1, Math.min(5, a)).forEach((b) => pairs.push([a, b])));
        return pickN(pairs, 12, rnd).map((p) => ({
          id: String(p[0] - p[1]), opt: numOpt(p[0] - p[1]), show: { text: p[0] + ' − ' + p[1], font: 'latin' },
          prompt: en(WORD[p[0]] + ' minus ' + WORD[p[1]] + '?'), cheer: en(WORD[p[0]] + ' minus ' + WORD[p[1]] + ' is ' + WORD[p[0] - p[1]] + '!')
        }));
      },
      options: (it, n, rnd) => numChoices(Number(it.id), n, rnd, 0, 10)
    },
    {
      id: 'shapes', title: 'Shape Sky', icon: '▲●■', badge: '🔷', theme: 'sky', song: 'sky', key: 3, bpm: 126, lead: 'chip', ordered: false,
      build: (rnd) => shuffle(SHAPES, rnd).map((s) => ({
        id: s[0], opt: { id: s[0], shape: s[0], shapeColor: '#3fcf74', say: en(s[1]) },
        prompt: en('Find the ' + s[1] + '!'), cheer: en(s[1] + '!')
      })),
      options: (it, n, rnd) => {
        const cols = shuffle(BRIGHT, rnd);   // every shape a different colour, so colour is never the clue
        return choose(it.id, SHAPES.map((s) => s[0]), n, rnd, SHAPE_ALIKE).map((id, i) => ({ id: id, shape: id, shapeColor: cols[i], say: en(SHAPES.find((s) => s[0] === id)[1]) }));
      }
    },
    {
      id: 'colors', title: 'Rainbow Colors', icon: '🎨', badge: '🌈', theme: 'candy', song: 'night', key: -2, bpm: 124, lead: 'square', ordered: false,
      build: (rnd) => pickN(COLORS, 10, rnd).map((c) => ({
        id: c[0], opt: { id: c[0], color: c[1], say: en(c[0]) }, prompt: en('Find ' + c[0] + '!'), cheer: en(c[0] + '!')
      })),
      options: (it, n, rnd) => choose(it.id, COLORS.map((c) => c[0]), n, rnd, COLOR_ALIKE).map((id) => ({ id: id, color: COLORS.find((c) => c[0] === id)[1], say: en(id) }))
    },
    {
      id: 'zh-num', title: '中文 Numbers', icon: '一二三', badge: '🐉', theme: 'sunset', song: 'sky', key: -3, bpm: 124, lead: 'chip', ordered: false,
      build: (rnd) => shuffle(range(1, 10), rnd).map((n) => ({
        id: ZH_NUM[n], opt: { id: ZH_NUM[n], text: ZH_NUM[n], font: 'zh', say: [zh(ZH_NUM[n], ZH_SAY[n])] },
        show: { text: String(n), font: 'latin' },
        prompt: [{ text: 'Find' }, zh(ZH_NUM[n], ZH_SAY[n])], cheer: [zh(ZH_NUM[n], ZH_SAY[n]), { text: WORD[n] + '!' }]
      })),
      options: (it, n, rnd) => choose(it.id, ZH_NUM.slice(1), n, rnd, ZH_ALIKE).map((c) => ({ id: c, text: c, font: 'zh', say: [zh(c, ZH_SAY[ZH_NUM.indexOf(c)])] }))
    },
    {
      id: 'words', title: 'First Words', icon: 'the', badge: '📖', theme: 'sky', song: 'night', key: 3, bpm: 126, lead: 'saw', ordered: false,
      build: (rnd) => pickN(WORDS, 12, rnd).map((w) => ({
        id: w, opt: { id: w, text: w, font: 'latin', say: en(w) }, prompt: en('Find the word, ' + w + '!'), cheer: en(w + '!')
      })),
      options: (it, n, rnd) => {
        const alike = {}; alike[it.id] = wordAlike(it.id);
        return choose(it.id, WORDS, n, rnd, alike).map((w) => ({ id: w, text: w, font: 'latin', say: en(w) }));
      }
    }
  ];
  COURSES.forEach((c) => { c.themes = themesFrom(c.theme); });
  window.LB_COURSES = COURSES;
})();

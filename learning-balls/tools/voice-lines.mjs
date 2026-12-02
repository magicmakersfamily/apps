// Lists every line Learning Balls can say, for tools/render-voice.sh. Writes tools/voice-lines.json:
//   [{ key, lang, text, render }]   key = lang + '|' + text (what game.js looks up); render = what the Mac voice reads.
// Letter names are written phonetically in courses.js ("ay", "bee"); the recording spells the real letter instead
// ([[char LTRL]]A[[char NORM]]), so every device hears the letter's name, not "eye".
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path';
const DIR = path.dirname(new URL(import.meta.url).pathname), GAME = path.dirname(DIR);
const win = {}; vm.runInNewContext(fs.readFileSync(path.join(GAME, 'courses.js'), 'utf8'), { window: win });
const COURSES = win.LB_COURSES;
const NAME = { A: 'ay', B: 'bee', C: 'see', D: 'dee', E: 'ee', F: 'eff', G: 'jee', H: 'aitch', I: 'eye', J: 'jay', K: 'kay', L: 'el', M: 'em',
  N: 'en', O: 'oh', P: 'pee', Q: 'cue', R: 'are', S: 'ess', T: 'tee', U: 'you', V: 'vee', W: 'double you', X: 'ex', Y: 'why', Z: 'zee' };
const byName = Object.fromEntries(Object.entries(NAME).map(([l, n]) => [n, l]));
const nameRe = new RegExp('\\b(' + Object.values(NAME).sort((a, b) => b.length - a.length).join('|') + ')\\b', 'g');
const LETTER_COURSES = new Set(['abc', 'abc-mix', 'abc-low', 'match']);
const ltrl = (t) => t.replace(nameRe, (m) => '[[char LTRL]]' + byName[m].toLowerCase() + '[[char NORM]]');
const lines = new Map();
function add(part, render) {
  const lang = part.lang || 'en-US', key = lang + '|' + part.text;
  if (!lines.has(key)) lines.set(key, { key, lang, text: part.text, render: render || part.text });
}
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
for (const c of COURSES) {
  const letters = LETTER_COURSES.has(c.id);
  const addP = (parts) => (parts || []).forEach((p) => add(p, letters && !p.lang ? ltrl(p.text) : undefined));
  for (let seed = 1; seed <= 60; seed++) {
    const r = rng(seed);
    for (const it of c.build(r)) {
      addP(it.prompt); addP(it.cheer); addP(it.opt.say);
      for (const n of [2, 3]) for (let k = 0; k < 3; k++) c.options(it, n, r).forEach((o) => addP(o.say));
    }
  }
}
const TITLE_SAY = { 'ABC Raceway': '[[char LTRL]]abc[[char NORM]] Raceway', 'ABC Shuffle': '[[char LTRL]]abc[[char NORM]] Shuffle',
  'abc Candy Lane': '[[char LTRL]]abc[[char NORM]] Candy Lane', 'Big & Little': 'Big and Little', '123 Speedway': 'One two three Speedway',
  '中文 Numbers': 'Chinese Numbers' };
const PRAISE = ['Yes!', 'Great job!', 'Awesome!', 'You got it!', 'Super!', 'Wow!', 'Perfect!', 'Amazing!'];
const STATIC = PRAISE.concat(['Super ball!', 'Oops! That was', 'You did them all! Roll to the finish!', 'Here comes a rainbow bridge!',
  'Magic rails! Now you can not fall off here.', "Who's playing?", 'You did it!', 'Perfect! No mistakes!', 'New record!',
  'Your best time ever!', 'You unlocked a new ball!']);
STATIC.forEach((t) => add({ text: t }));
for (const c of COURSES) {
  const say = TITLE_SAY[c.title] || c.title;
  add({ text: c.title + '! Tap again to play.' }, say + '! Tap again to play.');
  add({ text: c.title + '! Roll under the right answer!' }, say + '! Roll under the right answer!');
}
[['Rainbow', 2000], ['Candy', 6000], ['Fire', 15000], ['Galaxy', 30000], ['Gold', 60000]].forEach(([n, need]) =>
  add({ text: 'Get ' + need + ' points to unlock the ' + n + ' ball!' }));
const out = [...lines.values()].sort((a, b) => a.key.localeCompare(b.key));
fs.writeFileSync(path.join(DIR, 'voice-lines.json'), JSON.stringify(out, null, 1) + '\n');
console.log(out.length + ' lines (' + out.filter((l) => l.lang !== 'en-US').length + ' not English)');

#!/bin/zsh
# Records every line in tools/voice-lines.json with the Mac's own voices (Zoe (Premium) for English, Meijia for
# Taiwanese Mandarin), trims and levels each clip, encodes it as MP3 and joins them into voice/voice.mp3 with
# voice/manifest.json ({ key: [byte offset, byte length] }). Clips already recorded are reused (tools/.voice-cache).
# Usage: zsh tools/render-voice.sh            (needs macOS `say`, ffmpeg and node)
set -e
cd "${0:A:h}/.."
CACHE=tools/.voice-cache; mkdir -p $CACHE voice
node -e '
const l = require("./tools/voice-lines.json"), crypto = require("crypto");
for (const x of l) { const h = crypto.createHash("sha1").update("zoe|" + x.lang + "|" + x.render).digest("hex").slice(0, 16); console.log([h, x.lang, x.render].join("\t")); }
' > $CACHE/todo.tsv
while IFS=$'\t' read -r h lang render; do
  [[ -s $CACHE/$h.mp3 ]] && continue
  if [[ $lang == zh-TW ]]; then v="Meijia"; r=140; else v="Zoe (Premium)"; r=168; fi
  say -v "$v" -r $r -o $CACHE/$h.aiff -- "$render"
  # trim silence at both ends, level to about -18 dB speech, 64 kbps mono MP3
  ffmpeg -loglevel error -y -i $CACHE/$h.aiff -af "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse,volume=4dB,alimiter=limit=0.89" -ar 24000 -ac 1 -b:a 64k $CACHE/$h.mp3
  rm -f $CACHE/$h.aiff
done < $CACHE/todo.tsv
node -e '
const fs = require("fs"), crypto = require("crypto"), l = require("./tools/voice-lines.json");
const man = {}, parts = []; let off = 0;
for (const x of l) {
  const h = crypto.createHash("sha1").update("zoe|" + x.lang + "|" + x.render).digest("hex").slice(0, 16);
  const b = fs.readFileSync("tools/.voice-cache/" + h + ".mp3"); man[x.key] = [off, b.length]; parts.push(b); off += b.length;
}
fs.writeFileSync("voice/voice.mp3", Buffer.concat(parts));
fs.writeFileSync("voice/manifest.json", JSON.stringify({ v: 1, file: "voice.mp3", clips: man }));
console.log(Object.keys(man).length + " clips, " + (off / 1024 / 1024).toFixed(2) + " MB");
'

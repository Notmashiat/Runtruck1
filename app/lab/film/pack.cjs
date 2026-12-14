// node pack.cjs <recorded-dir> <kind desk|phone> <out-dir> [crf] [gop] [json]   (json: the records only)
// Turns a recording into the page's film: <kind>-<theme>.mp4 (cropped to the window it was drawn for) and
// <kind>.json (each picture's record).
const fs = require('fs'), { execFileSync } = require('child_process');
const [dir, kind, out, CRF = '28', GOP = '10', ONLY = ''] = process.argv.slice(2);
const rec = JSON.parse(fs.readFileSync(`${dir}/frames.json`, 'utf8'));
const png = fs.readFileSync(`${dir}/00000.png`);
const pw = png.readUInt32BE(16), ph = png.readUInt32BE(20);
const tw = Math.round(rec.w * rec.dpr / 2) * 2, th = Math.round(rec.h * rec.dpr / 2) * 2;
const ox = Math.floor((pw - tw) / 2), oy = Math.floor((ph - th) / 2);
const says = [], sayAt = new Map();
const r = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
// (The moment each picture asked for, as the recording asked for it: a rising line. The page's own reading of
// its scroll can come in between, for a frame, as the page's layout changes while it records.)
const first = rec.frames.findIndex((x) => x.part !== 'lead');
const top = rec.frames[rec.frames.length - 1].want, rise = first >= 0 ? rec.frames[first].want : 0;
const f = rec.frames.map((x, i) => {
  if (x.part !== 'lead') x.want = Math.min(top, rise * (i - first + 1));
  if (!sayAt.has(x.says)) { sayAt.set(x.says, says.length); says.push(x.says); }
  return [r(x.part === 'lead' ? 0 : x.want, 2), r(x.u, 3), r(x.view.tx, 2), r(x.view.ty, 2), r(x.view.z, 5), r(x.fx, 2), r(x.fy, 2), sayAt.get(x.says)];
});
const lead = rec.frames.filter((x) => x.part === 'lead').length;
const near = rec.frames[lead]?.near ?? rec.frames[0].near;
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(`${out}/${kind}.json`, JSON.stringify({ fps: rec.fps, w: rec.w, h: rec.h, near: r(near, 5), lead, says, f }));
if (!ONLY) execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(rec.fps), '-i', `${dir}/%05d.png`,
  '-vf', `crop=${tw}:${th}:${ox}:${oy}`, '-c:v', 'libx264', '-preset', 'slow', '-crf', CRF, '-g', GOP, '-keyint_min', GOP, '-sc_threshold', '0',
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${out}/${kind}-${rec.theme}.mp4`], { stdio: 'inherit' });
console.log(`${kind}-${rec.theme}: ${rec.frames.length} pictures (${lead} the opening's), ${pw}x${ph} cropped to ${tw}x${th} at ${ox},${oy}` + (ONLY ? '' : `; ${(fs.statSync(`${out}/${kind}-${rec.theme}.mp4`).size / 1e6).toFixed(2)} MB`));

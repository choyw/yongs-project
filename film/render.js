#!/usr/bin/env node
// Usage:
//   node render.js still <seconds> <out.png> [--scale 0.5] [--spp 2] [--only scene]
//   node render.js range <firstFrame> <lastFrameExclusive> <out.mkv> [--spp 4]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const TL = require('./timeline.js');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const FULL_W = 1920, FULL_H = 804;

async function boot(scale) {
  const W = Math.round(FULL_W * scale / 2) * 2, H = Math.round(FULL_H * scale / 2) * 2;
  const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--disable-gpu-vsync', '--allow-file-access-from-files'] });
  const page = await browser.newPage({ viewport: { width: 800, height: 400 } });
  page.on('console', m => { if (m.type() === 'error') console.error('[page]', m.text()); });
  page.on('pageerror', e => console.error('[pageerror]', e.message));
  await page.goto('file://' + path.join(__dirname, 'page.html'));
  const dir = path.join(__dirname, 'shaders');
  const shaders = {};
  const only = opt('only', null);
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.glsl') || f === 'common.glsl' || f === 'main.glsl') continue;
    const name = f.replace('.glsl', '');
    if (only && !only.split(',').includes(name)) continue;
    shaders[name] = fs.readFileSync(path.join(dir, f), 'utf8');
  }
  const cfg = { W, H, shaders, common: fs.readFileSync(path.join(dir, 'common.glsl'), 'utf8'), main: fs.readFileSync(path.join(dir, 'main.glsl'), 'utf8') };
  const t0 = Date.now();
  const r = await page.evaluate(c => E.init(c).catch(e => 'ERR ' + e.message), cfg);
  if (String(r).startsWith('ERR')) { console.error(r); await browser.close(); process.exit(1); }
  return { browser, page, W, H, compileMs: Date.now() - t0 };
}

(async () => {
  const cmd = args[0];
  if (cmd === 'still') {
    const times = String(args[1]).split(',').map(Number), out = args[2];
    const scale = parseFloat(opt('scale', '0.5')), spp = parseInt(opt('spp', '2'));
    const { browser, page, compileMs } = await boot(scale);
    for (let i = 0; i < times.length; i++) {
      const t0 = Date.now();
      const url = await page.evaluate(([f, s]) => { E.render(f, s); return E.png(); }, [Math.round(times[i] * TL.FPS), spp]);
      const o = times.length > 1 ? out.replace('.png', `_${String(i).padStart(2, '0')}.png`) : out;
      fs.writeFileSync(o, Buffer.from(url.split(',')[1], 'base64'));
      console.log(`t=${times[i]}s -> ${o}  ${Date.now() - t0}ms (compile ${compileMs}ms)`);
    }
    await browser.close();
  } else if (cmd === 'range') {
    const f0 = parseInt(args[1]), f1 = parseInt(args[2]), out = args[3];
    const scale = parseFloat(opt('scale', '1')), spp = parseInt(opt('spp', '0'));
    const { browser, page, W, H } = await boot(scale);
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(TL.FPS), '-i', '-',
      '-vf', 'vflip', '-c:v', 'libx264', '-preset', 'fast', '-crf', '4', '-pix_fmt', 'yuv444p', '-g', '15', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const t0 = Date.now();
    for (let f = f0; f < f1; f++) {
      const b64 = await page.evaluate(([fr, s]) => { E.render(fr, s); return E.pixelsB64(); }, [f, spp]);
      const buf = Buffer.from(b64, 'base64');
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
      const n = f - f0 + 1;
      if (n % 5 === 0 || f === f1 - 1) {
        const el = (Date.now() - t0) / 1000;
        fs.writeFileSync(out + '.progress', `${n}/${f1 - f0} frames, ${(el / n).toFixed(2)} s/frame, eta ${((f1 - f0 - n) * el / n / 60).toFixed(1)} min\n`);
      }
    }
    ff.stdin.end();
    await new Promise(r => ff.on('close', r));
    await browser.close();
    fs.writeFileSync(out + '.progress', `done ${f1 - f0} frames in ${((Date.now() - t0) / 60000).toFixed(1)} min\n`);
  } else {
    console.log('usage: still|range');
  }
})().catch(e => { console.error(e); process.exit(1); });

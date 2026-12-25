// node build.mjs  ->  docs/ klasörü (herhangi bir statik barındırıcıya yüklenir)
import { build } from 'esbuild';
import fs from 'fs';
import crypto from 'crypto';
fs.rmSync('docs', { recursive: true, force: true }); fs.mkdirSync('docs');
const js = await build({ metafile: true, entryPoints: { app: 'src/main.js' }, bundle: true, splitting: true, format: 'esm', minify: true, target: ['safari15', 'es2021'], outdir: 'docs', chunkNames: 'parca-[hash]', legalComments: 'none', logLevel: 'warning', keepNames: false });
const css = await build({ entryPoints: ['src/app.css'], bundle: true, minify: true, target: 'safari15', write: false, external: ['*.woff2'], logLevel: 'warning' });
fs.writeFileSync('docs/app.css', css.outputFiles[0].text);
const F = 'node_modules/@fontsource-variable/sofia-sans-semi-condensed/files/sofia-sans-semi-condensed-';
fs.copyFileSync(F + 'latin-wght-normal.woff2', 'docs/sofia-latin.woff2'); fs.copyFileSync(F + 'latin-ext-wght-normal.woff2', 'docs/sofia-latin-ext.woff2');
fs.copyFileSync('src/index.html', 'docs/index.html');
for (const f of fs.readdirSync('public')) fs.copyFileSync('public/' + f, 'docs/' + f);
// Pakete gerçekten giren kitaplıkların lisansları
const pk = new Set(['@fontsource-variable/sofia-sans-semi-condensed']);
for (const o of Object.values(js.metafile.outputs)) for (const [f, v] of Object.entries(o.inputs)) { const m = v.bytesInOutput && f.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\/(?!.*node_modules)/); if (m) pk.add(m[1]); }
fs.writeFileSync('docs/LISANSLAR.txt', 'Pafta şu açık kaynak kitaplıkları kullanır.\n\n' + [...pk].sort().map(n => { const d = `node_modules/${n}/`, p = JSON.parse(fs.readFileSync(d + 'package.json')), l = fs.readdirSync(d).find(f => /^licen[sc]e/i.test(f)); if (!l) throw Error('lisans dosyası yok: ' + n); return `${'='.repeat(70)}\n${n} ${p.version}\n\n${fs.readFileSync(d + l, 'utf8').trim()}\n`; }).join('\n'));
const files = fs.readdirSync('docs').filter(f => !/LISANS/.test(f)).sort(), hash = crypto.createHash('sha1');
files.forEach(f => hash.update(fs.readFileSync('docs/' + f)));
fs.writeFileSync('docs/sw.js', fs.readFileSync('src/sw.js', 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 10)).replace('__FILES__', JSON.stringify(files)));
for (const f of fs.readdirSync('docs')) console.log(f.padEnd(28), (fs.statSync('docs/' + f).size / 1024).toFixed(0) + ' KB');
fs.writeFileSync('docs/.nojekyll', '');   // GitHub Pages dosyaları olduğu gibi sunsun

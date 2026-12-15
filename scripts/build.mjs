// Builds the static site into dist/: bundles src/main.js (and the CSS it imports)
// with esbuild, copies public/, fills in index.html and the service worker's
// precache list. `node scripts/build.mjs --serve` rebuilds on change and serves dist/.
import * as esbuild from 'esbuild';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative as relPath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSchemes, checkContrast } from './schemes.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
// URL-style paths on every OS: the asset regexes and the service worker's precache
// list need forward slashes, and Windows' path.relative gives backslashes.
const relative = (from, to) => relPath(from, to).split('\\').join('/');
const dist = join(root, 'dist');
const serve = process.argv.includes('--serve');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const version = `v${pkg.version.replace(/\.0$/, '')}`;

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

const finish = {
  name: 'finish',
  setup(build) {
    build.onEnd(async (result) => {
      if (result.errors.length) return;
      const outputs = Object.keys(result.metafile.outputs).map((p) => relative(dist, join(root, p)));
      const js = outputs.find((p) => /^assets\/app-.*\.js$/.test(p));
      const css = outputs.find((p) => /^assets\/app-.*\.css$/.test(p));
      await cp(join(root, 'public'), dist, { recursive: true });
      let html = await readFile(join(root, 'src/index.html'), 'utf8');
      html = html.replaceAll('%APP_CSS%', css).replaceAll('%APP_JS%', js).replaceAll('%APP_VERSION%', version);
      await writeFile(join(dist, 'index.html'), html);
      const files = (await walk(dist))
        .map((p) => relative(dist, p))
        .filter((p) => !p.endsWith('.map') && p !== 'sw.js' && !p.endsWith('OFL.txt'));
      const hash = createHash('sha256');
      for (const f of files.sort()) hash.update(f).update(await readFile(join(dist, f)));
      let sw = await readFile(join(root, 'public/sw.js'), 'utf8');
      sw = sw
        .replace('%CACHE_VERSION%', `${version}-${hash.digest('hex').slice(0, 10)}`)
        .replace("'%PRECACHE%'", JSON.stringify(['./', ...files.map((f) => `./${f}`)]));
      await writeFile(join(dist, 'sw.js'), sw);
      console.log(`built ${version}: ${js}, ${css}`);
    });
  },
};

const schemes = buildSchemes();
const contrastFails = checkContrast(schemes);
if (contrastFails.length) {
  console.error(`Colour contrast check failed:\n  ${contrastFails.join('\n  ')}`);
  process.exit(1);
}
console.log('colour contrast: every pair passes');

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

const options = {
  entryPoints: { app: join(root, 'src/main.js') },
  outdir: join(dist, 'assets'),
  entryNames: '[name]-[hash]',
  assetNames: '[name]-[hash]',
  bundle: true,
  splitting: false,
  format: 'esm',
  target: ['chrome111', 'safari16.4', 'firefox115'],
  minify: !serve,
  sourcemap: serve ? 'inline' : false,
  metafile: true,
  loader: { '.svg': 'text', '.woff2': 'file' },
  define: { __APP_VERSION__: JSON.stringify(version), __SCHEMES__: JSON.stringify(schemes) },
  logLevel: 'info',
  plugins: [finish],
};

if (serve) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: dist, port: Number(process.env.PORT) || 8080 });
  console.log(`serving http://localhost:${port}`);
} else {
  await esbuild.build(options);
}

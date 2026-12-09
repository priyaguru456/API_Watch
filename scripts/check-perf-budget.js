import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DIST_ASSETS = path.resolve(process.cwd(), 'apps/web/dist/assets');
const MAX_GZIP_JS_KB = 650; // Performance budget for dashboard route bundle (gzipped JS)
const MAX_GZIP_CSS_KB = 50;

if (!fs.existsSync(DIST_ASSETS)) {
  console.error(
    'apps/web/dist/assets not found. Run npm --workspace=@apiwatch/web run build first.'
  );
  process.exit(1);
}

let totalJsGzip = 0;
let totalCssGzip = 0;

for (const file of fs.readdirSync(DIST_ASSETS)) {
  const full = path.join(DIST_ASSETS, file);
  const content = fs.readFileSync(full);
  const gz = zlib.gzipSync(content).length;
  if (file.endsWith('.js')) totalJsGzip += gz;
  if (file.endsWith('.css')) totalCssGzip += gz;
}

const jsKb = Number((totalJsGzip / 1024).toFixed(2));
const cssKb = Number((totalCssGzip / 1024).toFixed(2));

console.log(
  `Dashboard Route Performance Budget: JS=${jsKb} KB gzip (limit ${MAX_GZIP_JS_KB} KB), CSS=${cssKb} KB gzip (limit ${MAX_GZIP_CSS_KB} KB)`
);

if (jsKb > MAX_GZIP_JS_KB || cssKb > MAX_GZIP_CSS_KB) {
  console.error('Performance budget exceeded!');
  process.exit(1);
}
console.log('Performance budget passed.');

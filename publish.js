import { readFileSync, writeFileSync } from 'node:fs';

const html = readFileSync('dist/index.html', 'utf8');
if (!html.includes('./assets/')) throw new Error('Missing production assets');
writeFileSync('index.html', html.replace('./web/', './dist/web/').replaceAll('./assets/', './dist/assets/'));

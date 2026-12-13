/* Assemble la démonstration en un seul fichier autonome : dist/index.html.
   Les feuilles de style et les scripts référencés par index.html sont insérés dans la page ; les fichiers absents sont ignorés. */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(root, rel));

let html = read('index.html');
const missing = [];

// Feuilles de style locales → un seul bloc <style>.
let css = '';
html = html.replace(/<!-- build:css -->[\s\S]*?<!-- endbuild -->\n?/, (block) => {
  block.replace(/href="([^"]+)"/g, (m, href) => { if (exists(href)) css += '\n/* ' + href + ' */\n' + read(href); else missing.push(href); return m; });
  return '';
});
html = html.replace(/<link rel="stylesheet" href="(css\/[^"]+)">\n?/, (m, href) => '<style>\n' + read(href) + css + '\n</style>\n');

// Scripts locaux → un seul bloc <script>.
html = html.replace(/<!-- build:js -->[\s\S]*?<!-- endbuild -->/, (block) => {
  let js = '';
  block.replace(/src="([^"]+)"/g, (m, src) => { if (exists(src)) js += '\n/* ' + src + ' */\n' + read(src); else missing.push(src); return m; });
  return '<script>' + js.replace(/<\/script/gi, '<\\/script') + '\n</script>';
});

if (/<link rel="stylesheet" href="css\//.test(html) || /<script src="js\//.test(html)) throw new Error('Une référence locale est restée dans la page.');

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'index.html'), html);
console.log('dist/index.html', Math.round(html.length / 1024) + ' ko' + (missing.length ? ' — absents : ' + missing.join(', ') : ''));

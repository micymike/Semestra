const fs = require('node:fs');
const path = require('node:path');

/** Self-host matched viewer/worker versions on every Expo start/export. */
module.exports = function prepareDocumentReaderAssets(root = path.resolve(__dirname, '..')) {
  const pdfRoot = path.dirname(require.resolve('pdfjs-dist/package.json', { paths: [root] }));
  const docxRoot = path.dirname(path.dirname(require.resolve('docx-preview', { paths: [root] })));
  const purifyRoot = path.dirname(path.dirname(require.resolve('dompurify', { paths: [root] })));
  const zipRoot = path.dirname(require.resolve('jszip/package.json', { paths: [docxRoot] }));
  const versions = [pdfRoot, docxRoot, purifyRoot, zipRoot].map((directory) => JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8')).version).join(':');
  const dest = path.join(root, 'public', 'document-reader', 'vendor');
  const marker = path.join(dest, 'versions.txt');
  if (fs.existsSync(marker) && fs.readFileSync(marker, 'utf8') === versions && ['pdf.mjs', 'pdf.worker.mjs', 'docx-preview.min.js', 'purify.min.js', 'jszip.min.js'].every((name) => fs.existsSync(path.join(dest, name)))) return;
  fs.mkdirSync(dest, { recursive: true });
  const copy = (source, target) => fs.copyFileSync(source, path.join(dest, target));
  for (const file of ['pdf.mjs', 'pdf.worker.mjs', 'pdf.renderer.mjs']) copy(path.join(pdfRoot, 'build', file), file);
  for (const file of ['pdf_viewer.mjs', 'pdf_viewer.css']) copy(path.join(pdfRoot, 'web', file), file);
  for (const directory of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
    if (fs.existsSync(path.join(pdfRoot, directory))) fs.cpSync(path.join(pdfRoot, directory), path.join(dest, directory), { recursive: true });
  }
  fs.cpSync(path.join(pdfRoot, 'web', 'images'), path.join(dest, 'images'), { recursive: true });
  copy(path.join(docxRoot, 'dist', 'docx-preview.min.js'), 'docx-preview.min.js');
  copy(path.join(purifyRoot, 'dist', 'purify.min.js'), 'purify.min.js');
  copy(path.join(zipRoot, 'dist', 'jszip.min.js'), 'jszip.min.js');
  for (const [name, directory] of [['pdfjs', pdfRoot], ['docx', docxRoot], ['dompurify', purifyRoot], ['jszip', zipRoot]]) {
    const license = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENSE.MIT'].find((file) => fs.existsSync(path.join(directory, file)));
    if (license) copy(path.join(directory, license), name + '-LICENSE.txt');
  }
  fs.writeFileSync(marker, versions);
};

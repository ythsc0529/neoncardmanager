// Independent static project. Only these runtime files can enter Hosting.
const fs = require('node:fs'), path = require('node:path');
const output = path.resolve(__dirname, 'dist');
if (path.dirname(output) !== __dirname || path.basename(output) !== 'dist') throw new Error('Invalid build output');
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
for (const name of ['index.html','admin.css','config.js','store.js','admin.js']) fs.copyFileSync(path.join(__dirname,name), path.join(output,name));
console.log('Built independent admin static website (5 runtime files).');

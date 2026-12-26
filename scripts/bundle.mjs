import { readFile } from 'node:fs/promises';
import { rollup } from 'rollup';

const entry = 'dist/widget.js';
const bundle = await rollup({
  input: entry,
  plugins: [
    {
      name: 'shadow-styles',
      resolveId(id) {
        return id === './widget.css' ? id : null;
      },
      async load(id) {
        if (id !== './widget.css') return null;
        const css = await readFile('src/widget.css', 'utf8');
        return `export default ${JSON.stringify(css)}`;
      },
    },
  ],
});
await bundle.write({ file: entry, format: 'iife' });
await bundle.close();

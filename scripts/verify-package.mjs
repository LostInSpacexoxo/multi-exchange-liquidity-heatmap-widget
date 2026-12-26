import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = await mkdtemp(join(tmpdir(), 'heatmap-pack-'));
const run = (cmd, args, cwd = dir) => execFileSync(cmd, args, { cwd, encoding: 'utf8' });
try {
  const [pack] = JSON.parse(
    run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', dir], process.cwd()),
  );
  const required = [
    'package.json',
    'README.md',
    'LICENSE',
    'demo/index.html',
    'dist/cli.js',
    ...['analytics', 'index', 'demo', 'snapshot', 'server', 'widget'].flatMap((name) => [
      `dist/${name}.js`,
      `dist/${name}.d.ts`,
    ]),
  ];
  assert.deepEqual(pack.files.map((f) => f.path).sort(), required.sort());
  const contents = run('tar', ['-xOzf', pack.filename]);
  assert.ok(!contents.includes(process.cwd()), 'Local build path in archive');
  const unsafe = [
    /\/(?:workspace|home|Users|tmp)\//,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    /(?:api[_-]?key|secret|password|passphrase|access[_-]?token|authorization|_authToken)["']?\s*[:=]\s*["']?[^\s"']+/i,
    /(?:gh[pousr]_|github_pat_|npm_)[\w-]{25,}/,
  ];
  for (const pattern of unsafe)
    assert.ok(!pattern.test(contents), 'Local path or possible credential in archive');
  await writeFile(join(dir, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', `./${pack.filename}`]);
  const cli = join(dir, 'node_modules', '.bin', 'liquidity-heatmap');
  assert.match(run(cli, ['--help']), /snapshot[\s\S]*serve/);
  const demo = JSON.parse(run(cli, ['snapshot', '--demo', '--json']));
  assert.equal(demo.books.length, 10);
  run(process.execPath, [
    '--input-type=module',
    '-e',
    `
    import assert from 'node:assert/strict';
    import {fetchSnapshot, createHeatmapServer, demoSnapshot} from '${pack.name}';
    import {analyze} from '${pack.name}/analytics';
    assert.equal(typeof fetchSnapshot,'function');
    assert.equal(typeof createHeatmapServer,'function');
    assert.ok(analyze(demoSnapshot().books).walls.length);
  `,
  ]);
  console.log(
    `${pack.filename}: checked ${required.length} files, installed CLI and ESM imports passed`,
  );
} finally {
  await rm(dir, { recursive: true, force: true });
}

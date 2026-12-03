/**
 * 无头仿真构建/运行器（避免 tsx 在受限环境下 spawn esbuild service 失败）。
 * 1) tsc 编译 src 与 scripts 到 .sim-build（CommonJS）
 * 2) 写入 package.json type=commonjs，复制 JSON 配置
 * 3) 直接 node 运行
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const simOut = resolve(root, '.sim-build');
const tsc = resolve(root, 'node_modules', 'typescript', 'bin', 'tsc');

execFileSync(process.execPath, [tsc, '-p', 'tsconfig.sim.json'], {
  cwd: root,
  stdio: 'inherit',
});

mkdirSync(resolve(simOut, 'src', 'config'), { recursive: true });
mkdirSync(resolve(simOut, 'scripts'), { recursive: true });
writeFileSync(resolve(simOut, 'package.json'), '{"type":"commonjs"}\n', 'utf8');
for (const file of ['level1_config.json', 'assets_manifest.json', 'tuning_params_v0_2.json']) {
  const from = resolve(root, 'src', 'config', file);
  const to = resolve(simOut, 'src', 'config', file);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}

const target = process.argv[2] ?? 'simulate';
const extra = process.argv.slice(3);
execFileSync(process.execPath, [resolve(simOut, 'scripts', `${target}.js`), ...extra], {
  cwd: root,
  stdio: 'inherit',
});

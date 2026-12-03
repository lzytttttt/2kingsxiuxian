/**
 * 跨平台构建入口：将 esbuild 临时目录固定到仓库内 .tmp，
 * 规避部分 Windows 环境对系统 Temp 中临时文件的删除限制（EPERM/Access denied）。
 * 命令链与 `tsc --noEmit && vite build` 完全一致。
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const tmp = resolve(root, '.tmp');
mkdirSync(tmp, { recursive: true });
const env = { ...process.env, TEMP: tmp, TMP: tmp, TMPDIR: tmp };

execFileSync(process.execPath, [resolve(root, 'node_modules', 'typescript', 'bin', 'tsc'), '--noEmit'], {
  cwd: root,
  stdio: 'inherit',
  env,
});
execFileSync(process.execPath, [resolve(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], {
  cwd: root,
  stdio: 'inherit',
  env,
});

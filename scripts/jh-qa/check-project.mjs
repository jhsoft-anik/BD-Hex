#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const required = [
  'AGENTS.md',
  'docs/ART_DIRECTION.md',
  'docs/GRAPHICS_STANDARDS.md',
  'docs/MOBILE_BUDGETS.md',
  'docs/QUALITY_GATES.md',
  '.opencode/skills/jh-game-director/SKILL.md',
  '.opencode/skills/jh-realistic-graphics/SKILL.md',
  '.opencode/skills/jh-asset-pipeline/SKILL.md',
  '.opencode/skills/jh-environment-art/SKILL.md',
  '.opencode/skills/jh-gameplay-mobile/SKILL.md',
  '.opencode/skills/jh-mobile-performance/SKILL.md',
  '.opencode/skills/jh-game-qa/SKILL.md',
];
let failed = false;
for (const item of required) {
  const ok = fs.existsSync(path.join(root, item));
  console.log(`${ok ? 'PASS' : 'FAIL'} ${item}`);
  if (!ok) failed = true;
}
const pkgPath = path.join(root, 'package.json');
if (fs.existsSync(pkgPath)) {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const name of ['three', 'typescript', 'vite']) {
      const ok = Boolean(deps[name]);
      console.log(`${ok ? 'PASS' : 'WARN'} dependency ${name}${ok ? '' : ' not declared'}`);
    }
    for (const name of ['build', 'typecheck', 'test']) {
      console.log(`${pkg.scripts?.[name] ? 'PASS' : 'WARN'} npm script ${name}${pkg.scripts?.[name] ? '' : ' not configured'}`);
    }
  } catch {
    console.log('FAIL package.json is invalid JSON');
    failed = true;
  }
} else {
  console.log('WARN package.json not found; this pack may be installed before game scaffolding');
}
console.log(failed ? 'STRUCTURE CHECK FAILED' : 'STRUCTURE CHECK COMPLETE');
process.exitCode = failed ? 1 : 0;

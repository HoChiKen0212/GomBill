#!/usr/bin/env node
/**
 * Kiểm tra quy tắc phụ thuộc (BE-04 mục 1) — không cần thư viện ngoài:
 *  1. backend/apps/* không import lẫn nhau
 *  2. packages/domain-core không import gì ngoài file nội bộ
 *  3. Chỉ infrastructure/ (và events/, nơi consumer chạy transaction) của mỗi service được chạm Firestore/Pub/Sub SDK
 *     — application/ được dùng kiểu Timestamp/Transaction
 *  4. frontend/ chỉ được import @gombill/domain-core và @gombill/contracts
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const errors = [];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (['node_modules', 'dist', 'lib', '.expo', '.turbo'].includes(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|mts)$/.test(name) && !name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

const importsOf = (file) =>
  [...readFileSync(file, 'utf8').matchAll(/(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)].map(
    (m) => m[1] ?? m[2],
  );

const apps = readdirSync(join(root, 'backend/apps'));

for (const app of apps) {
  for (const file of walk(join(root, 'backend/apps', app))) {
    const rel = relative(root, file).split(sep).join('/');
    for (const spec of importsOf(file)) {
      for (const other of apps) {
        if (other !== app && (spec.includes(`apps/${other}`) || spec === `@gombill/${other}`)) {
          errors.push(`${rel}: không được import service khác (${spec})`);
        }
      }
      if (/^@google-cloud\/pubsub/.test(spec) && app !== 'outbox-relay') {
        errors.push(`${rel}: chỉ outbox-relay được dùng Pub/Sub SDK trực tiếp (${spec})`);
      }
      const layer = rel.split('/')[4];
      if (/^firebase-admin\/firestore$/.test(spec) && layer === 'api') {
        errors.push(`${rel}: tầng api/ không được chạm Firestore SDK`);
      }
      if (/^firebase-admin\/firestore$/.test(spec) && layer === 'domain' && !/import\s+type|type\s+Timestamp/.test(readFileSync(file, 'utf8'))) {
        errors.push(`${rel}: tầng domain/ chỉ được import kiểu (type) từ Firestore`);
      }
    }
  }
}

for (const file of walk(join(root, 'backend/packages/domain-core/src'))) {
  for (const spec of importsOf(file)) {
    if (!spec.startsWith('./')) errors.push(`${relative(root, file)}: domain-core chỉ được import file nội bộ (${spec})`);
  }
}

for (const file of walk(join(root, 'frontend'))) {
  for (const spec of importsOf(file)) {
    if (spec.startsWith('@gombill/') && !['@gombill/domain-core', '@gombill/contracts'].includes(spec)) {
      errors.push(`${relative(root, file)}: frontend chỉ được import @gombill/domain-core và @gombill/contracts (${spec})`);
    }
    if (spec.includes('backend/')) errors.push(`${relative(root, file)}: frontend không import trực tiếp từ backend/ (${spec})`);
  }
}

if (errors.length) {
  console.error(`✗ ${errors.length} vi phạm quy tắc phụ thuộc:\n` + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}
console.log('✓ Quy tắc phụ thuộc OK');

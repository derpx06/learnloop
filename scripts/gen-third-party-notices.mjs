// Writes the licenses of every production dependency to a Markdown file.
// Usage: node scripts/gen-third-party-notices.mjs <output.md>
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const out = process.argv[2] ?? 'THIRD_PARTY_NOTICES.md';
const raw = execSync('pnpm licenses list --prod --json', { maxBuffer: 256 * 1024 * 1024 }).toString();
const byLicense = JSON.parse(raw); // { "MIT": [{ name, versions, homepage, ... }], ... }

const lines = [
  '# Third-party notices',
  '',
  'LearnLoop includes the open-source software below. Each package keeps its own license.',
  'The starting point for slide generation is OpenMAIC by THU-MAIC (MIT License).',
  '',
];
for (const license of Object.keys(byLicense).sort()) {
  lines.push(`## ${license}`, '');
  for (const pkg of byLicense[license].sort((a, b) => a.name.localeCompare(b.name))) {
    lines.push(`- ${pkg.name} ${pkg.versions?.join(', ') ?? ''}${pkg.homepage ? ` - ${pkg.homepage}` : ''}`);
  }
  lines.push('');
}
writeFileSync(out, lines.join('\n'));
console.log(`wrote ${out} (${Object.values(byLicense).flat().length} packages)`);

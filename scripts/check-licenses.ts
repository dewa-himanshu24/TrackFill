/**
 * License policy check (PROMPT.md §0.1: permissive licenses only, no GPL/AGPL).
 *
 * Production dependencies (code that ships to users or runs on our servers) must use
 * a license on PRODUCTION_ALLOWED. Development-only tools may also use DEV_ONLY_ALLOWED:
 * build tools and data files whose licenses do not reach our shipped code.
 * Every exception is listed in docs/architecture/tech-stack.md.
 *
 * Run with `pnpm check:licenses`.
 */
import { execFileSync } from 'node:child_process';

const PRODUCTION_ALLOWED = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  '0BSD',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'Unlicense',
]);

const DEV_ONLY_ALLOWED = new Set([
  // lightningcss: CSS compiler used by Tailwind at build time; its output is not MPL code.
  'MPL-2.0',
  // argparse: command-line parsing inside lint tooling.
  'Python-2.0',
  // caniuse-lite: browser-support data used by build tools.
  'CC-BY-4.0',
]);

interface LicensedPackage {
  readonly name: string;
  readonly versions: readonly string[];
}

type LicenseReport = Readonly<Record<string, readonly LicensedPackage[]>>;

function readReport(production: boolean): LicenseReport {
  const args = ['licenses', 'list', '--json', '--recursive', ...(production ? ['--prod'] : [])];
  return JSON.parse(execFileSync('pnpm', args, { encoding: 'utf8' })) as LicenseReport;
}

function findViolations(report: LicenseReport, allowed: ReadonlySet<string>): string[] {
  return Object.entries(report).flatMap(([license, packages]) =>
    allowed.has(license)
      ? []
      : packages.map((pkg) => `${pkg.name}@${pkg.versions.join(',')} (${license})`),
  );
}

const productionViolations = findViolations(readReport(true), PRODUCTION_ALLOWED);
const devViolations = findViolations(
  readReport(false),
  new Set([...PRODUCTION_ALLOWED, ...DEV_ONLY_ALLOWED]),
);
const violations = [...new Set([...productionViolations, ...devViolations])];

if (violations.length > 0) {
  process.stderr.write(
    `License policy violations:\n${violations.map((v) => `  - ${v}`).join('\n')}\n`,
  );
  process.exit(1);
}
process.stdout.write('All dependency licenses are allowed.\n');

import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../../../scripts/check-changelog.mjs', import.meta.url));

interface Run {
  code: number;
  stdout: string;
  stderr: string;
}

const dirs: string[] = [];

afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

/** Runs the check on `changelog` and a package file of `version`, in a separate Node process. */
async function check(changelog: string, version = '1.0.0'): Promise<Run> {
  const dir = await mkdtemp(join(tmpdir(), 'wwd-changelog-'));
  dirs.push(dir);
  const changelogPath = join(dir, 'CHANGELOG.md');
  const packagePath = join(dir, 'package.json');
  await writeFile(changelogPath, changelog);
  await writeFile(packagePath, JSON.stringify({ name: '@wwd/web', version }));
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [SCRIPT, '--changelog', changelogPath, '--package', packagePath],
      { timeout: 10_000 },
      (error, stdout, stderr) => {
        const code = error === null ? 0 : typeof error.code === 'number' ? error.code : -1;
        resolve({ code, stdout, stderr });
      },
    );
  });
}

const changelog = (...sections: string[]): string =>
  ['# Changelog', '', 'Notes.', '', ...sections].join('\n');

describe('the changelog check', () => {
  it('passes when the first released section is the app version with a valid date', async () => {
    const run = await check(
      changelog('## [Unreleased]', '', '## [1.0.0] - 2026-11-30', '', '### Added', '- Things.'),
    );
    expect(run.code).toBe(0);
    expect(run.stdout).toContain('1.0.0');
  });

  it('passes with entries under Unreleased and older releases below', async () => {
    const run = await check(
      changelog(
        '## [Unreleased]',
        '### Fixed',
        '- A thing.',
        '## [1.1.0] - 2027-01-02',
        '## [1.0.0] - 2026-11-30',
      ),
      '1.1.0',
    );
    expect(run.code).toBe(0);
  });

  it('reads a changelog with Windows line endings', async () => {
    const run = await check(
      changelog('## [Unreleased]', '', '## [1.0.0] - 2026-11-30').replace(/\n/g, '\r\n'),
    );
    expect(run.code).toBe(0);
  });

  it('fails when the latest version is not the app version', async () => {
    const run = await check(
      changelog('## [Unreleased]', '', '## [0.9.0] - 2026-11-30', '## [1.0.0] - 2026-11-01'),
    );
    expect(run.code).toBe(1);
    expect(run.stderr).toMatch(/latest version is 0\.9\.0, but the app's version is 1\.0\.0/);
  });

  it('fails when the Unreleased section is missing', async () => {
    const run = await check(changelog('## [1.0.0] - 2026-11-30'));
    expect(run.code).toBe(1);
    expect(run.stderr).toContain('no "## [Unreleased]" section');
  });

  it('fails when a release comes before the Unreleased section', async () => {
    const run = await check(
      changelog('## [1.1.0] - 2027-01-02', '## [Unreleased]', '', '## [1.0.0] - 2026-11-30'),
    );
    expect(run.code).toBe(1);
    expect(run.stderr).toContain('"## [Unreleased]" must be the changelog\'s first section');
  });

  it('fails when nothing is released yet', async () => {
    const run = await check(changelog('## [Unreleased]', '- Soon.'));
    expect(run.code).toBe(1);
    expect(run.stderr).toContain('no released section');
  });

  for (const heading of [
    '## [1.0.0] - 30-11-2026',
    '## [1.0.0] - 2026-11',
    '## [1.0.0]',
    '## [1.0] - 2026-11-30',
  ]) {
    it(`fails on a malformed heading: ${heading}`, async () => {
      const run = await check(changelog('## [Unreleased]', '', heading));
      expect(run.code).toBe(1);
      expect(run.stderr).toContain('is not "## [x.y.z] - YYYY-MM-DD"');
    });
  }

  it('fails on a date that does not exist', async () => {
    const run = await check(changelog('## [Unreleased]', '', '## [1.0.0] - 2026-02-30'));
    expect(run.code).toBe(1);
    expect(run.stderr).toContain('invalid date, 2026-02-30');
  });

  it('passes on the repository changelog and app version', async () => {
    const run = await new Promise<Run>((resolve) => {
      execFile(process.execPath, [SCRIPT], { timeout: 10_000 }, (error, stdout, stderr) => {
        const code = error === null ? 0 : typeof error.code === 'number' ? error.code : -1;
        resolve({ code, stdout, stderr });
      });
    });
    expect(run.stderr).toBe('');
    expect(run.code).toBe(0);
  });
});

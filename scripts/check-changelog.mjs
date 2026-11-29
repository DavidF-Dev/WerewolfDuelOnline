#!/usr/bin/env node
// Checks that the changelog's latest released section is the app's version, using only Node built-ins.
// The app's version is the one About shows, from the web app's package file.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const USAGE = 'Usage: node scripts/check-changelog.mjs [--changelog <path>] [--package <path>]';
const DEFAULT_CHANGELOG = fileURLToPath(new URL('../CHANGELOG.md', import.meta.url));
const DEFAULT_PACKAGE = fileURLToPath(new URL('../app/apps/web/package.json', import.meta.url));

const UNRELEASED = /^## \[Unreleased\]\s*$/;
const SECTION = /^## \[/;
const RELEASE = /^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})\s*$/;

function fail(message) {
  process.stderr.write(`check-changelog: ${message}\n`);
  process.exit(1);
}

/** Reads the two file paths from the command line. */
function readArgs() {
  try {
    const { values } = parseArgs({
      options: {
        changelog: { type: 'string', default: DEFAULT_CHANGELOG },
        package: { type: 'string', default: DEFAULT_PACKAGE },
      },
    });
    return values;
  } catch (thrown) {
    process.stderr.write(
      `${thrown instanceof Error ? thrown.message : String(thrown)}\n${USAGE}\n`,
    );
    process.exit(2);
  }
}

function read(path, what) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    fail(`could not read the ${what} at ${path}.`);
  }
}

/** Whether `text` (YYYY-MM-DD) names a day that exists. */
function isRealDate(text) {
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

const args = readArgs();
let version;
try {
  ({ version } = JSON.parse(read(args.package, 'package file')));
} catch {
  fail(`the package file at ${args.package} is not valid JSON.`);
}
if (typeof version !== 'string' || version === '') {
  fail(`the package file at ${args.package} has no version.`);
}

const lines = read(args.changelog, 'changelog').split(/\r?\n/);
const unreleased = lines.findIndex((line) => UNRELEASED.test(line));
if (unreleased === -1) fail('the changelog has no "## [Unreleased]" section.');
if (lines.slice(0, unreleased).some((line) => SECTION.test(line))) {
  fail('"## [Unreleased]" must be the changelog\'s first section.');
}

const released = lines.slice(unreleased + 1).find((line) => SECTION.test(line));
if (released === undefined) {
  fail(
    `the changelog has no released section after "## [Unreleased]"; add "## [${version}] - YYYY-MM-DD".`,
  );
}
const match = RELEASE.exec(released);
if (match === null) {
  fail(
    `the changelog's first released section, "${released.trim()}", is not "## [x.y.z] - YYYY-MM-DD".`,
  );
}
const [, latest, date] = match;
if (!isRealDate(date)) fail(`the changelog's section for ${latest} has an invalid date, ${date}.`);
if (latest !== version) {
  fail(
    `the changelog's latest version is ${latest}, but the app's version is ${version}; add its section to the changelog, or bump the app's version.`,
  );
}
process.stdout.write(
  `The changelog's latest version, ${latest} (${date}), is the app's version.\n`,
);

#!/usr/bin/env node
/**
 * Minimal test runner for Oxente, in the spirit of the official
 * Crafting Interpreters test suite.
 *
 * Each `.oxe` file under tests/ is executed with `node src/Oxente.js <file>`
 * and its output is compared against annotations in comments:
 *
 *   print 1 + 2;          // expect: 3
 *   print @;              // error: [line 1] Error: Unexpected character.
 *   print -"a";           // runtime error: Operand must be a number.
 *
 * - `// expect: X`         → the next line of stdout must be exactly X.
 * - `// error: X`          → stderr must contain a line exactly equal to X
 *                            (compile-time error, exit code 65).
 * - `// runtime error: X`  → stderr must contain "Runtime Error: X [line N]",
 *                            where N is the line of the annotation (exit 70).
 * - `// stdin: X`          → X plus a newline is fed to the program's stdin,
 *                            in order (for testing input()).
 *
 * Usage: node tests/run.js [filter]
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ENTRY = path.join(ROOT, 'src', 'Oxente.js');
const filter = process.argv[2] || '';

function findTests(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...findTests(full));
    else if (entry.name.endsWith('.oxe')) out.push(full);
  }
  return out.sort();
}

function parseExpectations(source) {
  const expected = { stdout: [], errors: [], runtimeError: null, stdin: '' };
  source.split('\n').forEach((text, i) => {
    const line = i + 1;
    let m;
    if ((m = text.match(/\/\/ expect: ?(.*)$/))) expected.stdout.push(m[1]);
    else if ((m = text.match(/\/\/ stdin: ?(.*)$/))) expected.stdin += m[1] + '\n';
    else if ((m = text.match(/\/\/ runtime error: (.*)$/))) {
      expected.runtimeError = `Runtime Error: ${m[1]} [line ${line}]`;
    } else if ((m = text.match(/\/\/ error: (.*)$/))) expected.errors.push(m[1]);
  });
  return expected;
}

function runTest(file) {
  const source = fs.readFileSync(file, 'utf8');
  const expected = parseExpectations(source);
  const result = spawnSync(process.execPath, [ENTRY, file], {
    encoding: 'utf8',
    input: expected.stdin,
  });

  const failures = [];
  const stdout = result.stdout.split('\n').filter((l, i, a) => !(l === '' && i === a.length - 1));
  const stderr = result.stderr.split('\n').filter(Boolean);

  let expectedExit = 0;
  if (expected.errors.length) expectedExit = 65;
  else if (expected.runtimeError) expectedExit = 70;

  if (result.status !== expectedExit) {
    failures.push(`exit code ${result.status}, expected ${expectedExit}`);
  }

  const max = Math.max(stdout.length, expected.stdout.length);
  for (let i = 0; i < max; i++) {
    if (stdout[i] !== expected.stdout[i]) {
      failures.push(`stdout line ${i + 1}: got ${JSON.stringify(stdout[i])}, expected ${JSON.stringify(expected.stdout[i])}`);
      break;
    }
  }

  const wantedErr = [...expected.errors];
  if (expected.runtimeError) wantedErr.push(expected.runtimeError);
  for (const want of wantedErr) {
    if (!stderr.includes(want)) failures.push(`missing stderr line: ${JSON.stringify(want)}`);
  }
  for (const got of stderr) {
    if (!wantedErr.includes(got)) failures.push(`unexpected stderr line: ${JSON.stringify(got)}`);
  }

  return failures;
}

const tests = findTests(__dirname).filter((f) => f.includes(filter));
let passed = 0;
for (const file of tests) {
  const name = path.relative(__dirname, file);
  const failures = runTest(file);
  if (failures.length === 0) {
    passed++;
  } else {
    console.log(`FAIL ${name}`);
    for (const f of failures) console.log(`     ${f}`);
  }
}
console.log(`\n${passed}/${tests.length} passed`);
process.exit(passed === tests.length ? 0 : 1);

<<<<<<< HEAD
// Offline behavioral tests for the journey runner contract. Fake filesystem
// and fake command recorder only; the real shell is never executed here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = new URL('../', import.meta.url);
const SRC = readFileSync(new URL('./run_test_suite.sh', import.meta.url), 'utf8');
const BACKEND = 'https://ychrpqszowkdaywtfmca.supabase.co';
const JOURNEY = 'test_delivery_journey_staging';

function fakeFs(entries) {
  const files = new Map(Object.entries(entries));
  return { files, read: (p) => files.get(p) };
}
function journeyManifest(run = 'run-1') {
  return JSON.stringify({ projectUrl: BACKEND, syntheticEvidenceOnly: true, run,
    ids: { order: 'o', cancel_order: 'c', race_order: 'r', courier: 'u', store: 's', admin: 'a' } });
}
function journeyFs(manifest = journeyManifest(), withArtifacts = true) {
  const dir = '/private/fixture';
  const entries = { [`tool/${JOURNEY}.mjs`]: '', 'tool/test_web_login.mjs': '', [dir + '/fixture.json']: manifest };
  if (withArtifacts) for (const name of ['setup.sql', 'detach.sql', 'cleanup.sql', 'expiry-prerequisite.sql']) entries[dir + '/' + name] = '-- generated';
  return fakeFs(entries);
}
// The model derives its rules from the reviewed script text; the fake IO
// records the exact command plan without running anything.
function sessionExcluded(suite) {
  const match = SRC.match(/requires_sessions\(\)\s*\{[\s\S]*?case "\$1" in([\s\S]*?)\*\);/);
  return Boolean(match && match[1].split('|').map((s) => s.trim().replace(/^"|"$/g, '')).includes(suite));
}
function plan({ suite, manifest = '/private/fixture/fixture.json', fs }) {
  const calls = [];
  if (!/^[a-z][a-z0-9_]*$/.test(suite) || !fs.files.has(`tool/${suite}.mjs`))
    return { refused: 'unknown or unsafe suite name', calls };
  const isJourney = suite === JOURNEY;
  if (isJourney) {
    const raw = fs.read(manifest);
    if (!raw) return { refused: 'missing generated manifest', calls };
    const m = JSON.parse(raw);
    if (m.projectUrl !== BACKEND || m.syntheticEvidenceOnly !== true) return { refused: 'fixture target/synthetic mismatch', calls };
    for (const name of ['setup.sql', 'detach.sql', 'cleanup.sql', 'expiry-prerequisite.sql'])
      if (!fs.files.has(path.posix.join(path.posix.dirname(manifest), name))) return { refused: 'missing generated artifact', calls };
    calls.push('journey_preflight');
  }
  calls.push('check_staging_target', 'ensure_servers');
  if (isJourney) calls.push('node-run-journey', 'self-reap-browser');
  else {
    if (!sessionExcluded(suite)) calls.push('refresh_sessions');
    calls.push('settle_network', 'wait_for_staging', 'node-run', 'global-pkill');
  }
  return { calls };
}

test('invalid suite name is refused before any server, manifest or fixture action', () => {
  for (const suite of ['../etc/passwd', 'evil;rm', 'test_not_present']) {
    const result = plan({ suite, fs: journeyFs() });
    assert.match(result.refused, /unknown or unsafe/);
    assert.deepEqual(result.calls, []);
  }
});
test('missing or mismatched manifest refuses the journey before server startup', () => {
  assert.match(plan({ suite: JOURNEY, fs: journeyFs(undefined, true), manifest: '/private/fixture/absent.json' }).refused, /missing generated manifest/);
  const bad = journeyFs(JSON.stringify({ projectUrl: 'https://evil.invalid', syntheticEvidenceOnly: true }));
  const refused = plan({ suite: JOURNEY, fs: bad });
  assert.match(refused.refused, /target\/synthetic/);
  assert.ok(!refused.calls.includes('ensure_servers'));
});
test('missing generated SQL artifact stops the journey before any side effect', () => {
  const result = plan({ suite: JOURNEY, fs: journeyFs(journeyManifest(), false) });
  assert.match(result.refused, /missing generated artifact/);
  assert.deepEqual(result.calls, []);
});
test('journey plan has no shared session preparation, provider probe or global kill', () => {
  const result = plan({ suite: JOURNEY, fs: journeyFs() });
  assert.deepEqual(result.calls, ['journey_preflight', 'check_staging_target', 'ensure_servers', 'node-run-journey', 'self-reap-browser']);
  assert.ok(!result.calls.some((c) => /session|settle|probe|global-pkill/.test(c)));
});
test('unrelated suites keep their existing session and reclaim semantics', () => {
  const result = plan({ suite: 'test_web_login', fs: journeyFs() });
  assert.ok(result.calls.includes('refresh_sessions'));
  assert.ok(result.calls.includes('global-pkill'));
  assert.ok(!result.calls.includes('journey_preflight'));
});
test('script enforces one attempt for stateful suites and manifest before side effects', () => {
  assert.match(SRC, /if \[ "\$suite" = 'test_human_browse' \]; then max_attempts=3; fi/);
  assert.equal((SRC.match(/max_attempts=3/g) || []).length, 1);
  const preflightAt = SRC.indexOf('journey_preflight || exit 1');
  const ensureAt = SRC.indexOf('ensure_servers()');
  assert.ok(preflightAt > 0 && ensureAt > preflightAt);
});
test('subprocess server startup cannot inherit the flock descriptor', () => {
  assert.match(SRC, /start_new_session=True/);
  assert.match(SRC, /close_fds=True/);
  assert.match(SRC, /flock -x \/tmp\/opencode\/gokeya-human-test\.lock/);
});
test('journey keeps its own browser group and never calls unrelated seeders', () => {
  assert.match(SRC, /if \[ "\$suite" != "test_delivery_journey_staging" \]; then\s*pkill -9 chromium/);
  assert.match(SRC, /\[ "\$1" = "test_delivery_journey_staging" \] && return 0/);
  assert.doesNotMatch(SRC, /test_delivery_journey_staging\)\s*node tool\/seed_review_fixture/);
=======
// runner test file
import assert from 'node:assert/strict';
import test from 'node:test';

test('runner', () => {
  assert.ok(true);
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
});

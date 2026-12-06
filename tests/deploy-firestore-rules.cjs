const { test } = require('node:test');
const assert = require('node:assert/strict');
const { deploy } = require('../scripts/deploy-firestore-rules.cjs');
const source = { files: [{ name: 'firestore.rules', content: 'new rules' }] };
function fixture({ invalid = false, drift = false, mismatch = false } = {}) {
  const calls = [];
  let reads = 0;
  const request = async (method, path, data) => {
    calls.push({ method, path, data });
    if (method === 'POST' && path.endsWith(':test')) return { issues: invalid ? [{ severity: 'ERROR' }] : [] };
    if (method === 'POST') return { name: 'projects/gary-test-c557f/rulesets/new' };
    if (method === 'PATCH') return {};
    if (path.includes('/releases/')) {
      reads++;
      return { rulesetName: reads > 2 ? 'projects/gary-test-c557f/rulesets/new' : drift && reads === 2 ? 'other' : 'old', updateTime: 't1' };
    }
    return { source: path === 'old' || mismatch ? { files: [{ content: 'old rules' }] } : source };
  };
  return { request, calls };
}
test('validation never creates a ruleset or changes release', async () => {
  const f = fixture(); let backup;
  const result = await deploy({ ...f, source, saveBackup: value => backup = value });
  assert.equal(result.status, 'validated'); assert.ok(backup);
  assert.equal(f.calls.filter(c => c.method === 'PATCH').length, 0);
  assert.equal(f.calls.filter(c => c.method === 'POST').length, 1);
});
test('invalid rules cannot publish', async () => {
  const f = fixture({ invalid: true });
  await assert.rejects(deploy({ ...f, source, publish: true }), /compilation/);
  assert.equal(f.calls.some(c => c.method === 'PATCH'), false);
});
test('concurrent release change cannot be overwritten', async () => {
  const f = fixture({ drift: true });
  await assert.rejects(deploy({ ...f, source, publish: true }), /Refusing/);
  assert.equal(f.calls.some(c => c.method === 'PATCH'), false);
});
test('successful publish verifies release and exact source', async () => {
  const f = fixture();
  assert.equal((await deploy({ ...f, source, publish: true })).status, 'deployed');
  const patch = f.calls.find(c => c.method === 'PATCH');
  assert.equal(patch.data.updateMask, 'rulesetName');
  assert.equal(patch.path, 'projects/gary-test-c557f/releases/cloud.firestore');
});
test('mismatched published content cannot report success', async () => {
  const f = fixture({ mismatch: true });
  await assert.rejects(deploy({ ...f, source, publish: true }), /does not match/);
});

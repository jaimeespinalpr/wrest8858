'use strict';
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { GoogleAuth } = require('google-auth-library');
const PROJECT = 'gary-test-c557f';
const RELEASE = `projects/${PROJECT}/releases/cloud.firestore`;
const digest = text => createHash('sha256').update(text).digest('hex');

async function deploy({ request, source, publish = false, saveBackup = () => {} }) {
  const before = await request('GET', RELEASE);
  const previous = await request('GET', before.rulesetName);
  saveBackup({ release: before, ruleset: previous });
  const validation = await request('POST', `projects/${PROJECT}:test`, { source });
  if ((validation.issues || []).some(issue => issue.severity === 'ERROR')) {
    throw new Error('Firebase rejected the rules during compilation. No release changed.');
  }
  const hash = digest(source.files[0].content);
  if (!publish) return { status: 'validated', sha256: hash, previousRuleset: before.rulesetName };
  if (previous.source.files.length === 1 && previous.source.files[0].content === source.files[0].content) {
    return { status: 'already-current', sha256: hash, ruleset: before.rulesetName };
  }
  const created = await request('POST', `projects/${PROJECT}/rulesets`, { source });
  const current = await request('GET', RELEASE);
  if (current.rulesetName !== before.rulesetName || current.updateTime !== before.updateTime) {
    throw new Error('Published rules changed during review. Refusing to overwrite them.');
  }
  await request('PATCH', RELEASE, {
    release: { name: RELEASE, rulesetName: created.name }, updateMask: 'rulesetName'
  });
  const released = await request('GET', RELEASE);
  if (released.rulesetName !== created.name) throw new Error('Release verification failed.');
  const verified = await request('GET', released.rulesetName);
  if (verified.source.files[0].content !== source.files[0].content) throw new Error('Published content does not match.');
  return { status: 'deployed', sha256: hash, previousRuleset: before.rulesetName, ruleset: released.rulesetName };
}

if (require.main === module) {
  (async () => {
    const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'], projectId: PROJECT });
    const client = await auth.getClient();
    const request = async (method, path, data) => {
      const response = await client.request({ url: `https://firebaserules.googleapis.com/v1/${path}`, method, data,
        headers: { 'x-goog-user-project': PROJECT } });
      return response.data;
    };
    const result = await deploy({ request,
      source: { files: [{ name: 'firestore.rules', content: fs.readFileSync('firestore.rules', 'utf8') }] },
      publish: process.argv.includes('--publish'),
      saveBackup: backup => {
        fs.mkdirSync('rules-deploy-backup', { recursive: true });
        fs.writeFileSync('rules-deploy-backup/previous.json', JSON.stringify(backup, null, 2), { mode: 0o600 });
      }
    });
    console.log(JSON.stringify(result));
  })().catch(error => {
    // Do not log request objects: they can contain authentication headers.
    console.error('Rules deployment failed:', error.response?.data?.error?.message || error.message);
    process.exitCode = 1;
  });
}
module.exports = { deploy };

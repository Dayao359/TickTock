import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export async function checkServices(origin, email, password, label, create) {
  async function api(path, body, token) {
    const response = await fetch(origin + '/api/v1/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
      redirect: 'error',
    });
    assert.equal(response.status, 200, 'Unexpected HTTP status from ' + path);
    return (await response.json()).data;
  }
  assert.equal((await api('ready')).status, 'ready');
  const admin = await api('admin/auth/login', { email, password });
  assert.equal(admin.admin.role, 'SUPER');
  const user = await api('auth/login', { account: email, password });
  assert.equal(user.user.id, 'admin:' + admin.admin.id);
  if (create) await api('groups', { label, color: '#336699' }, user.accessToken);
  const groups = await api('groups', null, user.accessToken);
  assert.equal(groups.filter((group) => group.label === label).length, 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--inside') {
    // Only this one-off setup container can read the initial password.
    const password = readFileSync('/run/bootstrap/password', 'utf8');
    for (const path of ['/', '/console/']) {
      const r = await fetch('http://app' + path, { redirect: 'error', signal: AbortSignal.timeout(10_000) });
      assert.equal(r.status, 200);
      assert.match(r.headers.get('content-type'), /text\/html/);
    }
    await checkServices('http://app', process.env.FIRST_ADMIN_EMAIL, password, process.argv[3], process.argv[4] === 'create');
  } else {
    assert.equal(process.env.COMPOSE_PROJECT_NAME, 'ticktock-smoke', 'Use a disposable project named ticktock-smoke');
    const compose = (...args) => execFileSync('docker', ['compose', '-p', 'ticktock-smoke', ...args], { stdio: 'inherit' });
    const label = randomUUID();
    const run = (phase) => compose('run', '--rm', '-T', '--no-deps', 'setup', 'node', 'self-host/smoke.mjs', '--inside', label, phase);
    run('create');
    compose('up', '-d', '--no-build', '--force-recreate', '--wait', '--wait-timeout', '240');
    run('verify');
    console.log('Verified Web, console, both logins and data persistence across recreation.');
  }
}

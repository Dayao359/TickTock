"""Configure the TickTock realm through a fresh, interactive Keycloak admin CLI login."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import time
import urllib.request
from urllib.parse import urlsplit


def checked_url(value, *, origin=False):
    """Only use an explicitly chosen HTTPS deployment or local development server."""
    parsed = urlsplit(value)
    local_http = parsed.scheme == 'http' and parsed.hostname in ('127.0.0.1', '::1', 'localhost')
    if (not parsed.hostname or (parsed.scheme != 'https' and not local_http)
            or parsed.username is not None or parsed.password is not None
            or parsed.query or parsed.fragment or (origin and parsed.path not in ('', '/'))):
        raise SystemExit('Expected an HTTPS URL without credentials, query or fragment.')
    return value.rstrip('/')


parser = argparse.ArgumentParser()
parser.add_argument('--cli', required=True, type=Path)
parser.add_argument('--server', required=True, help='Keycloak base URL, without /realms/ticktock')
parser.add_argument('--web-origin', help='TickTock web origin, required with --desktop')
parser.add_argument('--ready-dir', type=Path)
parser.add_argument('--desktop', action='store_true', help='Also provision the native client for the desktop website')
args = parser.parse_args()
if args.desktop and not args.web_origin:
    parser.error('--desktop requires --web-origin')
server = checked_url(args.server)
if args.desktop:
    callback = checked_url(args.web_origin, origin=True) + '/api/v1/auth/uac/callback'
config = json.loads((Path(__file__).resolve().parents[1] / 'ticktock-native.json').read_text(encoding='utf-8'))
realm = 'ticktock'
print(f'Configuring realm {realm} on {server}')
account = input('UAC administrator username: ').strip()
if not account:
    raise SystemExit('Administrator sign-in cancelled')

with tempfile.TemporaryDirectory(prefix='ticktock-uac-') as temp:
    private = Path(temp)
    session = str(private / 'this-login.config')
    cli = [str(args.cli.resolve())]
    # kcadm reads the password directly from the terminal. Use a new session for this operation.
    def sign_in():
        subprocess.run(cli + ['config', 'credentials', '--config', session, '--server', server,
                              '--realm', 'master', '--user', account], check=True)

    sign_in()

    def call(verb, path, body=None, extra=()):
        cmd = cli + [verb, path, '-r', realm, '--config', session, *extra]
        if body is not None:
            request = private / 'request.json'
            request.write_text(json.dumps(body), encoding='utf-8')
            cmd += ['-f', str(request)]
        def execute():
            return subprocess.run(cmd, capture_output=True, encoding='utf-8')

        result = execute()
        if result.returncode and 'HTTP 401 Unauthorized' in result.stderr:
            # Give the CLI's token refresh window time to open. Only replay explicit
            # authentication rejections, never an ambiguous error after a mutation.
            time.sleep(6)
            result = execute()
            if result.returncode and 'HTTP 401 Unauthorized' in result.stderr:
                print('Administrator sign-in expired. Sign in again to continue.', flush=True)
                sign_in()
                result = execute()
        if result.returncode:
            raise SystemExit(f'Keycloak {verb} {path} failed: {result.stderr.strip()}')
        return json.loads(result.stdout) if result.stdout.strip() else None

    def mark(name):
        if args.ready_dir:
            (args.ready_dir / name).write_text('ok', encoding='ascii')

    fields = ['realm', 'browserFlow', 'registrationFlow', 'registrationAllowed', 'duplicateEmailsAllowed', 'verifyEmail', 'bruteForceProtected', 'attributes(*)']
    def settings():
        return call('get', 'realms/' + realm, extra=['--fields', ','.join(fields)])
    before = settings()
    if not (before['realm'] == realm and before['registrationAllowed'] and before['verifyEmail']
            and before['bruteForceProtected'] and not before.get('duplicateEmailsAllowed')
            and before['browserFlow'] == 'browser' and before['registrationFlow'] == 'registration'):
        raise SystemExit('Check the current realm authentication policy before enabling native sign-in.')
    matches = call('get', 'clients', extra=['-q', 'clientId=' + config['clientId'], '--fields', 'id,clientId,publicClient,directAccessGrantsEnabled'])
    if len(matches) != 1 or not matches[0]['publicClient'] or matches[0]['directAccessGrantsEnabled']:
        raise SystemExit('Unexpected mobile client configuration.')
    client_path = 'clients/' + matches[0]['id']
    mark('administrator-ready')
    if args.ready_dir:
        print('Authenticated. Waiting for the tested server extension...', flush=True)
        while not (args.ready_dir / 'providers-ready').exists():
            time.sleep(2)
    with urllib.request.urlopen(server + '/realms/ticktock/native-auth/metadata', timeout=15) as metadata:
        if json.load(metadata).get('protocol_version') != '1':
            raise SystemExit('Native provider is unavailable.')

    flows = {f['alias']: f for f in call('get', 'authentication/flows')}
    top, child = config['authenticationFlows']
    if top['alias'] not in flows:
        call('create', 'authentication/flows', {k:v for k,v in top.items() if k != 'authenticationExecutions'})
    for flow in (top, child):
        path = 'authentication/flows/' + flow['alias'] + '/executions'
        for expected in flow['authenticationExecutions']:
            def locate():
                rows = call('get', path)
                for row in rows:
                    if row.get('level') != 0:
                        continue
                    if expected['authenticatorFlow']:
                        if row.get('displayName') == expected['flowAlias']: return row
                    elif row.get('providerId') == expected['authenticator']: return row
                return None
            row = locate()
            if not row:
                if expected['authenticatorFlow']:
                    call('create', path + '/flow', {'alias':child['alias'], 'description':'TickTock conditional second factor','type':'basic-flow','provider':'basic-flow'})
                else:
                    call('create', path + '/execution', {'provider':expected['authenticator']})
                row = locate()
            if not row: raise SystemExit('Cannot resolve the new authentication execution.')
            if (row['requirement'], row.get('priority')) != (expected['requirement'], expected['priority']):
                call('update', path, {'id': row['id'], 'requirement': expected['requirement'],
                                      'priority': expected['priority']}, extra=['-n'])
        actual = [row for row in call('get',path) if row.get('level') == 0]
        order = [row['displayName'] if row.get('authenticationFlow') else row.get('providerId') for row in actual]
        expected_rows = flow['authenticationExecutions']
        if (order != [e.get('flowAlias', e.get('authenticator')) for e in expected_rows]
                or [(r['requirement'], r['priority']) for r in actual]
                   != [(e['requirement'], e['priority']) for e in expected_rows]):
            raise SystemExit('Flow order or requirements differ from the tested flow.')
    def apply_attributes(path, required):
        def attributes():
            return call('get', path, extra=['--fields', 'attributes(*)']).get('attributes', {})
        before_attributes = attributes()
        desired = {**before_attributes, **required}
        if before_attributes != desired:
            call('update', path, {'attributes': desired}, extra=['-n'])
        actual = attributes()
        if any(actual.get(k) != v for k, v in desired.items()):
            raise SystemExit(f'Keycloak did not retain the attributes on {path}.')

    apply_attributes(client_path, config['clientAttributes'])
    apply_attributes('realms/' + realm, config['realmAttributes'])
    if args.desktop:
        # Use a dedicated public PKCE client. The confidential web client also serves the admin console.
        templates = json.loads((Path(__file__).resolve().parents[1] / 'ticktock-realm.json').read_text(encoding='utf-8'))['clients']
        desktop = next(c.copy() for c in templates if c['clientId'] == config['clientId'])
        desktop.update(clientId='ticktock-desktop', name='TickTock Web PC', redirectUris=[callback])
        desktop['attributes'] = {**desktop['attributes'], **config['clientAttributes'], 'native-auth.code-redirect-uri': callback}
        matches = call('get', 'clients', extra=['-q', 'clientId=ticktock-desktop'])
        if not matches:
            call('create', 'clients', desktop)
        else:
            client = call('get', 'clients/' + matches[0]['id'])
            for field in ['publicClient', 'redirectUris', 'standardFlowEnabled', 'directAccessGrantsEnabled', 'implicitFlowEnabled', 'serviceAccountsEnabled']:
                if client.get(field) != desktop[field]:
                    raise SystemExit('Unexpected desktop client configuration: ' + field)
            apply_attributes('clients/' + client['id'], desktop['attributes'])
    mark('realm-configured')
    print('TickTock native authentication enabled.')

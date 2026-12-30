import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const template = readFileSync(join(import.meta.dirname, '..', 'viewer_request.js.tftpl'), 'utf8');

function loadHandler(primaryHost, password = '') {
  const code = template
    .replace('${jsonencode(primary_host)}', JSON.stringify(primaryHost))
    .replace('${jsonencode(dev_domain_password)}', JSON.stringify(password));
  return new Function(code + '\nreturn handler;')();
}

function run(handler, host, uri, raw, authorization) {
  const headers = { host: { value: host } };
  if (authorization !== undefined) headers.authorization = { value: authorization };
  const request = {
    uri,
    headers,
    querystring: {},
    rawQueryString: () => raw,
  };
  return handler({ request });
}

const handler = loadHandler('example.com');

const rewrites = [
  ['example.com', '/', undefined, '/index.html'],
  ['example.com', '/services/', undefined, '/services/index.html'],
  ['Example.COM', '/services/', undefined, '/services/index.html'],
];

const passes = [
  ['example.com', '/services/index.txt', '_rsc=x'],
  ['example.com', '/_next/static/chunks/a.js', undefined],
  ['example.com', '/.well-known/apple-app-site-association', undefined],
];

const redirects = [
  ['example.com', '/services', 'a=1', 'https://example.com/services/?a=1'],
  ['example.com', '/v1.2/foo', undefined, 'https://example.com/v1.2/foo/'],
  ['www.example.com', '/services/', 'flag', 'https://example.com/services/?flag'],
  ['www.example.com', '/services', 'a=1', 'https://example.com/services/?a=1'],
  ['d111.cloudfront.net', '/about', undefined, 'https://example.com/about/'],
  ['www.example.com', '/x', 'utm=a%20b&a=1&a=2', 'https://example.com/x/?utm=a%20b&a=1&a=2'],
  ['example.com', '/index.html', undefined, 'https://example.com/'],
  ['example.com', '/services/index.html', 'a=1', 'https://example.com/services/?a=1'],
  ['www.example.com', '/index.html', undefined, 'https://example.com/'],
  ['www.example.com', '/.well-known/apple-app-site-association', undefined, 'https://example.com/.well-known/apple-app-site-association'],
  ['example.com', '/x/.well-known/y', undefined, 'https://example.com/x/.well-known/y/'],
];

for (const [host, uri, raw, expected] of rewrites) {
  test(`${host}${uri} rewrites to ${expected}`, () => {
    const result = run(handler, host, uri, raw);
    assert.equal(result.statusCode, undefined);
    assert.equal(result.uri, expected);
  });
}

for (const [host, uri, raw] of passes) {
  test(`${host}${uri} passes through`, () => {
    const result = run(handler, host, uri, raw);
    assert.equal(result.statusCode, undefined);
    assert.equal(result.uri, uri);
  });
}

for (const [host, uri, raw, location] of redirects) {
  test(`${host}${uri}?${raw ?? ''} 301s to ${location}`, () => {
    const result = run(handler, host, uri, raw);
    assert.equal(result.statusCode, 301);
    assert.equal(result.headers.location.value, location);
  });
}

test('mixed-case alias rendered through lower() does not redirect its own host', () => {
  const lowered = loadHandler('Example.com'.toLowerCase());
  const result = run(lowered, 'example.com', '/services/', undefined);
  assert.equal(result.statusCode, undefined);
  assert.equal(result.uri, '/services/index.html');
});

test('empty primary host keeps the request host and still enforces trailing slashes', () => {
  const open = loadHandler('');
  assert.equal(run(open, 'd111.cloudfront.net', '/services/', undefined).uri, '/services/index.html');
  const redirect = run(open, 'd111.cloudfront.net', '/about', 'a=1');
  assert.equal(redirect.statusCode, 301);
  assert.equal(redirect.headers.location.value, 'https://d111.cloudfront.net/about/?a=1');
});

const password = '0123456789abcdef'; // gitleaks:allow
const basic = (credentials) => `Basic ${Buffer.from(credentials).toString('base64')}`;
const secret = Buffer.from(`dev:${password}`).toString('base64');
const locked = loadHandler('dev.example.com', password);

test('password on: a request without credentials gets 401 and a Basic challenge', () => {
  const result = run(locked, 'dev.example.com', '/', undefined);
  assert.equal(result.statusCode, 401);
  assert.match(result.headers['www-authenticate'].value, /^Basic realm="dev"/);
});

test('password on: wrong credentials get 401', () => {
  const wrong = Buffer.from('dev:wrong-password-1234').toString('base64');
  assert.equal(run(locked, 'dev.example.com', '/', undefined, `Basic ${wrong}`).statusCode, 401);
});

for (const user of ['', 'anyone', 'marc@example.com']) {
  test(`password on: the right password is accepted with the user name "${user}"`, () => {
    const result = run(locked, 'dev.example.com', '/services/', undefined, basic(`${user}:${password}`));
    assert.equal(result.statusCode, undefined);
  });
}

test('password on: a password that holds a colon is read whole', () => {
  const colon = loadHandler('dev.example.com', 'abc:def:0123456789');
  assert.equal(run(colon, 'dev.example.com', '/services/', undefined, basic('dev:abc:def:0123456789')).statusCode, undefined);
  assert.equal(run(colon, 'dev.example.com', '/services/', undefined, basic('dev:def:0123456789')).statusCode, 401);
});

for (const [why, header] of [
  ['the password as the user name', basic(`${password}:`)],
  ['the password with no colon', basic(password)],
  ['the password with more after it', basic(`dev:${password}x`)],
  ['an empty password', basic('dev:')],
  ['another scheme', `Bearer ${secret}`],
  ['a lower-case scheme with no space', `basic${secret}`],
  ['the bare password, not encoded', `Basic ${password}!`],
  ['no value', ''],
]) {
  test(`password on: ${why} gets 401`, () => {
    assert.equal(run(locked, 'dev.example.com', '/', undefined, header).statusCode, 401);
  });
}

test('password on: the check runs before the host redirect', () => {
  assert.equal(run(locked, 'd111.cloudfront.net', '/about', undefined).statusCode, 401);
});

test('password on: right credentials reach the normal page rewrite', () => {
  const result = run(locked, 'dev.example.com', '/services/', undefined, `Basic ${secret}`);
  assert.equal(result.statusCode, undefined);
  assert.equal(result.uri, '/services/index.html');
});

test('password on: an API request without credentials gets 401', () => {
  assert.equal(run(locked, 'dev.example.com', '/api/feedback', undefined).statusCode, 401);
});

test('password on: an API request with credentials passes unchanged, minus the credentials', () => {
  const result = run(locked, 'dev.example.com', '/api/lab/run', undefined, `Basic ${secret}`);
  assert.equal(result.statusCode, undefined);
  assert.equal(result.uri, '/api/lab/run');
  assert.equal(result.headers.authorization, undefined);
});

test('password on: /status without credentials gets 401', () => {
  assert.equal(run(locked, 'dev.example.com', '/status', undefined).statusCode, 401);
});

test('password on: /status with credentials passes unchanged, minus the credentials', () => {
  const result = run(locked, 'dev.example.com', '/status', undefined, `Basic ${secret}`);
  assert.equal(result.statusCode, undefined);
  assert.equal(result.uri, '/status');
  assert.equal(result.headers.authorization, undefined);
});

test('password on: a page whose path only starts with /status is still a page', () => {
  const result = run(locked, 'dev.example.com', '/status-page', undefined, `Basic ${secret}`);
  assert.equal(result.statusCode, 301);
  assert.equal(result.headers.location.value, 'https://dev.example.com/status-page/');
});

test('password off: a request without credentials is served as before', () => {
  const result = run(handler, 'example.com', '/services/', undefined);
  assert.equal(result.statusCode, undefined);
  assert.equal(result.uri, '/services/index.html');
});

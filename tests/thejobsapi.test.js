import test from 'node:test';
import assert from 'node:assert/strict';
import { thejobsapi } from '../src/sources/thejobsapi.js';

const job = {
  id: 123, country: 'US', remote: true, title: 'Product Manager', organization: 'Example Co',
  url: 'https://example.org/123', description_text: 'Consumer app', locations: [{ country: 'US', label: 'Austin, TX' }],
  salary: { min: 60, max: 80, period: 'HOUR', currency: 'USD' },
};

test('preview sends no credentials and only maps remote US roles with posting links', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.href, 'https://api.thejobsapi.com/v1/demo/jobs?remote=true&limit=100');
    assert.deepEqual(init.headers, { accept: 'application/json' });
    return Response.json({ jobs: [null, job, { ...job, country: 'DE' }, { ...job, remote: false }, { ...job, url: 'javascript:void(0)' }] });
  });
  const jobs = await thejobsapi();
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].id, 'thejobsapi:123');
  assert.equal(jobs[0].location, 'Remote - US - Austin, TX');
  assert.equal(jobs[0].salary.interval, 'hour');
  assert.equal(jobs[0].description, job.description_text);
});

test('account requires a key and makes one bounded search without following redirects', async (t) => {
  const saved = process.env;
  process.env = { ...saved, THEJOBSAPI_KEY: '' };
  t.after(() => { process.env = saved; });
  const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.href, 'https://api.thejobsapi.com/v1/jobs?remote=true&limit=100&country=US&description=text');
    assert.equal(init.headers.authorization, 'Bearer test-only');
    assert.equal(init.redirect, 'error');
    return Response.json({ jobs: [], next_cursor: 'another' });
  });
  await assert.rejects(thejobsapi('unexpected'), /thejobsapiMode/);
  await assert.rejects(thejobsapi('account'), /THEJOBSAPI_KEY/);
  process.env.THEJOBSAPI_KEY = 'test-only';
  assert.deepEqual(await thejobsapi('account'), []);
  assert.equal(fetch.mock.callCount(), 1);
});

test('the radar can report failed sources without logging the response', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('private', { status: 429 }));
  await assert.rejects(thejobsapi(), { message: 'HTTP 429' });
  fetch.mock.mockImplementation(async () => Response.json({ jobs: {} }));
  await assert.rejects(thejobsapi(), /Invalid jobs response/);
});

test('weekly pay with only a ceiling keeps its period and annualizes once', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    jobs: [{ ...job, salary: { min: 0, max: 1500, period: 'WEEK', currency: 'USD' } }],
  }));
  const [role] = await thejobsapi();
  assert.deepEqual(role.salary, { min: null, max: 1500, interval: 'week', currency: 'USD' });
  const saved = process.env;
  process.env = { ...saved, BREADLINE_PROFILE: '_template', BREADLINE_HOME: '' };
  t.after(() => { process.env = saved; });
  const { salaryRange } = await import('../src/filter.js');
  assert.deepEqual(salaryRange(role), { min: null, max: 78000 });
});

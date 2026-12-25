// Remote US postings only. Role and salary preferences stay in Bread Line.
export async function thejobsapi(mode = 'preview') {
  if (!['preview', 'account'].includes(mode)) throw new Error('Set thejobsapiMode to preview or account');
  const account = mode === 'account';
  const key = account && process.env.THEJOBSAPI_KEY?.trim();
  if (account && !key) throw new Error('Account mode needs THEJOBSAPI_KEY');

  const url = new URL(account ? 'https://api.thejobsapi.com/v1/jobs' : 'https://api.thejobsapi.com/v1/demo/jobs');
  url.searchParams.set('remote', 'true');
  url.searchParams.set('limit', '100');
  if (account) {
    url.searchParams.set('country', 'US');
    url.searchParams.set('description', 'text');
  }

  // One page per daily run, including when an account has more matches.
  const response = await fetch(url, {
    headers: { accept: 'application/json', ...(account && { authorization: `Bearer ${key}` }) },
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json().catch(() => null);
  if (!Array.isArray(data?.jobs)) throw new Error('Invalid jobs response');
  return data.jobs.flatMap((job) => {
    if (job?.country !== 'US' || job.remote !== true || !job.id) return [];
    if (typeof job.title !== 'string' || !job.title.trim() || typeof job.organization !== 'string' || !job.organization.trim()) return [];
    if (!URL.canParse(job.url)) return [];
    const link = new URL(job.url);
    if (!['https:', 'http:'].includes(link.protocol) || link.username || link.password) return [];

    const locations = Array.isArray(job.locations) ? job.locations : [];
    const labels = locations.filter((l) => l?.country === 'US' && typeof l.label === 'string').map((l) => l.label);
    const s = job.salary;
    const interval = typeof s?.period === 'string' && s.period.toLowerCase();
    const hasPay = s?.currency === 'USD' && Number.isFinite(s.max) && s.max > 0 && ['year', 'month', 'week', 'hour'].includes(interval);
    return [{
      id: `thejobsapi:${job.id}`,
      sourceId: String(job.id),
      source: 'thejobsapi',
      company: job.organization.trim(),
      companyCategory: null,
      title: job.title.trim(),
      location: ['Remote', 'US', ...labels].join(' - '),
      workplace: 'remote',
      url: link.href,
      postedAt: job.posted_at,
      salary: hasPay ? { min: Number.isFinite(s.min) && s.min > 0 ? s.min : null, max: s.max, currency: 'USD', interval } : null,
      description: typeof job.description_text === 'string' ? job.description_text : '',
    }];
  });
}

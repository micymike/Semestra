jest.mock('../lib/api-config', () => ({ BACKEND_URL: 'https://api.semestra.co.ke' }));

import { resolvePodcastEnvironment } from '../lib/podcast-config';

describe('podcast environment', () => {
  it.each(['localhost', '127.0.0.1', '[::1]', '::1'])('routes %s to the local backend without daily-limit copy', (hostname) => {
    const config = resolvePodcastEnvironment(hostname, 'https://api.semestra.co.ke');
    expect(config.baseUrl).toBe('http://localhost:3001');
    expect(config.label).not.toContain('2/DAY');
  });

  it.each(['semestra.co.ke', 'localhost.example.com', '', '192.168.1.20'])('retains production routing and quota copy for %s', (hostname) => {
    const config = resolvePodcastEnvironment(hostname, 'https://api.semestra.co.ke');
    expect(config.baseUrl).toBe('https://api.semestra.co.ke');
    expect(config.label).toContain('2/DAY');
  });
});

import { createClient } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

describe('caller-scoped file reads', () => {
  const maybeSingle = jest.fn();
  const query = { select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), maybeSingle };
  const client = { from: jest.fn(() => query) };
  const config = { get: jest.fn((name) => ({ SUPABASE_URL: 'https://project.example', SUPABASE_ANON_KEY: 'anon-key', SUPABASE_SERVICE_ROLE_KEY: 'service-key' })[name]) };
  let service: SupabaseService;
  beforeEach(() => {
    jest.clearAllMocks();
    config.get.mockImplementation((name) => ({ SUPABASE_URL: 'https://project.example', SUPABASE_ANON_KEY: 'anon-key', SUPABASE_SERVICE_ROLE_KEY: 'service-key' })[name]);
    (createClient as jest.Mock).mockReturnValue(client);
    service = new SupabaseService(config as any, {} as any);
    maybeSingle.mockResolvedValue({ data: { id: 'community-note', unit_id: null, ownership_scope: 'community' }, error: null });
  });
  it('uses the caller JWT and anon API key so file visibility is enforced by RLS', async () => {
    await expect(service.getReadableFileRecord('community-note', 'Bearer caller-jwt')).resolves.toMatchObject({ id: 'community-note', unit_id: null });
    expect(createClient).toHaveBeenLastCalledWith('https://project.example', 'anon-key', {
      global: { headers: { Authorization: 'Bearer caller-jwt' } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    expect(client.from).toHaveBeenCalledWith('files');
    expect(query.eq).toHaveBeenCalledWith('id', 'community-note');
  });
  it('retains caller Authorization even in deployments with only a service API key', async () => {
    config.get.mockImplementation((name) => ({ SUPABASE_URL: 'https://project.example', SUPABASE_SERVICE_ROLE_KEY: 'service-key' })[name]);
    await service.getReadableFileRecord('note', 'Bearer caller-jwt');
    expect(createClient).toHaveBeenLastCalledWith('https://project.example', 'service-key', expect.objectContaining({ global: { headers: { Authorization: 'Bearer caller-jwt' } } }));
  });
  it('does not use a privileged lookup if RLS hides the file', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(service.getReadableFileRecord('private-note', 'Bearer caller-jwt')).resolves.toBeNull();
    expect(maybeSingle).toHaveBeenCalledTimes(1);
  });
  it.each(['', 'Bearer ', 'service-key', 'Bearer bad token'])('rejects missing/malformed caller credentials %s', async (header) => {
    const calls = (createClient as jest.Mock).mock.calls.length;
    await expect(service.getReadableFileRecord('note', header)).rejects.toMatchObject({ status: 401 });
    expect(createClient).toHaveBeenCalledTimes(calls);
  });
  it('fails closed on a database error', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { message: 'database unavailable' } });
    await expect(service.getReadableFileRecord('note', 'Bearer caller-jwt')).rejects.toMatchObject({ message: 'database unavailable' });
  });
});

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });
jest.mock('expo-file-system/legacy', () => ({
  uploadAsync: jest.fn(),
  createUploadTask: jest.fn(),
}));

import * as FileSystem from 'expo-file-system/legacy';
import { routeSmartUploadFiles } from '@/lib/smart-upload-service';

const mockedFS = FileSystem as unknown as {
  uploadAsync: jest.Mock;
  createUploadTask: jest.Mock;
};

const mockFetch = jest.fn();
global.fetch = mockFetch as any;

const UNITS = [{ id: 'u1', name: 'Calculus', code: 'MATH101' }];

function routeFor(fileName: string, overrides: Record<string, any> = {}) {
  return {
    fileName,
    unitId: 'u1',
    unitName: 'Calculus',
    unitCode: 'MATH101',
    confidence: 0.9,
    reason: 'keyword match',
    needsReview: false,
    ...overrides,
  };
}

function okRoutes(routes: any[], errors: any[] = []) {
  return { status: 200, text: async () => JSON.stringify({ success: true, routes, errors }) };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('smart upload routing (web)', () => {
  const webAsset = (name: string, size = 10) => ({
    uri: `blob:${name}`,
    name,
    mimeType: 'application/pdf',
    size,
    file: new File(['x'.repeat(size)], name, { type: 'application/pdf' }),
  });

  it('pairs each response route with the file just sent', async () => {
    mockFetch
      .mockResolvedValueOnce(okRoutes([routeFor('a.pdf')]))
      .mockResolvedValueOnce(okRoutes([routeFor('b.pdf', { unitId: null, unitName: null, needsReview: true })]));
    const assets = [webAsset('a.pdf'), webAsset('b.pdf')];
    const stages: string[] = [];
    const res = await routeSmartUploadFiles(assets, UNITS, {
      accessToken: 'tok',
      userId: 'u',
      platform: 'web',
      onStage: (s) => stages.push(s),
    });

    expect(res.cancelled).toBe(false);
    expect(res.routes).toHaveLength(2);
    expect(res.routes[0].fileName).toBe('a.pdf');
    expect(res.routes[0].fileUri).toBe(assets[0].file);
    expect(res.routes[1].fileUri).toBe(assets[1].file);
    expect(res.routes[1].unitId).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(2);
    const [url, init] = mockFetch.mock.calls[0];
    expect(String(url)).toContain('/file-extraction/smart-route');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ Authorization: 'Bearer tok' });
    expect((init.body as FormData).get('units')).toBe(
      JSON.stringify([{ id: 'u1', name: 'Calculus', code: 'MATH101' }]),
    );
    expect(stages[0]).toMatch(/Analyzing file 1 of 2/);
  });

  it('collects per-file failures and keeps going', async () => {
    mockFetch
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(okRoutes([routeFor('b.pdf')]));
    const res = await routeSmartUploadFiles([webAsset('a.pdf'), webAsset('b.pdf')], UNITS, {
      accessToken: 't',
      platform: 'web',
    });
    expect(res.routes.map((r) => r.fileName)).toEqual(['b.pdf']);
    expect(res.errors).toEqual([{ fileName: 'a.pdf', error: 'boom' }]);
    expect(res.cancelled).toBe(false);
  });

  it('turns non-JSON error pages into words, not SyntaxErrors', async () => {
    mockFetch.mockResolvedValueOnce({ status: 500, text: async () => '<html>proxy down</html>' });
    const res = await routeSmartUploadFiles([webAsset('a.pdf')], UNITS, {
      accessToken: 't',
      platform: 'web',
    });
    expect(res.routes).toHaveLength(0);
    expect(res.errors[0].error).toBe('Server error (500). Please try again.');
  });

  it('stops between files when cancelled', async () => {
    const controller = new AbortController();
    mockFetch.mockImplementationOnce(async () => {
      controller.abort();
      return okRoutes([routeFor('a.pdf')]);
    });
    const res = await routeSmartUploadFiles([webAsset('a.pdf'), webAsset('b.pdf')], UNITS, {
      accessToken: 't',
      platform: 'web',
      signal: controller.signal,
    });
    expect(res.cancelled).toBe(true);
    expect(res.routes.map((r) => r.fileName)).toEqual(['a.pdf']);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe('smart upload routing (native)', () => {
  const nativeAsset = (name: string, size = 10) => ({
    uri: `file:///cache/${name}`,
    name,
    mimeType: 'application/pdf',
    size,
  });

  function mockHungTask() {
    let rejectUpload: (e: any) => void = () => {};
    const task: any = {
      uploadAsync: jest.fn().mockImplementation(() => new Promise((_, rej) => { rejectUpload = rej; })),
      cancelAsync: jest.fn().mockImplementation(async () => { rejectUpload(new Error('cancelled')); }),
    };
    mockedFS.createUploadTask.mockReturnValue(task);
    return task;
  }

  function mockTaskResult(result: any) {
    const task: any = {
      uploadAsync: jest.fn().mockResolvedValue(result),
      cancelAsync: jest.fn().mockResolvedValue(undefined),
    };
    mockedFS.createUploadTask.mockReturnValue(task);
    return task;
  }

  it('uploads off-thread with multipart fields and pairs the route', async () => {
    mockTaskResult({
      status: 200,
      body: JSON.stringify({ success: true, routes: [routeFor('big.pdf')], errors: [] }),
    });
    const stages: string[] = [];
    const res = await routeSmartUploadFiles(
      [nativeAsset('big.pdf', 70 * 1024 * 1024)],
      UNITS,
      { accessToken: 'tok', userId: 'u9', platform: 'native', onStage: (s) => stages.push(s) },
    );

    expect(mockedFS.createUploadTask).toHaveBeenCalledTimes(1);
    const [url, uri, options] = mockedFS.createUploadTask.mock.calls[0];
    expect(String(url)).toContain('/file-extraction/smart-route');
    expect(uri).toBe('file:///cache/big.pdf');
    expect(options.fieldName).toBe('files');
    expect(options.uploadType).toBe(1); // MULTIPART — never undefined (would send BINARY)
    expect(options.headers).toEqual({ Authorization: 'Bearer tok' });
    expect(JSON.parse(options.parameters.units)).toEqual([{ id: 'u1', name: 'Calculus', code: 'MATH101' }]);
    expect(options.parameters.userId).toBe('u9');
    expect(mockFetch).not.toHaveBeenCalled();
    expect(res.routes).toHaveLength(1);
    expect(res.routes[0].fileUri).toBe('file:///cache/big.pdf');
    expect(stages[0]).toMatch(/Large file/);
  });

  it('times out a hung upload via the watchdog', async () => {
    const task = mockHungTask();
    const res = await routeSmartUploadFiles([nativeAsset('a.pdf')], UNITS, {
      accessToken: 't',
      platform: 'native',
      perFileTimeoutMs: 30,
    });
    expect(task.cancelAsync).toHaveBeenCalled();
    expect(res.errors).toEqual([
      { fileName: 'a.pdf', error: 'Routing timed out (file too large or server busy)' },
    ]);
    expect(res.cancelled).toBe(false);
  });

  it('aborts the in-flight upload when cancelled', async () => {
    const task = mockHungTask();
    const controller = new AbortController();
    const pending = routeSmartUploadFiles(
      [nativeAsset('a.pdf'), nativeAsset('b.pdf')],
      UNITS,
      { accessToken: 't', platform: 'native', signal: controller.signal, perFileTimeoutMs: 5000 },
    );
    await new Promise((r) => setTimeout(r, 10));
    controller.abort();
    const res = await pending;
    expect(task.cancelAsync).toHaveBeenCalled();
    expect(res.cancelled).toBe(true);
    expect(mockedFS.createUploadTask).toHaveBeenCalledTimes(1);
  });

  it('falls back to plain uploadAsync when tasks are unavailable', async () => {
    const orig = (mockedFS as any).createUploadTask;
    (mockedFS as any).createUploadTask = undefined;
    try {
      mockedFS.uploadAsync.mockResolvedValue({
        status: 200,
        body: JSON.stringify({ success: true, routes: [routeFor('a.pdf')], errors: [] }),
      });
      const res = await routeSmartUploadFiles([nativeAsset('a.pdf')], UNITS, {
        accessToken: 't',
        platform: 'native',
      });
      expect(mockedFS.uploadAsync).toHaveBeenCalledTimes(1);
      expect(res.routes).toHaveLength(1);
      expect(res.routes[0].fileUri).toBe('file:///cache/a.pdf');
    } finally {
      (mockedFS as any).createUploadTask = orig;
    }
  });
});

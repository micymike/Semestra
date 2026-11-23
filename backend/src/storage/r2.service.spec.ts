import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { R2Service } from './r2.service';

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn(async () => 'https://storage.example/signed'),
}));

describe('R2 inline PDF links', () => {
  const service: R2Service = Object.assign(Object.create(R2Service.prototype), {
    s3: {}, bucketName: 'test-bucket',
  });

  beforeEach(() => jest.clearAllMocks());

  it.each([
    ['unit/notes.PDF', undefined],
    ['unit/opaque-key', 'application/pdf'],
    ['unit/opaque-key', 'pdf'],
  ])('signs inline PDF headers for %s', async (key, type) => {
    await expect(service.generatePresignedDownloadUrl(key, 3600, type)).resolves.toBe('https://storage.example/signed');
    const [client, command, options] = (getSignedUrl as jest.Mock).mock.calls[0];
    expect(client).toEqual({});
    expect(command.input).toEqual({
      Bucket: 'test-bucket', Key: key,
      ResponseContentDisposition: 'inline', ResponseContentType: 'application/pdf',
    });
    expect(options).toEqual({ expiresIn: 3600 });
  });

  it('does not relabel other file formats as PDF', async () => {
    await service.generatePresignedDownloadUrl('unit/notes.docx', 600, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    expect((getSignedUrl as jest.Mock).mock.calls[0][1].input).toEqual({
      Bucket: 'test-bucket', Key: 'unit/notes.docx',
    });
  });
});

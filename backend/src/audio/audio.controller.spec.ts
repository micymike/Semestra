import { BadRequestException, ConflictException, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { AudioController } from './audio.controller';

describe('AudioController podcast public errors', () => {
  beforeEach(() => { jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {}); });
  afterEach(() => { jest.restoreAllMocks(); });

  it.each([
    [new BadRequestException('This episode is 1641 words. Azure provider secret details.'), 400, 'We couldn’t finish your episode. Please try again in a moment.'],
    [new ConflictException('Internal concurrency lock'), 409, 'Your episode is already being prepared. Please give it a little more time.'],
    [new HttpException('Internal quota SQL', HttpStatus.TOO_MANY_REQUESTS), 429, 'You can create 2 episodes each day. Come back tomorrow for more.'],
  ])('keeps technical details internal and preserves status', async (error, status, message) => {
    const controller = new AudioController({ podcastBeta: jest.fn().mockRejectedValue(error) } as any);
    try {
      await controller.podcast({ userId: 'user-1', text: 'Study notes.' });
      throw new Error('Expected failure');
    } catch (caught) {
      expect(caught).toBeInstanceOf(HttpException);
      expect((caught as HttpException).getStatus()).toBe(status);
      expect((caught as HttpException).getResponse()).toEqual({ success: false, message });
      expect(Logger.prototype.error).toHaveBeenCalled();
    }
  });
});

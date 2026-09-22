type ShareContent = { title?: string; message?: string; url?: string };
type ShareOptions = { dialogTitle?: string; excludedActivityTypes?: string[] };
type ShareResult = { action: 'sharedAction' | 'dismissedAction'; activityType?: string };

const SHARED = 'sharedAction' as const;
const DISMISSED = 'dismissedAction' as const;

const Share = {
  sharedAction: SHARED,
  dismissedAction: DISMISSED,

  async share(content: ShareContent, _options?: ShareOptions): Promise<ShareResult> {
    const { title, message, url } = content;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text: message, url });
        return { action: SHARED };
      } catch (error) {
        // The user dismissing the share sheet rejects with AbortError.
        if ((error as { name?: string })?.name === 'AbortError') {
          return { action: DISMISSED };
        }
        throw error;
      }
    }

    // No Web Share API (most desktop browsers) — hand the payload over as
    // text so the caller's clipboard fallback isn't the only path.
    const payload = [message, url].filter(Boolean).join('\n');
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(payload);
      return { action: SHARED };
    }

    return { action: DISMISSED };
  },
};

export { Share };
export default Share;

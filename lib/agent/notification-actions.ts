/**
 * Handles agent notification actions: Done / Snooze / Reply.
 * Called from the app-level notification response listener.
 */

import { getReminder, loadChat, patchReminder, setChat } from './command-store';
import { executeTool } from './executor';
import { handleNotificationReply } from './llm-agent';
import {
  ACTION_DONE,
  ACTION_REPLY,
  ACTION_SNOOZE,
  SNOOZE_MINUTES,
} from './notification-agent';
import type { AgentNotificationActionOutcome } from './types';

const DEFAULT_ACTION = 'com.apple.UNNotificationDefaultActionIdentifier';
const DISMISS_ACTION = 'com.apple.UNNotificationDismissActionIdentifier';

export async function handleAgentNotificationResponse(input: {
  actionId: string;
  data: Record<string, unknown>;
  userText?: string;
}): Promise<AgentNotificationActionOutcome> {
  const { actionId, data, userText } = input;
  const type = String(data?.type || '');
  if (type !== 'agent_reminder') {
    return { handled: false };
  }

  const commandId = String(data?.commandId || '');
  if (!commandId) {
    return { handled: true, error: 'missing commandId' };
  }

  try {
    if (actionId === DEFAULT_ACTION || actionId === DISMISS_ACTION) {
      return { handled: true, action: 'open' };
    }

    if (actionId === ACTION_DONE) {
      await executeTool('complete_reminder', { id: commandId });
      return { handled: true, action: 'done' };
    }

    if (actionId === ACTION_SNOOZE) {
      await executeTool('snooze_reminder', {
        id: commandId,
        minutes: SNOOZE_MINUTES,
      });
      return { handled: true, action: 'snooze' };
    }

    if (actionId === ACTION_REPLY) {
      const text = (userText || '').trim();
      if (!text) {
        return { handled: true, action: 'reply', error: 'empty reply' };
      }

      const rem = await getReminder(commandId);
      if (rem) {
        await patchReminder(commandId, { lastReply: text });
      }

      const result = await handleNotificationReply(commandId, text);
      await setChat(result.chat);
      return {
        handled: true,
        action: 'reply',
        reply: result.reply,
        enqueueChat: true,
        error: result.ok ? undefined : result.error,
      };
    }

    return { handled: true, action: actionId };
  } catch (err: any) {
    return {
      handled: true,
      error: err?.message || String(err),
    };
  }
}

/** Re-process queued offline turns when connectivity returns. */
export async function flushPendingAgentTurns(
  pending: { id: string; text: string }[],
): Promise<number> {
  if (!pending.length) return 0;
  const { handleUserText } = await import('./llm-agent');
  const { clearPendingTurns } = await import('./command-store');

  let ok = 0;
  let chat = await loadChat();
  for (const p of pending) {
    try {
      const res = await handleUserText(p.text, { history: chat });
      chat = res.chat;
      if (res.ok) ok += 1;
    } catch {
      // leave for next flush
    }
  }
  await setChat(chat);
  if (ok === pending.length) {
    await clearPendingTurns();
  }
  return ok;
}

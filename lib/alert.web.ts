import type { AlertButton, AlertOptions } from 'react-native';

type AlertPromptType = 'default' | 'plain-text' | 'secure-text' | 'login-password';

function buildMessage(title?: string, message?: string): string {
  const parts: string[] = [];
  if (typeof title === 'string' && title.length > 0) parts.push(title);
  if (typeof message === 'string' && message.length > 0) parts.push(message);
  return parts.join('\n\n');
}

function pickNegativeButton(buttons: AlertButton[]): AlertButton | undefined {
  const cancelIndex = buttons.findIndex((button) => button.style === 'cancel');
  return cancelIndex >= 0 ? buttons[cancelIndex] : undefined;
}

const Alert = {
  alert(
    title: string,
    message?: string,
    buttons?: AlertButton[],
    _options?: AlertOptions,
  ): void {
    const text = buildMessage(title, message);

    if (typeof window === 'undefined') return;

    if (!buttons || buttons.length === 0) {
      window.alert(text);
      return;
    }

    if (buttons.length === 1) {
      window.alert(text);
      buttons[0].onPress?.();
      return;
    }

    // The browser only offers a binary choice, so map it onto the closest
    // pair: an explicit `style: 'cancel'` button is the negative path,
    // otherwise assume the last button is.
    const negative = pickNegativeButton(buttons) ?? buttons[buttons.length - 1];
    const positive = buttons.find((button) => button !== negative) ?? buttons[0];

    if (window.confirm(text)) positive.onPress?.();
    else negative.onPress?.();
  },

  prompt(
    title: string,
    message?: string,
    callbackOrButtons?: AlertButton[] | ((text: string) => void),
    _type?: AlertPromptType,
    defaultValue?: string,
    _keyboardType?: string,
  ): void {
    if (typeof window === 'undefined') return;

    const answer = window.prompt(buildMessage(title, message), defaultValue ?? '');

    if (typeof callbackOrButtons === 'function') {
      callbackOrButtons(answer ?? '');
      return;
    }

    const buttons = callbackOrButtons;
    if (!Array.isArray(buttons) || buttons.length === 0) return;

    const negative = pickNegativeButton(buttons);
    if (answer === null) {
      negative?.onPress?.();
      return;
    }

    const positive = buttons.find((button) => button !== negative) ?? buttons[0];
    // `AlertButton['onPress']` is declared as a union (the `login-password`
    // variant receives an object), so narrow it to the plain-text form we
    // actually prompt for.
    (positive.onPress as ((value?: string) => void) | undefined)?.(answer);
  },
};

export { Alert };
export default Alert;

import { Toast } from '@pickle-ui/react/toast';
import { formatAppError } from './format-app-error';
import type { StatusMessage } from './status';

const types = {
  pass: 'success',
  warn: 'warning',
  fail: 'error',
  idle: undefined,
  disabled: undefined,
};

/** A failure takes longer to read, in milliseconds. */
const FAILURE_TIME = 10_000;

/**
 * Tells how an action went in a toast, which pushes nothing on the page away. Say
 * nothing about a success that the page already shows.
 */
export function useNotify() {
  const toasts = Toast.useToast();

  function notify({ status, message }: StatusMessage) {
    if (!message) return;

    toasts.add({
      // The same message again only makes its toast stay.
      id: message,
      type: types[status],
      title: message,
      timeout: status === 'pass' ? undefined : FAILURE_TIME,
    });
  }

  return {
    notify,
    notifyError: (error: unknown) =>
      notify({ status: 'fail', message: formatAppError(error) }),
  };
}

import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type { ErrorCode } from '@/lib/commands';

/** A command that Rust refused or could not finish. */
export class CommandError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'CommandError';
    this.code = code;
  }
}

/** Call a Rust command. Its errors arrive as a {@link CommandError}. */
export async function invoke<T>(
  command: string,
  args?: Record<string, unknown> | Uint8Array,
): Promise<T> {
  try {
    return await tauriInvoke<T>(command, args);
  } catch (error) {
    throw toCommandError(error);
  }
}

function toCommandError(error: unknown) {
  // Tauri itself rejects with plain text, for example on a missing argument.
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return error;
  }

  const { code, message } = error as { code: ErrorCode; message: string };
  return new CommandError(code, message);
}

import {
  getVolume,
  listAudioDevices,
  type AudioDevice,
  type AudioDirection,
  type Volume,
} from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import type { StatusMessage } from '@/lib/status';

export interface Sound {
  devices: AudioDevice[];
  /** Null when there is no device, or when it has no volume control. */
  volume: Volume | null;
}

export interface SoundQueryData {
  output: Sound;
  input: Sound;
  status: StatusMessage;
}

/** One direction can fail without hiding the other. */
export async function fetchSound(): Promise<SoundQueryData> {
  const [output, input] = await Promise.all([
    readSound('output'),
    readSound('input'),
  ]);

  const errors = [
    output.error && `Output devices unavailable: ${output.error}`,
    input.error && `Input devices unavailable: ${input.error}`,
  ].filter(Boolean);

  const found = output.devices.length + input.devices.length > 0;

  return { output, input, status: describeSound(found, errors.join(' ')) };
}

async function readSound(
  direction: AudioDirection,
): Promise<Sound & { error: string }> {
  const [devices, volume] = await Promise.allSettled([
    listAudioDevices(direction),
    getVolume(direction),
  ]);

  return {
    devices: devices.status === 'fulfilled' ? devices.value : [],
    volume: volume.status === 'fulfilled' ? volume.value : null,
    error: devices.status === 'rejected' ? formatAppError(devices.reason) : '',
  };
}

function describeSound(found: boolean, errors: string): StatusMessage {
  if (errors) {
    return { status: found ? 'warn' : 'fail', message: errors };
  }

  return found
    ? { status: 'pass', message: '' }
    : { status: 'warn', message: 'No audio devices found.' };
}

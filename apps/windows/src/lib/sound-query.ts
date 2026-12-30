import {
  getVolume,
  listAudioDevices,
  type AudioDevice,
  type AudioDirection,
  type Volume,
} from '@/lib/commands';
import { readQueryPart } from '@/lib/query-parts';
import type { Status } from '@/lib/status';

function readDevices(direction: AudioDirection) {
  return readQueryPart(() => listAudioDevices(direction), [] as AudioDevice[]);
}

function readVolume(direction: AudioDirection): Promise<Volume | null> {
  return getVolume(direction).catch(() => null);
}

export interface SoundQueryData {
  devices: Record<AudioDirection, AudioDevice[]>;
  volumes: Record<AudioDirection, Volume | null>;
  status: Status;
  message: string;
}

export async function fetchSound(): Promise<SoundQueryData> {
  const [outputDevices, inputDevices, outputVol, inputVol] = await Promise.all([
    readDevices('output'),
    readDevices('input'),
    readVolume('output'),
    readVolume('input'),
  ]);
  const out = outputDevices.data;
  const inp = inputDevices.data;
  const errors = [
    outputDevices.error
      ? `Output devices unavailable: ${outputDevices.error}`
      : '',
    inputDevices.error
      ? `Input devices unavailable: ${inputDevices.error}`
      : '',
  ].filter(Boolean);
  const empty = out.length === 0 && inp.length === 0;
  return {
    devices: { output: out, input: inp },
    volumes: { output: outputVol, input: inputVol },
    status:
      errors.length > 0 ? (empty ? 'fail' : 'warn') : empty ? 'warn' : 'pass',
    message: errors.join(' ') || (empty ? 'No audio devices found.' : ''),
  };
}

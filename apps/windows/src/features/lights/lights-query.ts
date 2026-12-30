import { listLights, type Light, type LightState } from '@/lib/commands';
import type { Status } from '@/lib/status';

export interface LightsQueryData {
  lights: Light[];
  scan: { status: Status; message: string };
}

export async function fetchLights(): Promise<LightsQueryData> {
  const { lights, problems } = await listLights();

  return { lights, scan: describeScan(lights.length, problems) };
}

function describeScan(found: number, problems: string[]) {
  if (problems.length > 0) {
    const status: Status = found === 0 ? 'fail' : 'warn';
    return { status, message: problems.join(' ') };
  }

  return found === 0
    ? { status: 'warn' as const, message: 'No controllable lights detected.' }
    : { status: 'pass' as const, message: '' };
}

/** The same data after one light changed. */
export function withLightState(
  data: LightsQueryData,
  id: string,
  state: LightState,
): LightsQueryData {
  const lights = data.lights.map((light) =>
    light.id === id ? { ...light, state } : light,
  );

  return { ...data, lights };
}

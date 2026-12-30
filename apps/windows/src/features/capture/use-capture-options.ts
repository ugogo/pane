import { useQuery } from '@tanstack/react-query';
import { getCaptureOptions } from '@/lib/commands';
import { queryKeys } from '@/lib/query-keys';

/** What happens with each new capture. */
export function useCaptureOptions() {
  return useQuery({
    queryKey: queryKeys.captureOptions,
    queryFn: getCaptureOptions,
  });
}

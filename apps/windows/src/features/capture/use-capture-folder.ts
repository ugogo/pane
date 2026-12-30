import { useQuery } from '@tanstack/react-query';
import { getCaptureFolder } from '@/lib/commands';
import { queryKeys } from '@/lib/query-keys';

/** Where the preview saves a capture. */
export function useCaptureFolder() {
  return useQuery({
    queryKey: queryKeys.captureFolder,
    queryFn: getCaptureFolder,
  });
}

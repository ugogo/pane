import { useQuery } from '@tanstack/react-query';
import { getRecentProblems } from '@/lib/commands';
import { queryKeys } from '@/lib/query-keys';

export function useRecentProblems(refetchInterval: number | false) {
  return useQuery({
    queryKey: queryKeys.problems,
    queryFn: getRecentProblems,
    refetchInterval,
    // They can be from any time while the page was closed.
    refetchOnMount: 'always',
  });
}

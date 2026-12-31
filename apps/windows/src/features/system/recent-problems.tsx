import { Card } from '@pickle-ui/react/card';
import { Text } from '@pickle-ui/react/text';
import type { Problem } from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';

/** What went wrong in the background, where nobody saw it. */
export function RecentProblems({
  problems,
  error,
}: {
  problems: Problem[] | undefined;
  error: unknown;
}) {
  return (
    <Card>
      <Card.Content>
        <Card.Title render={(props) => <h2 {...props} />}>
          Recent problems
        </Card.Title>

        {problems && problems.length > 0 ? (
          <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
            {problems.map((problem) => (
              <li key={problem.text} className="px-3 py-2">
                <Text className="wrap-anywhere">{problem.text}</Text>
                <Text variant="small" tone="muted">
                  {timeOf(problem)}
                </Text>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-1">
            <Text tone="muted">
              {error
                ? formatAppError(error)
                : 'Nothing went wrong since Pane started.'}
            </Text>
          </div>
        )}
      </Card.Content>
    </Card>
  );
}

function timeOf({ at, count }: Problem) {
  const time = new Date(at).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return count > 1 ? `${time}, ${count} times` : time;
}

import { Spinner } from '@pickle-ui/react/spinner';

/** Shows after a moment. Most waits are over by then, and it would only flash. */
export function LateSpinner({ label }: { label: string }) {
  return (
    <Spinner
      aria-label={label}
      className="transition-opacity delay-300 starting:opacity-0"
    />
  );
}

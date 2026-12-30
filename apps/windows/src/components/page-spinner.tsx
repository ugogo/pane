import { LateSpinner } from './late-spinner';

export function PageSpinner() {
  return (
    <div className="flex min-h-70 items-center justify-center">
      <LateSpinner label="Loading" />
    </div>
  );
}

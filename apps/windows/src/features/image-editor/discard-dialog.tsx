import { AlertDialog } from '@pickle-ui/react/alert-dialog';
import { Button } from '@pickle-ui/react/button';

/** Asks before unsaved changes are lost. */
export function DiscardDialog({
  open,
  onKeep,
  onDiscard,
}: {
  open: boolean;
  onKeep: () => void;
  onDiscard: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(open) => !open && onKeep()}>
      <AlertDialog.Content>
        <AlertDialog.Header>
          <AlertDialog.Title>Discard changes?</AlertDialog.Title>
          <AlertDialog.Description>
            This edit is not saved yet.
          </AlertDialog.Description>
        </AlertDialog.Header>
        <AlertDialog.Footer>
          <AlertDialog.Close render={<Button variant="outline" />}>
            Keep editing
          </AlertDialog.Close>
          <Button variant="destructive" onClick={onDiscard}>
            Discard
          </Button>
        </AlertDialog.Footer>
      </AlertDialog.Content>
    </AlertDialog>
  );
}

import { useState, type SubmitEvent } from 'react';
import { PlusIcon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { Dialog } from '@pickle-ui/react/dialog';
import { Input } from '@pickle-ui/react/input';

export function SavePresetDialog({
  disabled,
  onSave,
}: {
  disabled: boolean;
  onSave: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const name = text.trim();

  function changeOpen(next: boolean) {
    setOpen(next);
    if (next) setText('');
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!name) return;

    setOpen(false);
    onSave(name);
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <Dialog.Trigger render={<Button disabled={disabled} variant="ghost" />}>
        <Button.Icon icon={PlusIcon} />
        Save preset
      </Dialog.Trigger>
      <Dialog.Content size="sm">
        <form className="contents" onSubmit={submit}>
          <Dialog.Header>
            <Dialog.Title>Save preset</Dialog.Title>
            <Dialog.Description>
              Keeps the current settings under a name. A preset that already has
              this name is replaced.
            </Dialog.Description>
          </Dialog.Header>
          <Dialog.Panel>
            <Input
              aria-label="Preset name"
              autoComplete="off"
              maxLength={60}
              placeholder="Name"
              value={text}
              onValueChange={setText}
            />
          </Dialog.Panel>
          <Dialog.Footer>
            <Dialog.Close render={<Button variant="outline" />}>
              Cancel
            </Dialog.Close>
            <Button disabled={!name} type="submit">
              Save
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
}

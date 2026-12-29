import { Button, Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "./ui";

/** Asks before something that cannot be undone. */
export function ConfirmDialog({
  open, onOpenChange, title, text, action, onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  text: string;
  /** What the button does, such as "Delete note". */
  action: string;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent maxWidth="sm">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="mt-2 text-sm text-muted">{text}</DialogDescription>
        <div className="mt-5 flex justify-end gap-2">
          <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
          <Button
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
            className="bg-[var(--btn-damage-bg)] text-[color:var(--btn-damage-fg)] hover:bg-[var(--btn-damage-bg)] hover:opacity-90"
          >
            {action}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

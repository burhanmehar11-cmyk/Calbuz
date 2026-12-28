import { startTransition } from "react";

/**
 * onSubmit for a form whose action can come back with an error. React clears a form after its
 * `action` runs, even then, so people would have to type everything again. This runs the same
 * action without the clearing. Keep `action` on the form too: it works before the page has loaded
 * its scripts. Pass `busy={pending}` to SubmitButton.
 */
export const keepFields = (action: (fd: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  const button = (e.nativeEvent as SubmitEvent).submitter;
  if (button instanceof HTMLButtonElement && button.name) fd.append(button.name, button.value);
  startTransition(() => action(fd));
};

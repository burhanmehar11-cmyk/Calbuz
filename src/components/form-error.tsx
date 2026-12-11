export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-[10px] bg-alert/8 px-3.5 py-2.5 text-sm font-medium text-alert">
      {message}
    </p>
  );
}

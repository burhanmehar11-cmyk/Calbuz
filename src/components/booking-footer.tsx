import { ThemeSwitch } from "./theme-switch";

/** Bottom of every client-facing page: lets guests pick light or dark. */
export function BookingThemeFooter() {
  return (
    <div className="booking-theme-footer mt-10 flex justify-center">
      <ThemeSwitch compact />
    </div>
  );
}

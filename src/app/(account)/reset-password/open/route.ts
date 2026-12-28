import { redirect } from "next/navigation";
import { openReset, RESET_PATH } from "@/server/account-access";

/** The link in the "set a new password" email. */
export async function GET(request: Request) {
  await openReset(new URL(request.url).searchParams.get("t"));
  redirect(RESET_PATH);
}

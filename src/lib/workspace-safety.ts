// Match compacted names and slugs alike, including separators, invisible
// characters, common lookalikes and compatibility forms such as full-width text.
const lookalikes: Record<string, string> = {
  а: "a", е: "e", і: "i", о: "o", р: "p", с: "c", х: "x", у: "y", ѕ: "s",
  α: "a", ο: "o", ρ: "p", ι: "i", "0": "o", "1": "i", "3": "e", "4": "a", "5": "s",
};
function compact(value: string) {
  return value.normalize("NFKD").toLowerCase().replace(/[аеіорсхуѕαορι01345]/g, c => lookalikes[c])
    .replace(/[^a-z]/g, "");
}

const lure = /shareddoc|documents?hared|share(?:d)?(?:a|an)?(?:file|document)|view(?:the|your)?document|verify(?:your|my|the)?(?:account|identity|email)|accountverification|confirmyouraccount|password(?:expiry|expired|reset)|sign(?:this|the|your)?document|securelogin|actionrequired/;
const brand = /adobe|microsoft|docusign|paypal|dropbox|onedrive|sharepoint|googledrive|googledocs|googleworkspace|intuit(?!i)|quickbooks|wetransfer|signnow/;

/** "invoice": what a business writes on its invoices, where that word, and PayPal as a way to pay, mean nothing bad. */
export type SafetyField = "signup" | "workspace" | "service" | "staff" | "routing" | "description" | "headline" | "domain" | "invoice";

export function assessIdentity(field: SafetyField, values: string[]) {
  let review = null;
  for (const value of values) {
    const onInvoice = field === "invoice";
    const key = onInvoice ? compact(value).replaceAll("paypal", "") : compact(value);
    const impersonation = brand.test(key) || /office365/i.test(value.normalize("NFKC").replace(/[^a-z0-9]/gi, ""));
    const invoice = !onInvoice && key.includes("invoice");
    const deceptive = lure.test(key) || !onInvoice && /(?:unpaid|new|pending|view|download|overdue)invoice|invoice(?:due|attached)/.test(key);
    if (!deceptive && !invoice && !impersonation) continue;
    // A service may teach branded software. Evaluate each imported service
    // separately so two unrelated names cannot combine to trigger a block.
    const block = field !== "signup" && (deceptive || (invoice && impersonation) || (field !== "service" && field !== "description" && !onInvoice));
    const reason = deceptive ? "document_or_account_prompt" : impersonation ? "third_party_brand" : "invoice";
    if (block || deceptive) return { block, reason };
    review ??= { block, reason };
  }
  return review;
}

export const guestWaitMs = 24 * 60 * 60 * 1000;
export const guestHoldMessage = "Guest invitations unlock after this page is 24 hours old and one confirmed online appointment has finished. You can still book for yourself.";

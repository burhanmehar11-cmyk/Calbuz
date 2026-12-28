import "server-only";
import { mockLog } from "../integrations/mock";

/**
 * Stands in for the AI model with AI_MOCK=1, so tests can run the features around it. It understands a
 * few words, writes what it was sent to INTEGRATIONS_MOCK_FILE, and fails on request: a message with
 * "mock:busy", "mock:declined" or "mock:broken".
 */

type Data = {
  days?: string[];
  services?: { service: string; name: string }[];
  notes?: string | null;
  conversation?: { from: string; text: string }[];
  service?: { name: string };
  owner_notes?: string | null;
};
type Mock = { text: string; error?: "busy" | "declined" };

export function mockReply(kind: "write" | "assistant", input: unknown): Mock {
  mockLog({ type: "ai", kind, data: JSON.stringify(input) });
  const data = input as Data;
  const said = kind === "assistant" ? (data.conversation?.at(-1)?.text ?? "") : (data.owner_notes ?? "");
  if (said.includes("mock:busy")) return { text: "", error: "busy" };
  if (said.includes("mock:declined")) return { text: "", error: "declined" };
  if (said.includes("mock:broken")) return { text: '{"reply": "cut sho' };
  return { text: JSON.stringify(kind === "assistant" ? assistant(data, said.toLowerCase()) : writer(data)) };
}

function assistant(data: Data, said: string) {
  const services = data.services ?? [];
  const chosen = services.find((s) => said.includes(s.name.toLowerCase())) ?? (services.length === 1 ? services[0] : null);
  const days = (data.days ?? []).map((d) => d.slice(0, 10));
  const day = /\bday (\d+)\b/.exec(said);
  const wantsTime = !!day || /\b(free|time|times|tomorrow|available|next year)\b/.test(said);
  if (!wantsTime || !chosen)
    return {
      reply: wantsTime ? "Which service would you like?" : said.includes("parking") ? (data.notes ?? "I don't know. Please ask the business.") : "Happy to help. What would you like to book?",
      service: chosen?.service ?? null, times: null, if_full: null,
    };
  const from = said.includes("next year") ? "2999-01-01" : day ? days[Number(day[1])] : said.includes("tomorrow") ? days[1] : days[0];
  return {
    reply: `Here are the times for ${chosen.name}. Pick one to book it.`,
    service: chosen.service,
    times: {
      service: chosen.service, with: null, from, to: day || said.includes("tomorrow") ? from : days.at(-1),
      earliest: said.includes("afternoon") ? "12:00" : null, latest: said.includes("morning") ? "11:59" : null,
    },
    if_full: `${chosen.name} is full then.`,
  };
}

function writer(data: Data) {
  return {
    description: `A calm, unhurried ${data.service?.name ?? "session"}. ${data.owner_notes ?? ""}`.trim(),
    questions: [
      { label: "What would you like to focus on?", type: "textarea", choices: [], required: true },
      { label: "Have you visited before?", type: "select", choices: ["Yes", "No"], required: false },
      { label: "Pick one", type: "select", choices: ["Only one"], required: false },
    ],
  };
}

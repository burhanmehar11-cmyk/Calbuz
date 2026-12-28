import "server-only";
import { z } from "zod";
import type { BookingQuestion } from "@/db/schema";
import { cleanQuestions, newQuestionId, QUESTION_TYPES } from "@/lib/booking-questions";
import { askModel, type Usage } from "./client";

/** "Write with AI" in the service editor: a description and a few booking questions, for the owner to check. */

const SYSTEM = `You write the text for one service on a business's booking page. The owner checks and edits it before it is published.

You get JSON: the business's name, the service's details, the owner's notes, and the description they have so far.

"description": 30 to 80 words of plain sentences, without headings, lists, links or emoji. Say what happens and who it suits, so a client can tell whether to book. Speak to the client as "you". Use only facts in the JSON: don't invent qualifications, products, results, reviews or offers. Leave out the length and the price, which the page already shows. If there is a description, improve it and keep its facts.

"questions": up to three questions worth asking a client who books this service, only where the answer helps the business prepare. The page already asks for name, phone, email and anything else they want to say. Never ask for payment details, passwords or ID numbers. Give "choices" for select (choose one) and multiselect (choose several): two to eight short choices without commas. Leave "choices" empty for the others.

Write everything in the language of the owner's notes, or of the service's name if there are none.`;

const Draft = z.object({
  description: z.string(),
  questions: z.array(
    z.object({
      label: z.string().describe("The question, or for checkbox a short statement the client ticks."),
      type: z.enum(QUESTION_TYPES.map((t) => t.id) as [BookingQuestion["type"], ...BookingQuestion["type"][]]),
      choices: z.array(z.string()),
      required: z.boolean().describe("True only if the business can't prepare without it."),
    }),
  ),
});

export type ServiceDraft = { description: string; questions: BookingQuestion[] };

export async function draftService(about: { business: string; service: Record<string, unknown>; notes: string | null; description: string | null }): Promise<{ draft: ServiceDraft; usage: Usage }> {
  const { answer, usage } = await askModel({
    kind: "write",
    schema: Draft,
    system: SYSTEM,
    maxTokens: 4000,
    data: { business: about.business, service: about.service, owner_notes: about.notes, description_so_far: about.description },
  });
  const questions = answer.questions.slice(0, 3).flatMap((q) => {
    const checked = cleanQuestions([{ id: newQuestionId(), label: q.label, type: q.type, options: q.choices, required: q.required }]);
    return typeof checked === "string" ? [] : checked;
  });
  return { draft: { description: answer.description.trim().slice(0, 1000), questions }, usage };
}

import "server-only";
import { features, type Feature } from "@/lib/features";
import { PLANS, type PlanInfo } from "@/lib/plans";
import { SUPPORT_ANSWERS, type AnswerGroup } from "@/lib/support-answers";
import { aiReady } from "./ai/client";

/*
 * What the site says CalBuz can do, without what isn't switched on: the AI features stay out until there is a key
 * for them (docs/ai.md). Most of these pages are made when the site is built, so a new key shows after a deploy.
 */

export const liveFeatures = (): Feature[] => features.filter((f) => f.needs !== "ai" || aiReady());

export const livePlans = (): PlanInfo[] =>
  PLANS.map(({ aiPoints = [], ...p }) => (aiReady() ? { ...p, points: [p.points[0], ...aiPoints, ...p.points.slice(1)] } : p));

export const liveAnswers = (): AnswerGroup[] =>
  SUPPORT_ANSWERS.map((g) => ({ ...g, answers: g.answers.filter((a) => a.needs !== "ai" || aiReady()) }));

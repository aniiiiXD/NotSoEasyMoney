import { QUESTION_IDS, type PersonalityQuestionId } from "./personality.ts";

/**
 * The 10 statements shown in the short quiz: two each for how social, caring,
 * organised and calm someone is, plus one for imagination and one for
 * adventure. All are phrased positively. The other 10 stay in the database as
 * "skipped", so matching still works; members who answered all 20 keep them.
 */
export const SHORT_QUIZ_IDS: readonly PersonalityQuestionId[] = [
  "talk_at_parties", "keep_in_background",
  "sympathize_feelings", "feel_emotions",
  "chores_right_away", "like_order",
  "mood_swings", "relaxed",
  "vivid_imagination", "travel_alone",
];

/** QUIZ_MODE=full shows all 20; anything else (the default) shows the short 10. */
export function quizQuestionIds(env: Record<string, string | undefined> = process.env): readonly PersonalityQuestionId[] {
  return env.QUIZ_MODE?.trim().toLowerCase() === "full" ? QUESTION_IDS : SHORT_QUIZ_IDS;
}

/**
 * Members who skipped the quiz are still matched on gender, age and who they
 * want to meet, ranked below everyone who answered. MATCH_WITHOUT_ANSWERS=false
 * turns this off (the quiz is then required again).
 */
export function matchWithoutAnswers(env: Record<string, string | undefined> = process.env): boolean {
  return env.MATCH_WITHOUT_ANSWERS?.trim().toLowerCase() !== "false";
}

/**
 * A person with this many unanswered hellos stops being shown to new people,
 * so one popular member is not offered to everyone at once. They are still
 * shown to anyone they already said hello to. MAX_PENDING_HELLOS=0 turns the
 * limit off.
 */
export function maxPendingHellos(env: Record<string, string | undefined> = process.env): number {
  const raw = env.MAX_PENDING_HELLOS?.trim();
  if (raw === undefined || raw === "") return 3;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 1000 ? n : 3;
}

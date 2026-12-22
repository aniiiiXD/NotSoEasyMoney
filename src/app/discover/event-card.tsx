import { answerMoodIndigo, savePhone } from "@/lib/event-actions";
import type { EventState } from "@/lib/event";

const box = { margin: 0, padding: "14px 16px", border: "1px solid #dfe5e1", borderRadius: 8, background: "#fff", display: "grid", gap: 10 } as const;
const btn = { minHeight: 40, padding: "0 16px", border: "1px solid #2f5d50", borderRadius: 6, background: "#2f5d50", color: "#fff", font: "inherit", fontWeight: 600, cursor: "pointer" } as const;
const btnLight = { ...btn, background: "#fff", color: "#2f5d50" } as const;

export default function EventCard({ state }: { state: EventState }) {
  const needPhone = state.attending === true && !state.hasPhone;
  const line = state.attending === true
    ? "You are going. If your match is going too, you both get each other’s WhatsApp number."
    : state.attending === false
      ? "You are not going, so you chat here on Mystery Match. You can change this any time."
      : "Going to Mood Indigo? When you and your match both say hello, you swap WhatsApp numbers. Not going? You chat here.";
  return <section style={{ display: "grid", gap: 10, margin: "0 0 18px" }} aria-label="Mood Indigo special">
    <div style={{ padding: "16px 18px", borderRadius: 10, background: "#2f5d50", color: "#fff", display: "grid", gap: 6 }}>
      <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: ".08em", opacity: .85 }}>MOOD INDIGO SPECIAL · TILL 25 DEC</span>
      <strong style={{ fontSize: 20, lineHeight: 1.25 }}>Match here. Talk on WhatsApp.</strong>
      <span style={{ fontSize: 15, lineHeight: 1.45, opacity: .95 }}>{line}</span>
    </div>
    {state.attending === null && <form action={answerMoodIndigo} style={box}>
      <strong>Are you going to Mood Indigo?</strong>
      <span style={{ display: "flex", gap: 8 }}><button style={btn} type="submit" name="attending" value="yes">Yes, I am going</button><button style={btnLight} type="submit" name="attending" value="no">No</button></span>
    </form>}
    {state.attending !== null && <form action={answerMoodIndigo} style={{ margin: 0 }}>
      <button style={{ background: "none", border: 0, padding: 0, color: "#2f5d50", font: "inherit", fontSize: 14, textDecoration: "underline", cursor: "pointer" }} type="submit" name="attending" value={state.attending ? "no" : "yes"}>{state.attending ? "I am not going" : "I am going after all"}</button>
    </form>}
    {needPhone && <form action={savePhone} style={box}>
      <strong>Add your WhatsApp number</strong>
      <span style={{ fontSize: 14, color: "#5d625f" }}>Your match can only get your number if you add it. Only people you both said hello to can see it.</span>
      <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input name="phone" type="tel" inputMode="numeric" required maxLength={16} pattern="\+?(91)?[6-9][0-9]{9}" placeholder="10-digit number" autoComplete="tel-national" style={{ minHeight: 40, padding: "0 12px", border: "1px solid #cfd6d2", borderRadius: 6, font: "inherit", flex: "1 1 160px" }} />
        <button style={btn} type="submit">Save</button>
      </span>
    </form>}
  </section>;
}

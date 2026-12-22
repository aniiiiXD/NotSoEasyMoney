import { answerMoodIndigo, savePhone } from "@/lib/event-actions";
import type { EventState } from "@/lib/event";

const btn = { minHeight: 40, padding: "0 16px", border: "1px solid #2f5d50", borderRadius: 6, background: "#2f5d50", color: "#fff", font: "inherit", fontWeight: 600, cursor: "pointer" } as const;
const modalBox = { maxWidth: 380, width: "100%", padding: 22, borderRadius: 10, background: "#fff", display: "grid", gap: 12, margin: 0 } as const;
const btnLight = { ...btn, background: "#fff", color: "#2f5d50" } as const;

export default function EventCard({ state }: { state: EventState }) {
  const needPhone = state.attending === true && !state.hasPhone;
  return <section style={{ display: "grid", gap: 10, margin: "0 0 18px" }} aria-label="Mood Indigo special">
    <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: "#2f5d50" }}><strong>Until 25 Dec, we are matching you guys on WhatsApp directly. After that, you chat here.</strong></p>
    {state.attending !== null && <form action={answerMoodIndigo} style={{ margin: 0 }}>
      <button style={{ background: "none", border: 0, padding: 0, color: "#2f5d50", font: "inherit", fontSize: 14, textDecoration: "underline", cursor: "pointer" }} type="submit" name="attending" value={state.attending ? "no" : "yes"}>{state.attending ? "Switch to chat here" : "Switch to WhatsApp"}</button>
    </form>}
    {(state.attending === null || needPhone) && <div role="dialog" aria-modal="true" aria-label="Choose how to talk" style={{ position: "fixed", inset: 0, zIndex: 60, display: "grid", placeItems: "center", background: "rgba(0,0,0,.45)", padding: 20 }}>
      {state.attending === null && <form action={answerMoodIndigo} style={modalBox}>
      <strong>Use WhatsApp for your matches?</strong>
      <span style={{ fontSize: 14, color: "#5d625f" }}>When you and a match both say hello, you swap WhatsApp numbers. Say No to chat here instead.</span>
      <span style={{ display: "flex", gap: 8 }}><button style={btn} type="submit" name="attending" value="yes">Yes, use WhatsApp</button><button style={btnLight} type="submit" name="attending" value="no">No, chat here</button></span>
    </form>}
      {state.attending !== null && needPhone && <form action={savePhone} style={modalBox}>
      <strong>Add your WhatsApp number</strong>
      <span style={{ fontSize: 14, color: "#5d625f" }}>Your match can only get your number if you add it. Only people you both said hello to can see it.</span>
      <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input name="phone" type="tel" inputMode="numeric" required maxLength={16} pattern="\+?(91)?[6-9][0-9]{9}" placeholder="10-digit number" autoComplete="tel-national" style={{ minHeight: 40, padding: "0 12px", border: "1px solid #cfd6d2", borderRadius: 6, font: "inherit", flex: "1 1 160px" }} />
        <button style={btn} type="submit">Save</button>
      </span>
    </form>}
    </div>}
  </section>;
}

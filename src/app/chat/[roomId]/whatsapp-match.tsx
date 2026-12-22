import Link from "next/link";
import { savePhone } from "@/lib/event-actions";
import type { MatchContact } from "@/lib/event";

export default function WhatsAppMatch({ contact }: { contact: MatchContact }) {
  const wrap = { maxWidth: 520, margin: "40px auto", padding: "0 20px", display: "grid", gap: 14, color: "#242423" } as const;
  const btn = { display: "inline-block", minHeight: 44, padding: "12px 18px", borderRadius: 6, background: "#2f5d50", color: "#fff", font: "inherit", fontWeight: 600, textDecoration: "none", border: 0, cursor: "pointer" } as const;
  if (!contact.myPhone) return <main style={wrap}>
    <h1 style={{ margin: 0 }}>It’s a match with {contact.alias}.</h1>
    <p>Add your WhatsApp number to get theirs. They will get yours too.</p>
    <form action={savePhone} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <input name="phone" type="tel" inputMode="numeric" required maxLength={16} pattern="\+?(91)?[6-9][0-9]{9}" placeholder="10-digit number" autoComplete="tel-national" style={{ minHeight: 44, padding: "0 12px", border: "1px solid #cfd6d2", borderRadius: 6, font: "inherit", flex: "1 1 180px" }} />
      <button style={btn} type="submit">Save and show theirs</button>
    </form>
  </main>;
  const phone = contact.theirPhone!;
  const lines = [
    "Hi! We matched on Mystery Match 🙂",
    "Hey! Any plans for the concert?",
    "Hi, what are you up to right now?",
    "Which day are you coming to Mood Indigo?",
    "Which show are you most excited for?",
    "Hey! Want to grab a coffee near the fest?",
  ];
  const link = (text: string) => `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
  const chip = { display: "block", padding: "12px 14px", border: "1px solid #cfd6d2", borderRadius: 8, background: "#fff", color: "#242423", textDecoration: "none" } as const;
  return <main style={wrap}>
    <h1 style={{ margin: 0 }}>It’s a match with {contact.alias}.</h1>
    <p style={{ margin: 0 }}>Pick a line. WhatsApp opens with their number and the line already typed. Just press send.</p>
    <p style={{ fontSize: 26, margin: 0, letterSpacing: ".02em" }}>+91 {phone.slice(0, 5)} {phone.slice(5)}</p>
    <div style={{ display: "grid", gap: 8 }}>
      {lines.map((text) => <a key={text} style={chip} href={link(text)} target="_blank" rel="noopener noreferrer">{text}</a>)}
    </div>
    <a style={btn} href={`https://wa.me/91${phone}`} target="_blank" rel="noopener noreferrer">Open WhatsApp, I’ll write my own</a>
    <p style={{ fontSize: 14, color: "#5d625f" }}>Be kind. Meet in a public place. If someone makes you feel unsafe, <Link href="/support">tell us</Link>.</p>
    <Link href="/discover">Back to Discover</Link>
  </main>;
}

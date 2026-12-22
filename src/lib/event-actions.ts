"use server";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";

export async function answerMoodIndigo(formData: FormData): Promise<void> {
  const userId = (await auth())?.user?.id;
  if (!userId) return;
  const attending = formData.get("attending") === "yes" ? 1 : 0;
  await getDb().query("UPDATE app_users SET mood_indigo = $2 WHERE user_id = $1", [userId, attending]);
  revalidatePath("/discover");
}

export async function savePhone(formData: FormData): Promise<void> {
  const userId = (await auth())?.user?.id;
  if (!userId) return;
  const phone = normalizePhone(formData.get("phone"));
  if (!phone) return;
  await getDb().query("UPDATE app_users SET phone = $2 WHERE user_id = $1", [userId, phone]);
  revalidatePath("/discover");
  revalidatePath("/chat", "layout");
}

"use client";
import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { setPhoto } from "@/app/actions";

async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" });
  const side = Math.min(img.width, img.height), out = Math.min(480, side);
  const canvas = Object.assign(document.createElement("canvas"), { width: out, height: out });
  canvas.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, out, out);
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("empty"))), "image/jpeg", 0.82));
}

export function PhotoInput({ gym, member, has }: { gym: string; member: string; has: boolean }) {
  const [state, set] = useState<"" | "busy" | string>("");
  const router = useRouter();
  async function pick(file?: File) {
    if (!file) return;
    set("busy");
    try {
      const db = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
      const path = `${gym}/${member}/${crypto.randomUUID()}.jpg`;
      const up = await db.storage.from("member-photos").upload(path, await shrink(file), { contentType: "image/jpeg" });
      if (up.error) throw up.error;
      const r = await setPhoto(member, path);
      if (r.error) throw new Error(r.error);
      set(""); router.refresh();
    } catch { set("The photo did not upload. Try another photo or check your connection"); }
  }
  return (
    <div>
      <label className="btn plain" style={{ position: "relative" }}>{state === "busy" ? "Uploading" : has ? "Change photo" : "Add photo"}
        <input type="file" accept="image/*" disabled={state === "busy"} onChange={(e) => pick(e.target.files?.[0])}
          style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }} /></label>
      {state && state !== "busy" && <p className="note bad" role="alert">{state}</p>}
    </div>
  );
}

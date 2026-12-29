"use client";
import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";
import { checkIn, checkInCard, findMembers } from "@/app/actions";
import { rupees, statusText, time } from "@/lib/format";
import type { CheckInResult, MemberRow } from "@/lib/types";
import { Plate } from "./plate";

function Camera({ onCode, onError }: { onCode: (t: string) => void; onError: (m: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef({ onCode, onError });
  cb.current = { onCode, onError };
  useEffect(() => {
    let stream: MediaStream | undefined, timer: ReturnType<typeof setInterval> | undefined, stopped = false;
    const canvas = document.createElement("canvas");
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        timer = setInterval(() => {
          if (!v.videoWidth) return;
          const scale = Math.min(1, 640 / v.videoWidth);
          canvas.width = v.videoWidth * scale; canvas.height = v.videoHeight * scale;
          const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
          ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
          const code = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
          if (code?.data) { clearInterval(timer); cb.current.onCode(code.data.split("/").pop() ?? ""); }
        }, 200);
      } catch { if (!stopped) cb.current.onError("The camera is blocked. Allow it in your browser, or use the phone number"); }
    })();
    return () => { stopped = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return <video ref={video} className="camera" muted playsInline aria-label="Camera view for scanning a member QR code" />;
}

function headline(r: CheckInResult) {
  if (r.result === "already") return "Already checked in";
  if (r.result === "in") return "Checked in";
  return { expired: "Plan expired", frozen: "Plan is frozen", upcoming: "Plan has not started", none: "No plan", active: "", expiring: "" }[r.status];
}

export function CheckInDesk({ canSell }: { canSell: boolean }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<MemberRow[] | null>(null);
  const [result, setResult] = useState<CheckInResult | null>(null);
  const [error, setError] = useState("");
  const [scan, setScan] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (q.trim().length < 3) { setFound(null); return; }
    let stale = false;
    const t = setTimeout(() => findMembers(q).then((r) => { if (!stale) setFound(r); }, () => { if (!stale) setError("No connection. Try again"); }), 200);
    return () => { stale = true; clearTimeout(t); };
  }, [q]);

  async function run(call: () => ReturnType<typeof checkIn>) {
    if (busy) return;
    setBusy(true); setError(""); setScan(false);
    try {
      const r = await call();
      if (r.ok) { setResult(r.ok); setQ(""); setFound(null); } else setError(r.error ?? "");
    } catch { setError("No connection. Try again"); }
    setBusy(false);
    box.current?.focus();
  }
  const tone = result && (result.result === "blocked" ? result.status : (result.due_paise ?? 0) > 0 ? "expiring" : result.status);

  return (
    <div className="stack">
      <label>Phone number or name
        <input ref={box} className="desk-search" value={q} autoFocus autoComplete="off" onChange={(e) => { setQ(e.target.value); setResult(null); setError(""); }} />
      </label>
      {error && <p className="note bad" role="alert">{error}</p>}
      {found && (found.length ? (
        <ul className="list">{found.map((m) => (
          <li key={m.id}><Plate name={m.name} status={m.status} daysLeft={m.days_left} />
            <div className="grow"><b>{m.name}</b><div className="small soft num">{m.phone}</div></div>
            <span className={`status small s-${m.status}`}>{statusText(m)}</span>
            <button disabled={busy} onClick={() => run(() => checkIn(m.id, "phone"))} aria-label={`Check in ${m.name}`}>Check in</button></li>))}
        </ul>
      ) : <p className="empty">No member matches “{q}”. {canSell && <a href="/members/new">Add a new member</a>}</p>)}
      {result && tone && (
        <section className={`verdict s-${tone}`} role="status">
          <Plate name={result.name} status={result.status} daysLeft={result.days_left} size={112} />
          <div className="grow stack" style={{ gap: ".4rem" }}>
            <h2>{headline(result)}</h2>
            <p><b>{result.name}</b>{result.at && `, ${time(result.at)}`}</p>
            <p>{statusText(result)}{(result.due_paise ?? 0) > 0 && <>. <b>{rupees(result.due_paise!)} due</b></>}</p>
            <div className="row">
              {canSell && result.result === "blocked" && result.status !== "frozen" && <a className="btn" href={`/members/${result.id}/plan`}>Renew plan</a>}
              {canSell && (result.status === "frozen" || (result.due_paise ?? 0) > 0) && <a className="btn" href={`/members/${result.id}`}>{result.status === "frozen" ? "Open profile" : "Take payment"}</a>}
              {result.result === "blocked" && <button className="plain" disabled={busy} onClick={() => run(() => checkIn(result.id, "phone", true))}>Let in anyway</button>}
            </div>
          </div>
        </section>
      )}
      {scan
        ? <div className="stack"><Camera onCode={(t) => run(() => checkInCard(t))} onError={(m) => { setError(m); setScan(false); }} /><div><button className="plain" onClick={() => setScan(false)}>Stop camera</button></div></div>
        : <div><button className="plain" onClick={() => { setResult(null); setError(""); setScan(true); }}>Scan member QR code</button></div>}
    </div>
  );
}

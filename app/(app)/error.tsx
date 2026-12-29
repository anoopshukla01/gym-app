"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <><h1>This page did not load</h1><p>Check your internet connection, then try again. Nothing you saved earlier is lost.</p><button onClick={reset}>Try again</button></>;
}

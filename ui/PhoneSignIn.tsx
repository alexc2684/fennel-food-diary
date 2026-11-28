"use client";

import { useState } from "react";

export function PhoneSignIn({ issuer, message }: { issuer: string; message: string }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "manual">("idle");
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(issuer);
      setCopyState("copied");
    } catch {
      setCopyState("manual");
    }
  }
  return (
    <>
      <p>In Safari or on a device where you’re signed in to ChatGPT, open the code page and choose <strong>Create sign-in code</strong>.</p>
      <div className="phone-links">
        <a className="text-action" href={issuer} target="_blank" rel="noopener noreferrer">Open code page</a>
        <button type="button" className="text-action" onClick={copyLink}>Copy link for Safari</button>
      </div>
      {copyState === "copied" && <p role="status">Link copied. Paste it in Safari.</p>}
      {copyState === "manual" && <label>Copy this link into Safari<input readOnly value={issuer} onFocus={e => e.currentTarget.select()} /></label>}
      <form method="post" action="/auth/phone">
        <label htmlFor="phone-code">Enter your Fennel code</label>
        <input id="phone-code" name="code" type="text" autoCapitalize="characters" autoCorrect="off"
          spellCheck={false} autoComplete="one-time-code" required maxLength={64}
          placeholder="XXXX-XXXX-XXXX-XXXX" aria-describedby="phone-hint" />
        <p id="phone-hint">The code expires in five minutes.</p>
        {message && <p className="error" role="alert">{message}</p>}
        <button type="submit" className="primary">Open my diary</button>
      </form>
    </>
  );
}

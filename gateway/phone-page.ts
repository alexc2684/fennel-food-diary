/** The only interpolated value is a freshly generated 16-character base32 code. */
export function phonePage(code?: string) {
  const copyScript = "const b=document.querySelector('#copy'),c=document.querySelector('#code');b?.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(c.value);b.textContent='Copied'}catch{c.focus();c.select();b.textContent='Select Copy to continue'}})";
  const nonce = crypto.randomUUID();
  const content = code
    ? `<h1>Your sign-in code</h1><p>In your Fennel app, choose <strong>Use a sign-in code</strong> and enter this code within five minutes.</p>
       <label for="code">Fennel sign-in code</label><input id="code" readonly spellcheck="false" value="${code.match(/.{4}/g)!.join("-")}">
       <button id="copy" type="button">Copy code</button>
       <p class="note">This code opens your private diary. Use it only on your own device.</p>
       <a href="/web/phone">Get a new code</a><script nonce="${nonce}">${copyScript}</script>`
    : `<h1>Sign in on your phone</h1><p>Create a one-time code for your Fennel Home Screen app. Enter it on the device where you want to open your diary.</p>
       <form action="/web/phone" method="post"><button>Create sign-in code</button></form>`;
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Phone sign-in · Fennel</title>
    <style>body{margin:0;background:#f6f8f3;color:#213526;font:1rem/1.5 system-ui,sans-serif}main{margin:9vh auto;padding:1.6rem;max-width:27rem}header{font-weight:750;color:#36553c}h1{font:2.3rem/1.1 Georgia,serif;margin:1.6rem 0 .7rem}label{display:block;font-weight:600;margin:1.4rem 0 .35rem}input{display:block;width:100%;box-sizing:border-box;font:1.3rem/1.5 ui-monospace,monospace;padding:.65rem;border:1px solid #a9b7a6;border-radius:.5rem;color:inherit;background:white}button{font:600 1rem system-ui;color:white;background:#274d36;padding:.85rem 1.25rem;border:none;border-radius:.6rem;margin:.85rem 0;cursor:pointer}.note{font-size:.92rem}a{color:#274d36}</style>
    </head><body><main><header>Fennel.</header>${content}</main></body></html>`, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      // The issuance form needs an Origin on same-origin POST navigations.
      "Referrer-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
    },
  });
}

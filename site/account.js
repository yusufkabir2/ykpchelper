// Accounts: sign up / sign in with email and password (Supabase Auth), and saved builds +
// wishlist synced to the account so they show on every device.
// Talks to Supabase's REST endpoints with fetch, so there's no extra library to load.
// If site/config.js has no Supabase project yet, nothing here shows.
(function () {
  "use strict";
  const Y = window.YK;
  const CFG = window.YK_CONFIG || {};
  const URL_ = (CFG.SUPABASE_URL || "").replace(/\/$/, "");
  const KEY = CFG.SUPABASE_ANON_KEY || "";
  if (!Y || !URL_ || !KEY) return;

  const { el, toast, store } = Y;
  const SYNC_KEYS = ["pcb-saved", "pcb-wish"];
  const SESSION = "pcb-session";
  let session = store.get(SESSION, null); // { access_token, refresh_token, expires_at, user: { id, email } }

  // ---------- Supabase Auth ----------
  async function auth(path, body, token) {
    const res = await fetch(`${URL_}/auth/v1/${path}`, {
      method: body ? "POST" : "GET",
      headers: { apikey: KEY, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(friendlyError(data));
    return data;
  }
  function friendlyError(d) {
    const m = String(d.msg || d.error_description || d.message || d.error || "Something went wrong");
    if (/invalid login/i.test(m)) return "That email and password don't match an account.";
    if (/not confirmed/i.test(m)) return "Please confirm your email first. Check your inbox for the link we sent.";
    if (/already registered|already exists/i.test(m)) return "There's already an account with that email. Try signing in.";
    if (/password.*(at least|short|weak)/i.test(m)) return "Please use a longer password (at least 8 characters).";
    if (/database error saving new user/i.test(m)) return "That username is taken. Try another.";
    if (/rate limit|too many/i.test(m)) return "Too many tries. Please wait a minute and try again.";
    return m;
  }
  function setSession(s) {
    session = s && s.access_token ? {
      access_token: s.access_token, refresh_token: s.refresh_token,
      expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (Number(s.expires_in) || 3600),
      user: s.user ? { id: s.user.id, email: s.user.email, username: s.user.user_metadata?.username || session?.user?.username } : session?.user,
    } : null;
    if (session) store.set(SESSION, session); else { try { localStorage.removeItem(SESSION); } catch { /* ignore */ } }
    renderButton();
  }
  async function token() {
    if (!session) return null;
    if (session.expires_at - 60 > Date.now() / 1000) return session.access_token;
    try { setSession(await auth("token?grant_type=refresh_token", { refresh_token: session.refresh_token })); }
    catch { setSession(null); toast("You've been signed out. Please sign in again."); return null; }
    return session?.access_token || null;
  }
  const redirectTo = () => `${location.origin}${location.pathname}`;

  // Links in Supabase emails (confirm email, reset password) come back with the session in the URL hash.
  // Read it before the page's router sees the hash.
  const hash = new URLSearchParams(location.hash.slice(1));
  let recovery = false;
  if (hash.get("access_token")) {
    recovery = hash.get("type") === "recovery";
    setSession({ access_token: hash.get("access_token"), refresh_token: hash.get("refresh_token"), expires_in: hash.get("expires_in") });
    history.replaceState(null, "", location.pathname + location.search + "#/");
  } else if (hash.get("error_description")) {
    history.replaceState(null, "", location.pathname + location.search + "#/");
    setTimeout(() => toast(`That link didn't work: ${hash.get("error_description")}. Please try again.`), 300);
  }

  // ---------- Sync saved builds and wishlist ----------
  const rawSet = store.set.bind(store);
  let pushTimer = null;
  store.set = (key, value) => {
    rawSet(key, value);
    if (session && SYNC_KEYS.includes(key)) { rawSet("pcb-dirty", true); clearTimeout(pushTimer); pushTimer = setTimeout(push, 800); }
  };
  async function rest(method, query = "", body) {
    const t = await token();
    if (!t) throw new Error("signed out");
    const res = await fetch(`${URL_}/rest/v1/user_data${query}`, {
      method,
      headers: { apikey: KEY, Authorization: `Bearer ${t}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`sync ${res.status}`);
    return method === "GET" ? res.json() : null;
  }
  async function rpc(name, args, auth_ = false) {
    const t = auth_ ? await token() : null;
    const res = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(args || {}) });
    if (!res.ok) throw new Error(`rpc ${res.status}`);
    return res.status === 204 ? null : res.json();
  }
  const USERNAME = /^[a-z0-9_]{3,20}$/;
  const cleanName = (n) => String(n || "").trim().replace(/^@/, "").toLowerCase();
  async function loadProfile() {
    try {
      const t = await token();
      const res = await fetch(`${URL_}/rest/v1/profiles?select=username&id=eq.${session.user.id}`, { headers: { apikey: KEY, Authorization: `Bearer ${t}` } });
      const rows = res.ok ? await res.json() : [];
      session.user.username = rows[0]?.username || null;
      setSession(session);
      if (!session.user.username) setTimeout(usernameForm, 300); // accounts made before usernames existed
    } catch { /* offline */ }
  }
  async function saveUsername(raw) {
    const name = cleanName(raw);
    if (!USERNAME.test(name)) throw new Error("Usernames are 3–20 letters, numbers or underscores.");
    const t = await token();
    const res = await fetch(`${URL_}/rest/v1/profiles?on_conflict=id`, {
      method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${t}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ id: session.user.id, username: name }),
    });
    if (res.status === 409) throw new Error("That username is taken. Try another.");
    if (!res.ok) throw new Error("Couldn't save the username. Please try again.");
    session.user.username = name; setSession(session);
  }

  async function push() {
    if (!session) return;
    try {
      await rest("POST", "?on_conflict=user_id", { user_id: session.user.id, saved: store.get("pcb-saved", []), wish: store.get("pcb-wish", []), updated_at: new Date().toISOString() });
      rawSet("pcb-dirty", false);
    } catch { /* stays dirty; tried again on the next change or page load */ }
  }
  // Merge two lists of saved builds by id, keeping whichever copy was edited last.
  function mergeSaved(a, b) {
    const byId = new Map();
    for (const s of [...a, ...b]) { const o = byId.get(s.id); if (!o || (s.updatedAt || "") > (o.updatedAt || "")) byId.set(s.id, s); }
    return [...byId.values()].sort((x, y) => (y.updatedAt || "").localeCompare(x.updatedAt || ""));
  }
  async function pull({ merge }) {
    try {
      const rows = await rest("GET", `?select=saved,wish&user_id=eq.${session.user.id}`);
      const remote = rows[0] || { saved: [], wish: [] };
      const local = { saved: store.get("pcb-saved", []), wish: store.get("pcb-wish", []) };
      // First sign-in on this device (or offline edits): combine both. Otherwise the account is the source of truth.
      const useBoth = merge || store.get("pcb-dirty", false);
      rawSet("pcb-saved", useBoth ? mergeSaved(local.saved, remote.saved) : remote.saved);
      rawSet("pcb-wish", useBoth ? [...new Set([...local.wish, ...remote.wish])].slice(0, 50) : remote.wish);
      window.dispatchEvent(new Event("yk:synced"));
      if (useBoth || !rows[0]) await push();
    } catch { /* offline: keep what's in this browser */ }
  }

  // ---------- Header button + dialog ----------
  const top = document.querySelector(".top-right");
  const btn = el("button", "account-btn");
  btn.type = "button";
  top.insertBefore(btn, top.firstChild);
  function renderButton() {
    btn.textContent = "";
    if (session?.user?.email) {
      const name = session.user.username;
      btn.append(el("span", "avatar", (name || session.user.email)[0].toUpperCase()));
      if (name) btn.append(el("span", "account-name", name));
      btn.setAttribute("aria-label", `Account: ${name || session.user.email}`);
    } else { btn.append("Sign in"); btn.setAttribute("aria-label", "Sign in or create an account"); }
  }
  renderButton();

  const dlg = el("dialog", "account-dialog");
  document.body.append(dlg);
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

  function field(label, type, name, auto) {
    const l = el("label", null, label);
    const i = el("input"); i.type = type; i.name = name; i.required = true; i.autocomplete = auto;
    if (type === "password") i.minLength = 8;
    if (name === "username") { i.minLength = 3; i.maxLength = 20; i.pattern = "@?[A-Za-z0-9_]{3,20}"; i.title = "3–20 letters, numbers or underscores"; i.autocapitalize = "none"; i.spellcheck = false; }
    l.append(i); return l;
  }
  function form(title, intro, fields, submitText, onSubmit, links = []) {
    dlg.textContent = "";
    const f = el("form");
    f.append(el("h3", null, title));
    if (intro) f.append(el("p", "muted", intro));
    for (const x of fields) f.append(x);
    const err = el("p", "form-error"); err.hidden = true;
    const ok = el("p", "form-ok"); ok.hidden = true;
    const submit = el("button", "primary", submitText); submit.type = "submit";
    const close = el("button", "link", "Close"); close.type = "button"; close.addEventListener("click", () => dlg.close());
    const actions = el("div", "dialog-actions"); actions.append(close, submit);
    f.append(err, ok, actions);
    if (links.length) { const p = el("p", "account-links"); for (const [text, fn] of links) { const a = el("button", "link", text); a.type = "button"; a.addEventListener("click", fn); p.append(a); } f.append(p); }
    f.addEventListener("submit", async (e) => {
      e.preventDefault(); err.hidden = ok.hidden = true; submit.disabled = true;
      try { const msg = await onSubmit(Object.fromEntries(new FormData(f))); if (msg) { ok.textContent = msg; ok.hidden = false; } }
      catch (x) { err.textContent = x.message; err.hidden = false; }
      finally { submit.disabled = false; }
    });
    dlg.append(f);
    if (!dlg.open) dlg.showModal();
    f.querySelector("input")?.focus();
  }

  const signInForm = () => form("Sign in", "Your saved builds and wishlist follow you to any device.",
    [field("Email", "email", "email", "email"), field("Password", "password", "password", "current-password")], "Sign in",
    async ({ email, password }) => {
      setSession(await auth("token?grant_type=password", { email, password }));
      dlg.close(); toast("Signed in. Your builds are syncing."); await pull({ merge: true }); await loadProfile();
    },
    [["Create an account", signUpForm], ["Forgot password?", resetForm]]);

  const signUpForm = () => form("Create an account", "We only store your email and the builds you save.",
    [field("Username", "text", "username", "username"), field("Email", "email", "email", "email"), field("Password (8+ characters)", "password", "password", "new-password")], "Create account",
    async ({ username, email, password }) => {
      const name = cleanName(username);
      if (!USERNAME.test(name)) throw new Error("Usernames are 3–20 letters, numbers or underscores.");
      if (await rpc("username_available", { name }).catch(() => true) === false) throw new Error("That username is taken. Try another.");
      const d = await auth(`signup?redirect_to=${encodeURIComponent(redirectTo())}`, { email, password, data: { username: name } });
      if (d.access_token) { setSession(d); dlg.close(); toast("Account created."); await pull({ merge: true }); return; }
      return "Nearly done: we've emailed you a link. Click it to confirm your email, then you're signed in.";
    },
    [["I already have an account", signInForm]]);

  const resetForm = () => form("Reset your password", "We'll email you a link to set a new one.",
    [field("Email", "email", "email", "email")], "Send link",
    async ({ email }) => {
      await auth(`recover?redirect_to=${encodeURIComponent(redirectTo())}`, { email });
      return "If there's an account with that email, a reset link is on its way.";
    },
    [["Back to sign in", signInForm]]);

  const usernameForm = () => form("Choose a username", "This is the name shown on your account.",
    [field("Username", "text", "username", "username")], "Save username",
    async ({ username }) => { await saveUsername(username); dlg.close(); toast(`You're @${session.user.username}.`); });

  const newPasswordForm = () => form("Choose a new password", null,
    [field("New password (8+ characters)", "password", "password", "new-password")], "Save password",
    async ({ password }) => {
      const t = await token();
      const res = await fetch(`${URL_}/auth/v1/user`, { method: "PUT", headers: { apikey: KEY, Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      if (!res.ok) throw new Error(friendlyError(await res.json().catch(() => ({}))));
      dlg.close(); toast("Password updated. You're signed in.");
    });

  function accountPanel() {
    dlg.textContent = "";
    const box = el("div", "account-panel");
    const change = el("button", "link", session.user.username ? "Change username" : "Choose a username");
    change.addEventListener("click", usernameForm);
    box.append(el("h3", null, session.user.username ? `@${session.user.username}` : "Your account"), el("p", "muted", `Signed in as ${session.user.email}`), change,
      el("p", null, `${store.get("pcb-saved", []).length} saved builds, synced to your account.`));
    const out = el("button", "ghost", "Sign out");
    out.addEventListener("click", async () => {
      try { await auth("logout", {}, session.access_token); } catch { /* signed out locally anyway */ }
      setSession(null); dlg.close(); toast("Signed out. Your builds stay in this browser too.");
    });
    const del = el("button", "link danger", "Delete my account");
    let armed = false;
    del.addEventListener("click", async () => {
      if (!armed) { armed = true; del.textContent = "Tap again to permanently delete your account and synced builds"; return; }
      try {
        const t = await token();
        const res = await fetch(`${URL_}/rest/v1/rpc/delete_my_account`, { method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: "{}" });
        if (!res.ok) throw new Error();
        setSession(null); dlg.close(); toast("Your account has been deleted.");
      } catch { toast("Couldn't delete the account. Please email ykpchelper@gmail.com and we'll do it."); }
    });
    const close = el("button", "primary", "Done"); close.addEventListener("click", () => dlg.close());
    const actions = el("div", "dialog-actions"); actions.append(out, close);
    box.append(actions, del);
    dlg.append(box);
    if (!dlg.open) dlg.showModal();
  }

  btn.addEventListener("click", () => (session ? accountPanel() : signInForm()));

  // ---------- Start ----------
  if (session) {
    if (!session.user) auth("user", null, session.access_token).then((u) => { session.user = { id: u.id, email: u.email, username: u.user_metadata?.username }; setSession(session); return pull({ merge: true }); }).then(loadProfile).catch(() => setSession(null));
    else pull({ merge: false }).then(loadProfile);
  }
  if (recovery) setTimeout(newPasswordForm, 300);
  else if (hash.get("type") === "signup") setTimeout(() => toast("Email confirmed. You're signed in."), 300);
})();

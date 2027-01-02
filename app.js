/* ==========================================================================
   SICH Typing Competition — Upgraded Application Logic
   100% compatible with existing Supabase schema (setup.sql & config.js).
   ========================================================================== */

const db = (typeof supabase !== "undefined" && typeof SUPABASE_URL !== "undefined")
  ? supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
  : null;

const app = document.getElementById("app");
const navLinksEl = document.getElementById("nav-links");
const navActionsEl = document.getElementById("nav-actions");
const mobileDrawerEl = document.getElementById("mobile-drawer");
const mobileMenuBtn = document.getElementById("mobile-menu-btn");
const tickerBar = document.getElementById("ticker-bar");
const footerLinksEl = document.getElementById("footer-links");
const toastRegion = document.getElementById("toast-region");
const brandBtn = document.getElementById("brand-btn");

let me = null;              // Signed-in user's profile
let test = null;            // Active typing test (official or warm-up)
let soundOn = true;
let audioCtx = null;
let currentView = "overview";
let startSeq = 0;           // Guards against concurrent start() calls
let activeStepIdx = 0;
let activeSnippetIdx = 0;
let lastLeaderboardCode = "";
let adminState = {
  tab: "competitions",
  people: [],
  comps: [],
  tries: [],
  editing: null,
  showForm: false,
  compFilter: "all",
  compSearch: "",
  tryFilter: "all",
  trySearch: "",
};

const WARMUP_PACKS = [
  {
    id: "general",
    label: "General",
    words: [
      "innovation", "student", "focus", "rhythm", "accuracy", "practice", "collab",
      "future", "speed", "design", "steady", "growth", "create", "build", "learn",
      "typing", "simple", "energy", "bright", "strong", "smooth", "clear", "craft",
      "vision", "effort", "talent", "spark", "system", "logic", "dream", "skills"
    ]
  },
  {
    id: "tech",
    label: "Tech & Code",
    words: [
      "function", "deploy", "browser", "server", "python", "script", "client",
      "github", "commit", "branch", "module", "object", "string", "button",
      "window", "screen", "layout", "render", "router", "coding", "syntax",
      "mobile", "kernel", "packet", "schema", "record", "export", "import"
    ]
  },
  {
    id: "sprint",
    label: "Speed Sprint",
    words: [
      "the", "and", "fast", "time", "word", "play", "mind", "hand", "keys",
      "type", "next", "line", "flow", "rank", "best", "plan", "goal", "work",
      "team", "code", "open", "live", "wins", "jump", "move", "keep", "good",
      "true", "more", "high", "zero", "pace", "calm", "sharp", "real"
    ]
  }
];

const HERO_SNIPPETS = [
  { label: "SPEED PACK", text: "Short common words to warm up your finger rhythm before a round.", packId: "sprint" },
  { label: "TECH & CODE", text: "Developer vocabulary: function, deploy, github, commit, schema.", packId: "tech" },
  { label: "ACCURACY", text: "Focus on clean keystrokes first — score is WPM × Accuracy².", packId: "general" }
];

const HOW_IT_WORKS_STEPS = [
  {
    num: "01",
    title: "Create Account",
    eyebrow: "STEP 01 · REGISTRATION",
    heading: "Sign up with your student details",
    body: "Register using your name, father's name, phone number, grade (1–12 or University), username, and password. No email confirmation needed.",
    ctaLabel: "Create Account →",
    action: () => authPage(true)
  },
  {
    num: "02",
    title: "Get Approved",
    eyebrow: "STEP 02 · VERIFICATION",
    heading: "Admin approves competitors before the round",
    body: "Once the SICH organizer verifies and approves your account, your lobby unlocks immediately. You can practice in Warm-up mode while you wait.",
    ctaLabel: "Try Warm-up →",
    action: () => warmupPage("general", 30)
  },
  {
    num: "03",
    title: "Enter Code",
    eyebrow: "STEP 03 · CHECK-IN",
    heading: "Join the live round with the official code",
    body: "Type the competition code announced by the host and press Start. You get one official attempt, and the countdown begins only on your very first keystroke.",
    ctaLabel: "Sign in to Join →",
    action: () => (me ? lobby() : authPage(false))
  },
  {
    num: "04",
    title: "Type & Rank",
    eyebrow: "STEP 04 · RESULTS",
    heading: "Fair server-verified WPM, accuracy & score",
    body: "Results auto-save offline if your connection drops. Once the round closes, open the leaderboard to see final rankings across speed, accuracy, and consistency.",
    ctaLabel: "Practice Now →",
    action: () => warmupPage("sprint", 15)
  }
];

// ---------- Safe DOM & UI Helpers ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "className") el.className = v;
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") el[k] = v;
    else if (k in el && k !== "list" && k !== "form") el[k] = v;
    else el.setAttribute(k, String(v));
  }
  for (const child of children) {
    if (child === undefined || child === null || child === false) continue;
    el.append(child);
  }
  return el;
}

function svgIcon(paths, size = 16) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}

const sunIcon = () => svgIcon([
  "M12 4v2", "M12 18v2", "M4.93 4.93l1.41 1.41", "M17.66 17.66l1.41 1.41",
  "M2 12h2", "M20 12h2", "M4.93 19.07l1.41-1.41", "M17.66 6.34l1.41-1.41",
  "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z"
], 15);

const moonIcon = () => svgIcon([
  "M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z"
], 15);

const btn = (label, onclick, variant = "") =>
  h("button", { type: "button", className: ("btn " + variant).trim(), onclick }, label);

function show(viewName, ...parts) {
  currentView = viewName;
  tickerBar.hidden = viewName !== "overview";
  closeMobileDrawer();
  renderNav();
  app.replaceChildren(...parts);
  window.scrollTo({ top: 0, behavior: "instant" });
}

function toast(text, type = "info") {
  const el = h("div", { className: "toast " + type }, text);
  toastRegion.append(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.2s ease";
    setTimeout(() => el.remove(), 220);
  }, type === "error" ? 4500 : 2800);
}

const say = (text) => toast(text, "error");

function confirmDialog({ title, message, confirmLabel = "Confirm", danger = false }) {
  return new Promise((resolve) => {
    const backdrop = h("div", { className: "modal-backdrop", role: "dialog", "aria-modal": "true" });
    const close = (val) => { backdrop.remove(); resolve(val); };
    const card = h("div", { className: "modal-card" },
      h("h3", {}, title),
      h("p", {}, message),
      h("div", { className: "modal-actions" },
        btn("Cancel", () => close(false), "btn-ghost"),
        btn(confirmLabel, () => close(true), danger ? "btn-danger" : "btn-primary")
      )
    );
    backdrop.onclick = (e) => { if (e.target === backdrop) close(false); };
    backdrop.append(card);
    document.body.append(backdrop);
  });
}

async function ask(request) {
  if (!db) {
    const err = new Error("Database connection unavailable. Please check config.js.");
    say(err.message);
    throw err;
  }
  const { data, error } = await request;
  if (error) { say(error.message); throw error; }
  return data;
}

// ---------- Theme Management ----------
function getTheme() {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function toggleTheme() {
  const next = getTheme() === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  try { localStorage.setItem("sich-theme", next); } catch (_) {}
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", next === "dark" ? "#070a0d" : "#f5f8f9");
  renderNav();
}

function makeThemeButton() {
  const isDark = getTheme() === "dark";
  return h("button", {
    type: "button",
    className: "theme-btn",
    "aria-label": isDark ? "Switch to light mode" : "Switch to dark mode",
    onclick: toggleTheme
  }, isDark ? sunIcon() : moonIcon(), isDark ? "Light" : "Dark");
}

// ---------- Header & Navigation (Single Source of Truth — fixes triple Sign out) ----------
function closeMobileDrawer() {
  mobileDrawerEl.hidden = true;
  mobileMenuBtn.setAttribute("aria-expanded", "false");
}

mobileMenuBtn.onclick = () => {
  const willOpen = mobileDrawerEl.hidden;
  mobileDrawerEl.hidden = !willOpen;
  mobileMenuBtn.setAttribute("aria-expanded", String(willOpen));
};

brandBtn.onclick = () => {
  stopActiveTest();
  if (me?.is_admin) return admin();
  overviewPage();
};

function stopActiveTest() {
  if (test?.timer) clearInterval(test.timer);
  test = null;
}

async function handleSignOut() {
  stopActiveTest();
  if (db) await db.auth.signOut();
  me = null;
  toast("Signed out.", "info");
  overviewPage();
}

function renderNav() {
  const items = me
    ? [
        { id: "overview", label: "Overview", onclick: () => { stopActiveTest(); overviewPage(); } },
        { id: me.is_admin ? "admin" : "lobby", label: me.is_admin ? "Admin" : "Lobby", onclick: () => { stopActiveTest(); me.is_admin ? admin() : lobby(); } },
        { id: "warmup", label: "Warm-up", onclick: () => { stopActiveTest(); warmupPage("general", 30); } },
        { id: "leaderboard", label: "Leaderboard", onclick: () => { stopActiveTest(); leaderboard(lastLeaderboardCode); } }
      ]
    : [
        { id: "overview", label: "Overview", onclick: () => { stopActiveTest(); overviewPage(); } },
        { id: "warmup", label: "Warm-up", onclick: () => { stopActiveTest(); warmupPage("general", 30); } },
        { id: "register", label: "Register", onclick: () => { stopActiveTest(); authPage(true); } }
      ];

  const makePill = (it) => h("button", {
    type: "button",
    className: "nav-pill" + (currentView === it.id ? " active" : ""),
    onclick: it.onclick
  }, it.label);

  navLinksEl.replaceChildren(...items.map(makePill));

  const actionBtn = me
    ? btn("Sign out", handleSignOut, "btn-sm")
    : btn("Sign in", () => { stopActiveTest(); authPage(false); }, "btn-invert btn-sm");

  navActionsEl.replaceChildren(makeThemeButton(), actionBtn);

  mobileDrawerEl.replaceChildren(
    ...items.map(makePill),
    h("div", { className: "drawer-divider" }),
    makeThemeButton(),
    me
      ? btn("Sign out", handleSignOut, "btn-sm btn-block")
      : btn("Sign in", () => { stopActiveTest(); authPage(false); }, "btn-invert btn-sm btn-block")
  );

  footerLinksEl.replaceChildren(
    h("button", { type: "button", className: "footer-link", onclick: () => { stopActiveTest(); overviewPage(); } }, "Overview"),
    h("button", { type: "button", className: "footer-link", onclick: () => { stopActiveTest(); warmupPage("general", 30); } }, "Warm-up"),
    me
      ? h("button", { type: "button", className: "footer-link", onclick: () => { stopActiveTest(); me.is_admin ? admin() : lobby(); } }, me.is_admin ? "Admin" : "Lobby")
      : h("button", { type: "button", className: "footer-link", onclick: () => { stopActiveTest(); authPage(false); } }, "Sign in")
  );
}

// ---------- Form Field Builder ----------
function formField(labelText, name, props = {}, tag = "input", extraClass = "") {
  const id = "field-" + name + "-" + Math.random().toString(36).slice(2, 6);
  const input = h(tag, { id, name, className: "input", required: true, ...props });
  let control = input;
  if (props.type === "password") {
    const toggle = h("button", {
      type: "button",
      className: "password-toggle",
      "aria-label": "Show password",
      onclick: () => {
        const showPw = input.type === "password";
        input.type = showPw ? "text" : "password";
        toggle.textContent = showPw ? "Hide" : "Show";
      }
    }, "Show");
    control = h("div", { className: "password-wrap" }, input, toggle);
  }
  const wrap = h("label", { className: ("field " + extraClass).trim(), htmlFor: id },
    h("span", { className: "field-label" }, labelText),
    control
  );
  return { wrap, input };
}

// ---------- Overview / Landing Page ----------
function overviewPage() {
  stopActiveTest();
  const snippetEl = h("span", {});
  const snippetLabelEl = h("span", { className: "spark-label" });
  const paintSnippet = () => {
    const s = HERO_SNIPPETS[activeSnippetIdx % HERO_SNIPPETS.length];
    snippetLabelEl.textContent = s.label + ":";
    snippetEl.textContent = s.text;
  };
  paintSnippet();

  const sparkBar = h("div", {
    className: "spark-bar",
    role: "button",
    tabIndex: 0,
    onclick: () => {
      activeSnippetIdx = (activeSnippetIdx + 1) % HERO_SNIPPETS.length;
      paintSnippet();
    },
    onkeydown: (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activeSnippetIdx = (activeSnippetIdx + 1) % HERO_SNIPPETS.length;
        paintSnippet();
      }
    }
  },
    h("div", { className: "spark-content" }, snippetLabelEl, snippetEl),
    h("button", {
      type: "button",
      className: "spark-action",
      onclick: (e) => {
        e.stopPropagation();
        const s = HERO_SNIPPETS[activeSnippetIdx % HERO_SNIPPETS.length];
        warmupPage(s.packId, 30);
      }
    }, "Practice →")
  );

  // Interactive 4-step explorer
  const stepTabsWrap = h("div", { className: "steps-grid" });
  const stepDetailWrap = h("div", { className: "card step-detail" });
  const paintSteps = () => {
    stepTabsWrap.replaceChildren(...HOW_IT_WORKS_STEPS.map((st, idx) =>
      h("button", {
        type: "button",
        className: "step-tab" + (idx === activeStepIdx ? " active" : ""),
        onclick: () => { activeStepIdx = idx; paintSteps(); }
      },
        h("div", { className: "step-num" }, st.num),
        h("div", { className: "step-title" }, st.title)
      )
    ));
    const cur = HOW_IT_WORKS_STEPS[activeStepIdx];
    stepDetailWrap.replaceChildren(
      h("div", {},
        h("span", { className: "eyebrow" }, cur.eyebrow),
        h("h3", {}, cur.heading),
        h("p", {}, cur.body)
      ),
      btn(cur.ctaLabel, cur.action, "btn-primary")
    );
  };
  paintSteps();

  const primaryBtn = me
    ? btn(me.is_admin ? "Open Admin Dashboard →" : "Enter Competition Lobby →", () => (me.is_admin ? admin() : lobby()), "btn-primary btn-lg")
    : btn("Join Competition →", () => authPage(true), "btn-primary btn-lg");

  const secondaryBtn = me
    ? btn("Practice Warm-up", () => warmupPage("general", 30), "btn-lg")
    : btn("Sign in", () => authPage(false), "btn-lg");

  show("overview",
    h("section", { className: "hero" },
      h("div", { className: "hero-brand-row" },
        h("span", { className: "eyebrow" }, h("span", { className: "eyebrow-dot" }), "Student Innovation & Collaboration Hub")
      ),
      h("h1", { className: "hero-title" },
        "Type with precision. ",
        h("span", { className: "accent-word" }, "Compete "),
        h("span", { className: "marker-word" }, "at SICH.")
      ),
      h("p", { className: "hero-subtitle" },
        "The official SICH Typing Competition platform for Grades 1–12 and University students. Live WPM tracking, accuracy-weighted scoring, and fair server-verified rankings."
      ),
      h("div", { className: "hero-cta-row" },
        primaryBtn,
        secondaryBtn,
        btn("Quick Warm-up", () => warmupPage("sprint", 15), "btn-spark btn-lg")
      ),
      sparkBar,
      h("div", { className: "kpi-grid" },
        kpiCard("Format", "Solo Timed"),
        kpiCard("Levels", "Grades 1–12 & Uni"),
        kpiCard("Scoring", "WPM × Accuracy²", "accent"),
        kpiCard("Attempts", "1 Official Run", "amber")
      )
    ),
    h("section", { className: "section-block" },
      h("div", { className: "section-head" },
        h("div", {},
          h("span", { className: "eyebrow" }, h("span", { className: "eyebrow-dot" }), "How It Works"),
          h("h2", {}, "From sign-up to final leaderboard")
        ),
        h("span", { className: "section-meta" }, "4 simple steps")
      ),
      stepTabsWrap,
      stepDetailWrap
    )
  );
}

function kpiCard(label, value, tone = "") {
  return h("div", { className: "kpi-card" },
    h("div", { className: "kpi-label" }, label),
    h("div", { className: ("kpi-value " + tone).trim() }, value)
  );
}

// ---------- Sign in & Register ----------
function authPage(registering) {
  stopActiveTest();
  const errorBox = h("div", { className: "inline-error", hidden: true });
  const setErr = (msg) => {
    errorBox.hidden = !msg;
    errorBox.textContent = msg || "";
  };

  const fieldsGrid = h("div", { className: registering ? "form-grid" : "form-grid" });

  if (registering) {
    fieldsGrid.append(
      formField("Name", "name", { placeholder: "First name", autoComplete: "given-name" }).wrap,
      formField("Father's name", "father", { placeholder: "Father's name", autoComplete: "family-name" }).wrap,
      formField("Phone number", "phone", { type: "tel", placeholder: "09...", autoComplete: "tel" }).wrap
    );
    const gradeField = formField("Grade", "grade", {}, "select");
    for (let g = 1; g <= 12; g++) gradeField.input.append(h("option", { value: String(g) }, "Grade " + g));
    gradeField.input.append(h("option", { value: "University" }, "University"));
    fieldsGrid.append(gradeField.wrap);
  }

  fieldsGrid.append(
    formField("Username", "username", {
      placeholder: "letters, numbers, _",
      pattern: "[A-Za-z0-9_]{3,20}",
      title: "3 to 20 letters, numbers, or underscores",
      autoComplete: "username"
    }, "input", "full").wrap
  );

  fieldsGrid.append(
    formField("Password", "password", {
      type: "password",
      minLength: 8,
      placeholder: registering ? "At least 8 characters" : "Your password",
      autoComplete: registering ? "new-password" : "current-password"
    }, "input", registering ? "" : "full").wrap
  );

  if (registering) {
    fieldsGrid.append(
      formField("Confirm password", "confirm", {
        type: "password",
        minLength: 8,
        placeholder: "Repeat password",
        autoComplete: "new-password"
      }).wrap
    );
  }

  const submitBtn = h("button", {
    type: "submit",
    className: "btn btn-primary btn-lg btn-block",
    style: "margin-top: 18px;"
  }, registering ? "Create account" : "Sign in");

  const form = h("form", {}, fieldsGrid, errorBox, submitBtn);
  form.onsubmit = async (e) => {
    e.preventDefault();
    setErr("");
    const v = Object.fromEntries(new FormData(form));
    const email = v.username.trim().toLowerCase() + "@" + EMAIL_DOMAIN;
    if (registering && v.password !== v.confirm) return setErr("Passwords do not match.");

    submitBtn.disabled = true;
    submitBtn.textContent = registering ? "Creating account…" : "Signing in…";
    try {
      const data = {
        name: v.name?.trim(),
        father: v.father?.trim(),
        phone: v.phone?.trim(),
        grade: v.grade
      };
      const res = registering
        ? await db.auth.signUp({ email, password: v.password, options: { data } })
        : await db.auth.signInWithPassword({ email, password: v.password });
      if (res.error) throw res.error;
      toast(registering ? "Account created!" : "Signed in!", "success");
      await start();
    } catch (err) {
      setErr(err?.message || "Authentication failed. Please try again.");
      submitBtn.disabled = false;
      submitBtn.textContent = registering ? "Create account" : "Sign in";
    }
  };

  show(registering ? "register" : "signin",
    h("div", { className: "auth-wrap" + (registering ? " wide" : "") },
      h("div", { className: "card auth-card" },
        h("span", { className: "eyebrow" }, registering ? "[REGISTRATION]" : "[AUTHENTICATION]"),
        h("h1", {}, registering ? "Create competitor account" : "Sign in"),
        h("p", { className: "auth-desc" }, registering
          ? "Register once with your student details to enter SICH typing rounds."
          : "Welcome back. Enter your username and password to continue."),
        form,
        h("div", { className: "auth-footer" },
          registering ? "Already have an account? " : "New to SICH Typing? ",
          h("button", {
            type: "button",
            className: "link-btn",
            onclick: () => authPage(!registering)
          }, registering ? "Sign in" : "Create account")
        )
      )
    )
  );
}

// ---------- Competitor Lobby ----------
function lobby() {
  stopActiveTest();
  if (!me) return authPage(false);
  if (!me.approved) {
    return show("lobby",
      h("div", { className: "card status-card" },
        h("div", { className: "status-icon", "aria-hidden": "true" }, "⏳"),
        h("span", { className: "eyebrow" }, "ACCOUNT STATUS"),
        h("h1", { style: "margin: 8px 0 8px; font-size: 1.6rem;" }, "Waiting for approval"),
        h("p", { style: "color: var(--text-secondary); margin: 0 0 22px;" },
          "Hi " + me.name + ", an organizer needs to approve your account before you can enter official rounds. Feel free to warm up while you wait!"),
        h("div", { className: "hero-cta-row", style: "justify-content: center; margin-bottom: 0;" },
          btn("Check again", () => start(), "btn-primary"),
          btn("Try Warm-up", () => warmupPage("general", 30))
        )
      )
    );
  }

  const codeInput = h("input", {
    id: "comp-code-input",
    className: "input code-input",
    placeholder: "ENTER CODE",
    value: lastLeaderboardCode,
    autoComplete: "off",
    spellcheck: false
  });
  codeInput.oninput = () => {
    codeInput.value = codeInput.value.toUpperCase();
  };

  const startBtn = btn("Start Official Attempt →", async () => {
    const code = codeInput.value.trim().toUpperCase();
    if (!code) return toast("Please enter a competition code first.", "error");
    lastLeaderboardCode = code;
    startBtn.disabled = true;
    try {
      await begin(code);
    } finally {
      startBtn.disabled = false;
    }
  }, "btn-amber btn-lg");

  codeInput.onkeydown = (e) => {
    if (e.key === "Enter") { e.preventDefault(); startBtn.click(); }
  };

  const soundBtn = btn("Sound: " + (soundOn ? "On" : "Off"), () => {
    soundOn = !soundOn;
    soundBtn.textContent = "Sound: " + (soundOn ? "On" : "Off");
  }, "btn-sm");

  show("lobby",
    h("div", { className: "lobby-wrap" },
      h("div", { className: "lobby-header" },
        h("span", { className: "eyebrow" }, h("span", { className: "eyebrow-dot" }), "Competitor Lobby"),
        h("h1", {}, "Welcome, " + me.name),
        h("p", { style: "margin: 0; color: var(--text-muted);" },
          "@" + me.username + " · " + (me.grade === "University" ? "University" : "Grade " + me.grade))
      ),
      h("div", { className: "card" },
        h("span", { className: "field-label" }, "Competition code"),
        h("div", { className: "code-entry-row" }, codeInput, startBtn),
        h("div", { className: "lobby-actions" },
          btn("View Leaderboard", () => {
            const c = codeInput.value.trim().toUpperCase();
            if (!c) return toast("Enter the competition code to view its leaderboard.", "error");
            leaderboard(c);
          }, "btn-sm"),
          btn("Practice Warm-up", () => warmupPage("general", 30), "btn-spark btn-sm"),
          soundBtn
        )
      ),
      h("div", { className: "rules-mini" },
        h("div", { className: "rule-item" },
          h("strong", {}, "One official attempt"),
          h("span", {}, "Once started, you cannot restart without an admin resetting your attempt.")
        ),
        h("div", { className: "rule-item" },
          h("strong", {}, "Starts on first key"),
          h("span", {}, "Take a breath — the countdown only begins when you type your first character.")
        ),
        h("div", { className: "rule-item" },
          h("strong", {}, "Offline safety"),
          h("span", {}, "Your finished score is backed up locally if your internet drops.")
        )
      )
    )
  );
}

// ---------- Typing Engine (Shared between Official & Warm-up) ----------
function makeWordsBox(t) {
  const box = h("div", { id: "words" });
  const totalRender = Math.min(t.current + 65, Math.max(80, t.current + 65));
  for (let w = 0; w < totalRender; w++) {
    const word = t.words[w % t.words.length];
    const input = t.typed[w] || "";
    const span = h("span", { className: w === t.current ? "active-word" : "" });
    const length = Math.max(word.length, input.length);
    for (let i = 0; i < length; i++) {
      let cls = "";
      if (i < input.length) cls = input[i] === word[i] ? "correct" : "wrong";
      else if (w < t.current) cls = "wrong";
      if (w === t.current && i === input.length) cls += " cursor";
      if (w === t.current && i === length - 1 && input.length === length) cls += " cursor-end";
      span.append(h("span", { className: cls.trim() }, word[i] ?? input[i]));
    }
    box.append(span);
  }
  return box;
}

function playKeyClick() {
  if (!soundOn) return;
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    audioCtx = audioCtx || new AudioCtor();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    const size = Math.floor(audioCtx.sampleRate * 0.025);
    const buffer = audioCtx.createBuffer(1, size, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < size; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / size) ** 6;
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(audioCtx.destination);
    src.start();
  } catch (_) {}
}

function computeLiveMetrics(t) {
  if (t.start === null) return { left: t.seconds, wpm: 0, acc: 100, pct: 100 };
  const passed = Math.max(0.1, (performance.now() - t.start) / 1000);
  const left = Math.max(0, Math.ceil(t.seconds - passed));
  const pct = Math.max(0, Math.min(100, ((t.seconds - passed) / t.seconds) * 100));
  const wpm = Math.round((t.correct / 5) / (passed / 60));
  const acc = t.total > 0 ? Math.round((t.correct / t.total) * 100) : 100;
  return { left, wpm, acc, pct };
}

function computeConsistency(t) {
  const counts = Array.from({ length: t.seconds }, (_, i) => t.perSecond[i] || 0);
  const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
  if (mean <= 0) return 0;
  const spread = Math.sqrt(counts.reduce((a, b) => a + (b - mean) ** 2, 0) / counts.length);
  return Math.max(0, Math.min(100, 100 * (1 - spread / mean)));
}

async function begin(code) {
  const c = await ask(db.rpc("start_attempt", { p_code: code }));
  mountTypingArena({
    mode: "official",
    id: c.id,
    code,
    words: c.words,
    seconds: c.seconds
  });
}

function warmupPage(packId = "general", seconds = 30) {
  const pack = WARMUP_PACKS.find((p) => p.id === packId) || WARMUP_PACKS[0];
  // Shuffle words softly for fresh practice runs
  const shuffled = [...pack.words].sort(() => Math.random() - 0.5);
  mountTypingArena({
    mode: "warmup",
    packId: pack.id,
    words: shuffled,
    seconds
  });
}

function mountTypingArena(opts) {
  stopActiveTest();
  test = {
    mode: opts.mode,
    id: opts.id || null,
    code: opts.code || null,
    packId: opts.packId || null,
    words: opts.words,
    seconds: opts.seconds,
    typed: [""],
    current: 0,
    total: 0,
    correct: 0,
    start: null,
    perSecond: [],
    timer: null,
    refs: {}
  };

  const timerVal = h("span", { className: "val timer", id: "clock" }, opts.seconds + "s");
  const wpmVal = h("span", { className: "val wpm", id: "live-wpm" }, "0");
  const accVal = h("span", { className: "val", id: "live-acc" }, "100%");
  const wordsVal = h("span", { className: "val", id: "live-words" }, "0");
  const progressFill = h("div", { className: "progress-fill", id: "progress-fill" });
  const wordsHost = h("div", { id: "words-host" });
  const hintLeft = h("span", { id: "arena-focus-hint" }, "Click or tap the box and start typing");

  const capture = h("input", {
    type: "text",
    id: "typing-capture",
    className: "typing-capture",
    "aria-label": "Typing input area",
    autoComplete: "off",
    autoCorrect: "off",
    autoCapitalize: "off",
    spellcheck: false,
    enterKeyHint: "go"
  });

  const soundBtn = btn("Sound: " + (soundOn ? "On" : "Off"), () => {
    soundOn = !soundOn;
    soundBtn.textContent = "Sound: " + (soundOn ? "On" : "Off");
    capture.focus({ preventScroll: true });
  }, "btn-sm");

  const card = h("div", {
    className: "arena-card",
    onclick: () => capture.focus({ preventScroll: true })
  },
    h("div", { className: "progress-track" }, progressFill),
    h("div", { className: "arena-body" }, capture, wordsHost),
    h("div", { className: "arena-hint" },
      hintLeft,
      h("span", {},
        h("span", { className: "kbd" }, "Space"), " next word · ",
        h("span", { className: "kbd" }, "Backspace"), " fix"
      )
    )
  );

  test.refs = { timerVal, wpmVal, accVal, wordsVal, progressFill, wordsHost, card, capture, hintLeft };

  const refreshArena = () => {
    if (!test) return;
    const box = makeWordsBox(test);
    wordsHost.replaceChildren(box);
    const activeEl = box.children[test.current];
    if (activeEl) {
      box.scrollTop = Math.max(0, activeEl.offsetTop - activeEl.offsetHeight - 10);
    }
    const m = computeLiveMetrics(test);
    timerVal.textContent = m.left + "s";
    timerVal.classList.toggle("urgent", test.start !== null && m.left <= 5);
    wpmVal.textContent = String(m.wpm);
    accVal.textContent = m.acc + "%";
    wordsVal.textContent = String(test.current);
    progressFill.style.width = m.pct + "%";
    progressFill.classList.toggle("warn", test.start !== null && m.left <= 10 && m.left > 5);
    progressFill.classList.toggle("urgent", test.start !== null && m.left <= 5);
    card.classList.toggle("running", test.start !== null);
    if (test.start !== null) hintLeft.textContent = opts.mode === "official" ? "Official round in progress" : "Warm-up active";
  };

  const handleChar = (ch) => {
    if (!test) return;
    const word = test.words[test.current % test.words.length];
    const input = test.typed[test.current];
    if (ch === " " && input === "") return;
    if (test.start === null) {
      test.start = performance.now();
      test.timer = setInterval(() => onTick(refreshArena), 150);
    }
    if (performance.now() - test.start >= test.seconds * 1000) return;

    if (ch === " ") {
      test.total++;
      if (input === word) test.correct++;
      test.typed[++test.current] = "";
    } else {
      if (input.length >= word.length + 6) return;
      test.total++;
      if (ch === word[input.length]) test.correct++;
      test.typed[test.current] += ch;
    }
    const sec = Math.floor((performance.now() - test.start) / 1000);
    test.perSecond[sec] = (test.perSecond[sec] || 0) + 1;
    playKeyClick();
    refreshArena();
  };

  const syncCapture = () => {
    if (!test) return;
    const val = test.typed[test.current] || "";
    if (capture.value !== val) capture.value = val;
    try {
      capture.setSelectionRange(val.length, val.length);
    } catch (_) {}
  };

  capture.addEventListener("paste", (e) => e.preventDefault());
  capture.addEventListener("drop", (e) => e.preventDefault());

  capture.addEventListener("keydown", (e) => {
    if (!test || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.repeat && e.key.length === 1) {
      e.preventDefault();
      return;
    }
    if (
      e.key === "ArrowLeft" || e.key === "ArrowRight" ||
      e.key === "ArrowUp" || e.key === "ArrowDown" ||
      e.key === "Home" || e.key === "End" || e.key === "Enter"
    ) {
      e.preventDefault();
    }
  });

  // Single source of truth for both desktop keyboards and mobile IMEs (prevents 2x doubling)
  capture.addEventListener("input", (e) => {
    if (!test) { capture.value = ""; return; }
    if (e.inputType === "insertFromPaste" || e.inputType === "insertFromDrop") {
      syncCapture();
      return;
    }
    const prev = test.typed[test.current] || "";
    const next = capture.value;
    if (next === prev) return;

    if (next.length > prev.length && next.startsWith(prev)) {
      const added = next.slice(prev.length);
      for (const ch of added) handleChar(ch);
    } else if (next.length < prev.length && prev.startsWith(next)) {
      test.typed[test.current] = next;
      playKeyClick();
      refreshArena();
    } else if (next.endsWith(" ") && !prev.endsWith(" ")) {
      const clean = next.slice(0, -1);
      const word = test.words[test.current % test.words.length];
      test.typed[test.current] = clean.slice(0, word.length + 6);
      handleChar(" ");
    } else {
      const word = test.words[test.current % test.words.length];
      test.typed[test.current] = next.replace(/\s/g, "").slice(0, word.length + 6);
      playKeyClick();
      refreshArena();
    }
    syncCapture();
  });

  const parts = [];

  if (opts.mode === "warmup") {
    parts.push(
      h("div", { className: "warmup-bar" },
        h("div", { className: "pill-group" },
          ...WARMUP_PACKS.map((p) => h("button", {
            type: "button",
            className: "mode-pill" + (p.id === opts.packId ? " active" : ""),
            onclick: () => warmupPage(p.id, opts.seconds)
          }, p.label))
        ),
        h("div", { className: "pill-group" },
          ...[15, 30, 60].map((s) => h("button", {
            type: "button",
            className: "mode-pill" + (s === opts.seconds ? " active" : ""),
            onclick: () => warmupPage(opts.packId, s)
          }, s + "s"))
        )
      )
    );
  } else {
    parts.push(
      h("div", { style: "display:flex; align-items:center; gap:10px;" },
        h("span", { className: "badge badge-amber" }, "OFFICIAL · " + opts.code),
        h("span", { className: "inline-note" }, "Auto-submits when time reaches 0s")
      )
    );
  }

  const controls = [soundBtn];
  if (opts.mode === "warmup") {
    controls.push(btn("Restart", () => warmupPage(opts.packId, opts.seconds), "btn-sm"));
  }

  parts.push(
    h("div", { className: "arena-topbar" },
      h("div", { className: "arena-stats" },
        h("div", { className: "stat-chip" }, h("span", { className: "label" }, "Time Left"), timerVal),
        h("div", { className: "stat-chip" }, h("span", { className: "label" }, "WPM"), wpmVal),
        h("div", { className: "stat-chip" }, h("span", { className: "label" }, "Accuracy"), accVal),
        h("div", { className: "stat-chip" }, h("span", { className: "label" }, "Words"), wordsVal)
      ),
      h("div", { className: "arena-controls" }, ...controls)
    ),
    card
  );

  show(opts.mode === "warmup" ? "warmup" : "test", h("div", { className: "arena-wrap" }, ...parts));
  refreshArena();
  setTimeout(() => capture.focus({ preventScroll: true }), 40);
}

function onTick(refreshArena) {
  if (!test || test.start === null) return;
  const passed = (performance.now() - test.start) / 1000;
  if (passed < test.seconds) {
    const m = computeLiveMetrics(test);
    test.refs.timerVal.textContent = m.left + "s";
    test.refs.timerVal.classList.toggle("urgent", m.left <= 5);
    test.refs.wpmVal.textContent = String(m.wpm);
    test.refs.accVal.textContent = m.acc + "%";
    test.refs.progressFill.style.width = m.pct + "%";
    test.refs.progressFill.classList.toggle("warn", m.left <= 10 && m.left > 5);
    test.refs.progressFill.classList.toggle("urgent", m.left <= 5);
    return;
  }

  clearInterval(test.timer);
  const finished = test;
  test = null;

  const consistency = computeConsistency(finished);

  if (finished.mode === "warmup") {
    const wpm = Number(((finished.correct / 5) / (finished.seconds / 60)).toFixed(1));
    const acc = finished.total > 0 ? Number(((finished.correct / finished.total) * 100).toFixed(1)) : 0;
    const errors = Math.max(0, finished.total - finished.correct);
    const score = Number((wpm * (acc / 100) * (acc / 100)).toFixed(1));
    showResultCard({
      eyebrow: "WARM-UP COMPLETE",
      title: "Nice warm-up!",
      data: { wpm, accuracy: acc, consistency: Number(consistency.toFixed(1)), errors, score },
      actions: [
        btn("Try Again", () => warmupPage(finished.packId, finished.seconds), "btn-primary"),
        me ? btn("Enter Lobby", lobby) : btn("Join Competition", () => authPage(true), "btn-amber")
      ]
    });
    return;
  }

  // Official attempt — guard zero keystrokes and save locally first
  const result = {
    p_competition: finished.id,
    p_typed: finished.typed,
    p_total: finished.total,
    p_correct: finished.correct,
    p_consistency: Number(consistency.toFixed(2))
  };
  if (result.p_total < 1) {
    return show("lobby",
      h("div", { className: "card status-card" },
        h("span", { className: "eyebrow" }, "TIME UP"),
        h("h1", { style: "margin: 8px 0;" }, "No characters recorded"),
        h("p", { style: "color: var(--text-secondary); margin: 0 0 20px;" },
          "Ask the organizer to reset your attempt if you need to restart."),
        btn("Back to Lobby", lobby, "btn-primary")
      )
    );
  }
  localStorage.setItem("pending-" + me.id, JSON.stringify(result));
  send();
}

function showResultCard({ eyebrow, title, data, actions }) {
  show("results",
    h("div", { className: "results-wrap" },
      h("div", { className: "card results-hero" },
        h("span", { className: "eyebrow" }, eyebrow),
        h("h1", { style: "margin: 8px 0 2px; font-size: 1.5rem;" }, title),
        h("div", { className: "results-score" }, String(data.score)),
        h("div", { className: "inline-note" }, "Official Score (WPM × Accuracy²)")
      ),
      h("div", { className: "results-grid" },
        h("div", { className: "kpi-card" },
          h("div", { className: "kpi-label" }, "WPM"),
          h("div", { className: "kpi-value big accent" }, String(data.wpm))
        ),
        h("div", { className: "kpi-card" },
          h("div", { className: "kpi-label" }, "Accuracy"),
          h("div", { className: "kpi-value big" }, data.accuracy + "%")
        ),
        h("div", { className: "kpi-card" },
          h("div", { className: "kpi-label" }, "Consistency"),
          h("div", { className: "kpi-value big" }, data.consistency + "%")
        ),
        h("div", { className: "kpi-card" },
          h("div", { className: "kpi-label" }, "Errors"),
          h("div", { className: "kpi-value big amber" }, String(data.errors))
        )
      ),
      h("div", { style: "display:flex; flex-wrap:wrap; justify-content:center; gap:10px;" }, ...actions)
    )
  );
}

async function send() {
  const saved = localStorage.getItem("pending-" + me.id);
  if (!saved) return lobby();
  show("results", h("div", { className: "loading-state" }, h("div", { className: "spinner" }), "Saving your official result…"));
  const { data, error } = await db.rpc("submit_attempt", JSON.parse(saved));
  if (error) {
    return show("results",
      h("div", { className: "card status-card" },
        h("span", { className: "eyebrow" }, "SUBMISSION ERROR"),
        h("h1", { style: "margin: 8px 0; font-size: 1.4rem;" }, "Result saved locally"),
        h("p", { style: "color: var(--danger); margin: 0 0 20px;" }, error.message),
        h("div", { className: "hero-cta-row", style: "justify-content:center; margin-bottom:0;" },
          btn("Try saving again", send, "btn-primary"),
          btn("Back to Lobby", lobby)
        )
      )
    );
  }
  localStorage.removeItem("pending-" + me.id);
  toast("Official result saved!", "success");
  showResultCard({
    eyebrow: "OFFICIAL RESULT SAVED",
    title: "Round complete!",
    data,
    actions: [
      lastLeaderboardCode
        ? btn("View Leaderboard", () => leaderboard(lastLeaderboardCode), "btn-primary")
        : null,
      btn("Back to Lobby", lobby)
    ].filter(Boolean)
  });
}

// ---------- Leaderboard ----------
async function leaderboard(initialCode = "") {
  stopActiveTest();
  let code = (initialCode || "").trim().toUpperCase();
  const codeInput = h("input", {
    className: "input code-input",
    style: "max-width: 240px; font-size: 0.95rem; padding: 9px 12px;",
    placeholder: "CODE",
    value: code
  });
  codeInput.oninput = () => { codeInput.value = codeInput.value.toUpperCase(); };
  const bodyWrap = h("div", {});

  const loadBoard = async (c) => {
    const clean = (c || "").trim().toUpperCase();
    if (!clean) {
      bodyWrap.replaceChildren(h("div", { className: "card empty-state" }, "Enter a competition code above to load its rankings."));
      return;
    }
    lastLeaderboardCode = clean;
    bodyWrap.replaceChildren(h("div", { className: "loading-state" }, h("div", { className: "spinner" }), "Loading leaderboard…"));
    try {
      const rows = await ask(db.rpc("leaderboard", { p_code: clean }));
      if (!rows || rows.length === 0) {
        bodyWrap.replaceChildren(h("div", { className: "card empty-state" }, "No finished attempts yet for " + clean + "."));
        return;
      }
      const rankBadge = (i) => h("span", { className: "rank-badge" + (i < 3 ? " r" + (i + 1) : "") }, String(i + 1));

      const desktop = h("div", { className: "table-card desktop-table" },
        h("div", { className: "table-scroll" },
          h("table", {},
            h("thead", {}, h("tr", {},
              ...["Rank", "Competitor", "WPM", "Accuracy", "Consistency", "Errors", "Score"].map((t) => h("th", {}, t))
            )),
            h("tbody", {}, ...rows.map((r, i) => h("tr", {},
              h("td", {}, rankBadge(i)),
              h("td", { style: "font-weight: 600;" }, r.full_name),
              h("td", { className: "mono", style: "color: var(--accent); font-weight: 600;" }, String(r.wpm)),
              h("td", { className: "mono" }, r.accuracy + "%"),
              h("td", { className: "mono" }, r.consistency + "%"),
              h("td", { className: "mono" }, String(r.errors)),
              h("td", { className: "mono", style: "color: var(--marker); font-weight: 700;" }, String(r.score))
            )))
          )
        )
      );

      const mobile = h("div", { className: "mobile-cards" },
        ...rows.map((r, i) => h("div", { className: "m-card" },
          h("div", { className: "m-card-top" },
            h("div", { style: "display:flex; align-items:center; gap:10px;" },
              rankBadge(i),
              h("div", { className: "m-card-title" }, r.full_name)
            ),
            h("span", { className: "mono", style: "color: var(--marker); font-weight: 800; font-size: 1.05rem;" }, String(r.score))
          ),
          h("div", { className: "m-card-meta mono" },
            h("span", { style: "color: var(--accent);" }, r.wpm + " WPM"),
            h("span", {}, r.accuracy + "% acc"),
            h("span", {}, r.consistency + "% cons"),
            h("span", {}, r.errors + " err")
          )
        ))
      );

      bodyWrap.replaceChildren(desktop, mobile);
    } catch (err) {
      bodyWrap.replaceChildren(h("div", { className: "card empty-state" }, err?.message || "Could not load leaderboard."));
    }
  };

  const loadBtn = btn("Load", () => loadBoard(codeInput.value), "btn-primary btn-sm");
  codeInput.onkeydown = (e) => { if (e.key === "Enter") loadBoard(codeInput.value); };

  show("leaderboard",
    h("div", { className: "leaderboard-wrap" },
      h("div", { className: "admin-header" },
        h("div", {},
          h("span", { className: "eyebrow" }, h("span", { className: "eyebrow-dot" }), "Rankings"),
          h("h1", {}, "Leaderboard")
        ),
        h("div", { style: "display:flex; align-items:center; flex-wrap:wrap; gap:8px;" },
          codeInput,
          loadBtn,
          btn("Back", () => (me?.is_admin ? admin() : lobby()), "btn-sm")
        )
      ),
      bodyWrap
    )
  );

  loadBoard(code);
}

// ---------- Admin Dashboard ----------
async function admin(keepState = false) {
  stopActiveTest();
  if (!keepState) {
    show("admin", h("div", { className: "loading-state" }, h("div", { className: "spinner" }), "Loading dashboard…"));
  }
  const [people, comps, tries] = await Promise.all([
    ask(db.from("profiles").select().eq("is_admin", false).order("name")),
    ask(db.from("competitions").select().order("created_at", { ascending: false })),
    ask(db.from("attempts").select("*, profiles(name, father), competitions(code)"))
  ]);
  adminState.people = people || [];
  adminState.comps = comps || [];
  adminState.tries = tries || [];
  renderAdmin();
}

function renderAdmin() {
  const { people, comps, tries } = adminState;
  const openCount = comps.filter((c) => c.is_open).length;
  const finishedCount = tries.filter((t) => Boolean(t.finished_at)).length;

  const refreshAfter = async (request, successMsg) => {
    await ask(request);
    if (successMsg) toast(successMsg, "success");
    adminState.editing = null;
    adminState.showForm = false;
    await admin(true);
  };

  const tabBar = h("div", { className: "pill-group" },
    ...[
      { id: "competitions", label: "Competitions (" + comps.length + ")" },
      { id: "competitors", label: "Competitors (" + people.length + ")" },
      { id: "participation", label: "Participation (" + tries.length + ")" }
    ].map((t) => h("button", {
      type: "button",
      className: "mode-pill" + (adminState.tab === t.id ? " active" : ""),
      onclick: () => { adminState.tab = t.id; renderAdmin(); }
    }, t.label))
  );

  const panelContent = h("div", {});
  if (adminState.tab === "competitions") panelContent.append(renderAdminCompetitions(refreshAfter));
  else if (adminState.tab === "competitors") panelContent.append(renderAdminCompetitors(refreshAfter));
  else panelContent.append(renderAdminParticipation(refreshAfter));

  show("admin",
    h("div", { className: "admin-wrap" },
      h("div", { className: "admin-header" },
        h("div", {},
          h("span", { className: "eyebrow" }, h("span", { className: "eyebrow-dot" }), "Organizer Console"),
          h("h1", {}, "Admin Dashboard")
        ),
        h("div", { className: "row-actions" },
          btn("New Competition", () => {
            adminState.tab = "competitions";
            adminState.editing = {};
            adminState.showForm = true;
            renderAdmin();
          }, "btn-primary btn-sm"),
          btn("Refresh", () => admin(true), "btn-sm")
        )
      ),
      h("div", { className: "kpi-grid" },
        h("div", { className: "kpi-card" }, h("div", { className: "kpi-label" }, "Competitions"), h("div", { className: "kpi-value big" }, String(comps.length))),
        h("div", { className: "kpi-card" }, h("div", { className: "kpi-label" }, "Open Now"), h("div", { className: "kpi-value big accent" }, String(openCount))),
        h("div", { className: "kpi-card" }, h("div", { className: "kpi-label" }, "Competitors"), h("div", { className: "kpi-value big" }, String(people.length))),
        h("div", { className: "kpi-card" }, h("div", { className: "kpi-label" }, "Finished Runs"), h("div", { className: "kpi-value big amber" }, String(finishedCount)))
      ),
      h("div", { className: "admin-tabs-row" }, tabBar),
      panelContent
    )
  );
}

function renderAdminCompetitions(refreshAfter) {
  const wrap = h("div", { style: "display:flex; flex-direction:column; gap:16px;" });
  const editing = adminState.editing;

  if (adminState.showForm || editing) {
    const ed = editing || {};
    const titleF = formField("Title", "title", { value: ed.title || "", placeholder: "e.g. Grade 11 Round 1" });
    const codeF = formField("Code", "code", { value: ed.code || "", placeholder: "e.g. SICH11" });
    codeF.input.classList.add("mono");
    codeF.input.oninput = () => { codeF.input.value = codeF.input.value.toUpperCase(); };
    const secF = formField("Duration (seconds)", "seconds", { type: "number", min: 10, max: 600, value: ed.seconds || 60 });
    const wordsF = formField("Words (separated by spaces)", "words", {
      rows: 4,
      value: (ed.words || []).join(" "),
      placeholder: "innovation keyboard speed focus accuracy..."
    }, "textarea", "full");

    const wordCountNote = h("span", { className: "inline-note mono" });
    const updateCount = () => {
      const n = wordsF.input.value.trim() ? wordsF.input.value.trim().split(/\s+/).length : 0;
      wordCountNote.textContent = n + " word" + (n === 1 ? "" : "s");
    };
    wordsF.input.oninput = updateCount;
    updateCount();

    const presetRow = h("div", { className: "preset-row" },
      ...[30, 60, 120, 180].map((s) => h("button", {
        type: "button",
        className: "mode-pill",
        style: "border: 1px solid var(--border);",
        onclick: () => { secF.input.value = String(s); }
      }, s + "s"))
    );

    const submitBtn = h("button", { type: "submit", className: "btn btn-primary" },
      ed.id ? "Save changes" : "Create competition");

    const form = h("form", { className: "card" },
      h("div", { className: "m-card-top", style: "margin-bottom: 14px;" },
        h("div", {},
          h("span", { className: "eyebrow" }, ed.id ? "EDIT COMPETITION" : "NEW COMPETITION"),
          h("h3", { style: "margin: 4px 0 0;" }, ed.id ? ed.title : "Create competition")
        ),
        btn("Cancel", () => { adminState.editing = null; adminState.showForm = false; renderAdmin(); }, "btn-ghost btn-sm")
      ),
      h("div", { className: "form-grid" },
        titleF.wrap,
        codeF.wrap,
        h("div", { className: "full" }, secF.wrap, presetRow),
        h("div", { className: "full" }, wordsF.wrap, wordCountNote)
      ),
      h("div", { style: "margin-top: 16px; display:flex; gap:8px;" }, submitBtn)
    );

    form.onsubmit = async (e) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(form));
      v.title = v.title.trim();
      v.code = v.code.trim().toUpperCase();
      v.seconds = Number(v.seconds);
      v.words = v.words.trim().split(/\s+/).filter(Boolean);
      if (!v.words.length) return toast("Please enter at least one word.", "error");
      submitBtn.disabled = true;
      try {
        await refreshAfter(
          ed.id ? db.from("competitions").update(v).eq("id", ed.id) : db.from("competitions").insert(v),
          ed.id ? "Competition updated." : "Competition created."
        );
      } finally {
        submitBtn.disabled = false;
      }
    };
    wrap.append(form);
  }

  const comps = adminState.comps;
  if (!comps.length) {
    wrap.append(h("div", { className: "card empty-state" }, "No competitions yet. Click New Competition to create your first round."));
    return wrap;
  }

  const makeActions = (c) => h("div", { className: "row-actions" },
    btn(c.is_open ? "Close" : "Open", () =>
      refreshAfter(db.from("competitions").update({ is_open: !c.is_open }).eq("id", c.id),
        c.is_open ? "Competition closed." : "Competition opened."), "btn-sm"),
    btn("Edit", () => { adminState.editing = c; adminState.showForm = true; renderAdmin(); }, "btn-sm"),
    btn("Results", () => leaderboard(c.code), "btn-sm btn-spark"),
    btn("Delete", async () => {
      const ok = await confirmDialog({
        title: "Delete " + c.code + "?",
        message: "This will permanently delete this competition and all competitor attempts inside it.",
        confirmLabel: "Delete",
        danger: true
      });
      if (ok) refreshAfter(db.from("competitions").delete().eq("id", c.id), "Competition deleted.");
    }, "btn-sm btn-danger")
  );

  wrap.append(
    h("div", { className: "table-card desktop-table" },
      h("div", { className: "table-scroll" },
        h("table", {},
          h("thead", {}, h("tr", {},
            ...["Title", "Code", "Duration", "Words", "Status", "Actions"].map((t) => h("th", {}, t))
          )),
          h("tbody", {}, ...comps.map((c) => h("tr", {},
            h("td", { style: "font-weight: 600;" }, c.title),
            h("td", {}, h("span", { className: "badge" }, c.code)),
            h("td", { className: "mono" }, c.seconds + "s"),
            h("td", { className: "mono" }, String((c.words || []).length)),
            h("td", {}, h("span", { className: "badge " + (c.is_open ? "badge-success" : "") }, c.is_open ? "Open" : "Closed")),
            h("td", {}, makeActions(c))
          )))
        )
      )
    ),
    h("div", { className: "mobile-cards" },
      ...comps.map((c) => h("div", { className: "m-card" },
        h("div", { className: "m-card-top" },
          h("div", {},
            h("div", { className: "m-card-title" }, c.title),
            h("div", { className: "m-card-sub" }, c.code + " · " + c.seconds + "s · " + (c.words || []).length + " words")
          ),
          h("span", { className: "badge " + (c.is_open ? "badge-success" : "") }, c.is_open ? "Open" : "Closed")
        ),
        makeActions(c)
      ))
    )
  );
  return wrap;
}

function renderAdminCompetitors(refreshAfter) {
  const wrap = h("div", { style: "display:flex; flex-direction:column; gap:14px;" });
  const search = h("input", {
    className: "input search-input",
    placeholder: "Search name, username, phone…",
    value: adminState.compSearch
  });
  const listHost = h("div", {});

  const drawList = () => {
    const q = adminState.compSearch.trim().toLowerCase();
    const filtered = adminState.people.filter((p) => {
      if (adminState.compFilter === "approved" && !p.approved) return false;
      if (adminState.compFilter === "pending" && p.approved) return false;
      if (!q) return true;
      return (p.name + " " + p.father + " " + p.username + " " + p.phone + " " + p.grade).toLowerCase().includes(q);
    });

    if (!filtered.length) {
      listHost.replaceChildren(h("div", { className: "card empty-state" }, "No matching competitors found."));
      return;
    }

    const actionBtn = (p) => btn(p.approved ? "Block" : "Approve", async () => {
      if (p.approved) {
        const ok = await confirmDialog({
          title: "Block " + p.name + "?",
          message: "They won't be able to start new official attempts until approved again.",
          confirmLabel: "Block",
          danger: true
        });
        if (!ok) return;
      }
      refreshAfter(db.from("profiles").update({ approved: !p.approved }).eq("id", p.id),
        p.approved ? "Account blocked." : "Account approved!");
    }, p.approved ? "btn-sm btn-danger" : "btn-sm btn-primary");

    listHost.replaceChildren(
      h("div", { className: "table-card desktop-table" },
        h("div", { className: "table-scroll" },
          h("table", {},
            h("thead", {}, h("tr", {},
              ...["Name", "Username", "Phone", "Grade", "Status", "Account"].map((t) => h("th", {}, t))
            )),
            h("tbody", {}, ...filtered.map((p) => h("tr", {},
              h("td", { style: "font-weight: 600;" }, p.name + " " + p.father),
              h("td", { className: "mono", style: "color: var(--text-muted);" }, "@" + p.username),
              h("td", { className: "mono" }, p.phone),
              h("td", {}, h("span", { className: "badge" }, p.grade)),
              h("td", {}, h("span", { className: "badge " + (p.approved ? "badge-success" : "badge-amber") }, p.approved ? "Approved" : "Pending")),
              h("td", {}, actionBtn(p))
            )))
          )
        )
      ),
      h("div", { className: "mobile-cards" },
        ...filtered.map((p) => h("div", { className: "m-card" },
          h("div", { className: "m-card-top" },
            h("div", {},
              h("div", { className: "m-card-title" }, p.name + " " + p.father),
              h("div", { className: "m-card-sub" }, "@" + p.username + " · " + p.phone)
            ),
            h("span", { className: "badge " + (p.approved ? "badge-success" : "badge-amber") }, p.approved ? "Approved" : "Pending")
          ),
          h("div", { style: "display:flex; align-items:center; justify-content:space-between; gap:10px;" },
            h("span", { className: "badge" }, "Grade: " + p.grade),
            actionBtn(p)
          )
        ))
      )
    );
  };

  search.oninput = () => { adminState.compSearch = search.value; drawList(); };

  wrap.append(
    h("div", { className: "filter-bar" },
      search,
      h("div", { className: "pill-group" },
        ...["all", "approved", "pending"].map((f) => h("button", {
          type: "button",
          className: "mode-pill" + (adminState.compFilter === f ? " active" : ""),
          onclick: () => { adminState.compFilter = f; renderAdmin(); }
        }, f === "all" ? "All" : f === "approved" ? "Approved" : "Pending / Blocked"))
      )
    ),
    listHost
  );
  drawList();
  return wrap;
}

function renderAdminParticipation(refreshAfter) {
  const wrap = h("div", { style: "display:flex; flex-direction:column; gap:14px;" });
  const search = h("input", {
    className: "input search-input",
    placeholder: "Search competitor or code…",
    value: adminState.trySearch
  });
  const listHost = h("div", {});

  const drawList = () => {
    const q = adminState.trySearch.trim().toLowerCase();
    const filtered = adminState.tries.filter((t) => {
      const done = Boolean(t.finished_at);
      if (adminState.tryFilter === "finished" && !done) return false;
      if (adminState.tryFilter === "started" && done) return false;
      if (!q) return true;
      const fullName = ((t.profiles?.name || "") + " " + (t.profiles?.father || "")).toLowerCase();
      const code = (t.competitions?.code || "").toLowerCase();
      return fullName.includes(q) || code.includes(q);
    });

    if (!filtered.length) {
      listHost.replaceChildren(h("div", { className: "card empty-state" }, "No matching participation records."));
      return;
    }

    const resetBtn = (t) => btn("Reset attempt", async () => {
      const ok = await confirmDialog({
        title: "Reset attempt?",
        message: "This removes " + (t.profiles?.name || "this competitor") + "'s attempt for " + (t.competitions?.code || "") + " so they can try again.",
        confirmLabel: "Reset",
        danger: true
      });
      if (ok) refreshAfter(db.from("attempts").delete().eq("id", t.id), "Attempt reset.");
    }, "btn-sm btn-danger");

    listHost.replaceChildren(
      h("div", { className: "table-card desktop-table" },
        h("div", { className: "table-scroll" },
          h("table", {},
            h("thead", {}, h("tr", {},
              ...["Competitor", "Code", "Status", "WPM", "Score", "Action"].map((t) => h("th", {}, t))
            )),
            h("tbody", {}, ...filtered.map((t) => h("tr", {},
              h("td", { style: "font-weight: 600;" }, ((t.profiles?.name || "-") + " " + (t.profiles?.father || "")).trim()),
              h("td", {}, h("span", { className: "badge" }, t.competitions?.code || "-")),
              h("td", {}, h("span", { className: "badge " + (t.finished_at ? "badge-success" : "badge-amber") }, t.finished_at ? "Finished" : "Started")),
              h("td", { className: "mono" }, t.wpm ?? "-"),
              h("td", { className: "mono", style: "color: var(--marker); font-weight: 700;" }, t.score ?? "-"),
              h("td", {}, resetBtn(t))
            )))
          )
        )
      ),
      h("div", { className: "mobile-cards" },
        ...filtered.map((t) => h("div", { className: "m-card" },
          h("div", { className: "m-card-top" },
            h("div", {},
              h("div", { className: "m-card-title" }, ((t.profiles?.name || "-") + " " + (t.profiles?.father || "")).trim()),
              h("div", { className: "m-card-sub" }, (t.competitions?.code || "-") + (t.wpm != null ? " · " + t.wpm + " WPM" : ""))
            ),
            h("span", { className: "badge " + (t.finished_at ? "badge-success" : "badge-amber") }, t.finished_at ? "Finished" : "Started")
          ),
          h("div", { style: "display:flex; align-items:center; justify-content:space-between; gap:10px;" },
            h("span", { className: "mono", style: "color: var(--marker); font-weight: 700;" },
              t.score != null ? "Score: " + t.score : "In progress"),
            resetBtn(t)
          )
        ))
      )
    );
  };

  search.oninput = () => { adminState.trySearch = search.value; drawList(); };

  wrap.append(
    h("div", { className: "filter-bar" },
      search,
      h("div", { className: "pill-group" },
        ...["all", "finished", "started"].map((f) => h("button", {
          type: "button",
          className: "mode-pill" + (adminState.tryFilter === f ? " active" : ""),
          onclick: () => { adminState.tryFilter = f; renderAdmin(); }
        }, f === "all" ? "All" : f === "finished" ? "Finished" : "Started"))
      )
    ),
    listHost
  );
  drawList();
  return wrap;
}

// ---------- Boot ----------
async function start() {
  const seq = ++startSeq;
  if (!db) {
    me = null;
    return overviewPage();
  }
  try {
    const { data: { session } } = await db.auth.getSession();
    if (seq !== startSeq) return;
    if (!session) {
      me = null;
      return overviewPage();
    }
    const { data: profile, error } = await db.from("profiles").select().eq("id", session.user.id).single();
    if (seq !== startSeq) return;
    if (error) {
      if (error.message && error.message.includes("JWT")) {
        await db.auth.signOut({ scope: "local" });
        me = null;
        overviewPage();
        return toast("Session expired. Please sign in again.", "error");
      }
      me = null;
      overviewPage();
      return toast(error.message, "error");
    }
    me = profile;
    if (me.is_admin) return admin();
    if (localStorage.getItem("pending-" + me.id)) return send();
    lobby();
  } catch (err) {
    if (seq !== startSeq) return;
    me = null;
    overviewPage();
    if (err?.message) toast(err.message, "error");
  }
}

start();

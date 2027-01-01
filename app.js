const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const app = document.getElementById("app");
let me = null;      // the signed-in person's profile
let test = null;    // the running typing test
let soundOn = true;
let audio = null;

// ---------- Small helpers ----------
// Build an element. Text is added safely, so a name can never run as code.
function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}
const button = (label, onclick) => h("button", { type: "button", onclick }, label);
const show = (...parts) => app.replaceChildren(...parts);
const say = (text) => {
  let p = document.getElementById("message");
  if (!p) app.append(p = h("p", { id: "message", className: "message" }));
  p.textContent = text;
};
// Run a database request and show any error
async function ask(request) {
  const { data, error } = await request;
  if (error) { say(error.message); throw error; }
  return data;
}
function table(headings, rows) {
  return h("div", { className: "table" }, h("table", {},
    h("tr", {}, ...headings.map((t) => h("th", {}, t))),
    ...rows.map((r) => h("tr", {}, ...r.map((c) => h("td", {}, c ?? "-"))))));
}
function field(form, label, name, props = {}, tag = "input") {
  const input = h(tag, { name, required: true, ...props });
  form.append(h("label", {}, label, input));
  return input;
}

// ---------- Sign in and register ----------
function authPage(registering) {
  const form = h("form");
  if (registering) {
    field(form, "Name", "name");
    field(form, "Father's name", "father");
    field(form, "Phone number", "phone", { type: "tel" });
    const grade = field(form, "Grade", "grade", {}, "select");
    for (let g = 1; g <= 12; g++) grade.append(h("option", {}, String(g)));
    grade.append(h("option", {}, "University"));
  }
  field(form, "Username (letters, numbers, _)", "username", { pattern: "[A-Za-z0-9_]{3,20}" });
  field(form, "Password", "password", { type: "password", minLength: 8 });
  if (registering) field(form, "Confirm password", "confirm", { type: "password" });
  form.append(h("button", {}, registering ? "Create account" : "Sign in"));

  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    const email = v.username.toLowerCase() + "@" + EMAIL_DOMAIN;
    if (registering && v.password !== v.confirm) return say("The passwords don't match.");
    const data = { name: v.name, father: v.father, phone: v.phone, grade: v.grade };
    await ask(registering
      ? db.auth.signUp({ email, password: v.password, options: { data } })
      : db.auth.signInWithPassword({ email, password: v.password }));
    start();
  };
  show(h("h1", {}, registering ? "Register" : "Sign in"), form,
    button(registering ? "I already have an account" : "Register", () => authPage(!registering)));
}

// ---------- Competitor ----------
function lobby() {
  test = null;
  if (!me.approved) {
    return show(h("p", {}, "Your account is waiting for approval."), button("Check again", start));
  }
  const code = h("input", { placeholder: "Competition code" });
  const sound = button("Sound: " + (soundOn ? "on" : "off"), () => {
    soundOn = !soundOn;
    sound.textContent = "Sound: " + (soundOn ? "on" : "off");
  });
  show(h("h1", {}, "Welcome, " + me.name), code,
    h("p", {}, "You have one attempt. Your time begins with your first key."),
    button("Start", () => begin(code.value)), sound,
    button("Leaderboard", () => leaderboard(code.value)));
}

async function begin(code) {
  const c = await ask(db.rpc("start_attempt", { p_code: code }));
  test = { id: c.id, words: c.words, seconds: c.seconds, typed: [""], current: 0,
    total: 0, correct: 0, start: null, perSecond: [] };
  draw();
}

// The word list repeats, so nobody can run out before time ends
const wordAt = (i) => test.words[i % test.words.length];

function draw() {
  const box = h("div", { id: "words" });
    for (let w = 0; w < test.current + 60; w++) {
    const word = wordAt(w), input = test.typed[w] || "", span = h("span");
    const length = Math.max(word.length, input.length);
    for (let i = 0; i < length; i++) {
      let cls = "";
      if (i < input.length) cls = input[i] === word[i] ? "correct" : "wrong";
      else if (w < test.current) cls = "wrong";
      if (w === test.current && i === input.length) cls += " cursor";
      if (w === test.current && i === length - 1 && input.length === length) cls += " cursor-end";
      span.append(h("span", { className: cls }, word[i] ?? input[i]));
    }
    box.append(span);
  }
  const left = test.start === null ? test.seconds
    : Math.max(0, Math.ceil(test.seconds - (performance.now() - test.start) / 1000));
  show(h("h1", { id: "clock" }, left + " s"), h("p", {}, "Words typed: " + test.current), box);
    const now = box.children[test.current];
  box.scrollTop = now.offsetTop - now.offsetHeight - 8; // keep the current word on line 2
}

// A short burst of noise that sounds like a key click
function click() {
  if (!soundOn) return;
  audio = audio || new AudioContext();
  const size = Math.floor(audio.sampleRate * 0.03);
  const buffer = audio.createBuffer(1, size, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < size; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / size) ** 6;
  const source = audio.createBufferSource();
  source.buffer = buffer;
  source.connect(audio.destination);
  source.start();
}

document.addEventListener("keydown", (e) => {
  if (!test || e.ctrlKey || e.metaKey || e.altKey) return;
  const word = wordAt(test.current), input = test.typed[test.current];
  if (e.key === "Backspace") {
    test.typed[test.current] = input.slice(0, -1);
  } else if (e.key.length === 1) {
    e.preventDefault();
    if (e.repeat || (e.key === " " && input === "")) return;
    if (test.start === null) {
      test.start = performance.now();
      test.timer = setInterval(tick, 200);
    }
    if (performance.now() - test.start >= test.seconds * 1000) return;
    if (e.key === " ") {
      test.total++;
      if (input === word) test.correct++;
      test.typed[++test.current] = "";
    } else {
      if (input.length >= word.length + 6) return;
      test.total++;
      if (e.key === word[input.length]) test.correct++;
      test.typed[test.current] += e.key;
    }
    const second = Math.floor((performance.now() - test.start) / 1000);
    test.perSecond[second] = (test.perSecond[second] || 0) + 1;
  } else return;
  click();
  draw();
});

function tick() {
  const passed = (performance.now() - test.start) / 1000;
  if (passed < test.seconds) {
    document.getElementById("clock").textContent = Math.ceil(test.seconds - passed) + " s";
    return;
  }
  clearInterval(test.timer);
  // Consistency: 100 means the same typing speed in every second
  const counts = Array.from({ length: test.seconds }, (_, i) => test.perSecond[i] || 0);
  const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
  const spread = Math.sqrt(counts.reduce((a, b) => a + (b - mean) ** 2, 0) / counts.length);
  const result = { p_competition: test.id, p_typed: test.typed, p_total: test.total,
    p_correct: test.correct, p_consistency: Math.max(0, 100 * (1 - spread / mean)) };
  test = null;
  // Keep a copy in case the internet drops
  localStorage.setItem("pending-" + me.id, JSON.stringify(result));
  send();
}

async function send() {
  const saved = localStorage.getItem("pending-" + me.id);
  if (!saved) return;
  show(h("p", {}, "Saving your result…"));
  const { data, error } = await db.rpc("submit_attempt", JSON.parse(saved));
  if (error) {
    show(h("p", {}, "Not saved: " + error.message), button("Try again", send),
      button("Back", lobby));
    return;
  }
  localStorage.removeItem("pending-" + me.id);
  show(h("h1", {}, "Result saved"),
    table(["WPM", "Accuracy %", "Consistency %", "Errors", "Score"],
      [[data.wpm, data.accuracy, data.consistency, data.errors, data.score]]),
    button("Back", lobby));
}

async function leaderboard(code) {
  const rows = await ask(db.rpc("leaderboard", { p_code: code }));
  show(h("h1", {}, "Leaderboard"),
    table(["Rank", "Name", "WPM", "Accuracy %", "Consistency %", "Errors", "Score"],
      rows.map((r, i) => [i + 1, r.full_name, r.wpm, r.accuracy, r.consistency, r.errors, r.score])),
    button("Back", start));
}

// ---------- Admin ----------
async function admin(editing = {}) {
  const [people, comps, tries] = await Promise.all([
    ask(db.from("profiles").select().eq("is_admin", false).order("name")),
    ask(db.from("competitions").select().order("created_at", { ascending: false })),
    ask(db.from("attempts").select("*, profiles(name, father), competitions(code)"))]);
  const then = async (request) => { await ask(request); admin(); };

  const form = h("form");
  field(form, "Title", "title", { value: editing.title || "" });
  field(form, "Code", "code", { value: editing.code || "" });
  field(form, "Duration (seconds)", "seconds", { type: "number", min: 10, value: editing.seconds || 60 });
  field(form, "Words, separated by spaces", "words",
    { rows: 5, value: (editing.words || []).join(" ") }, "textarea");
  form.append(h("button", {}, editing.id ? "Save changes" : "Create competition"));
  form.onsubmit = (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    v.code = v.code.trim().toUpperCase();
    v.words = v.words.trim().split(/\s+/);
    then(editing.id ? db.from("competitions").update(v).eq("id", editing.id)
      : db.from("competitions").insert(v));
  };

  show(h("h1", {}, "Competitions"),
    table(["Title", "Code", "Seconds", "Status", "Actions"], comps.map((c) =>
      [c.title, c.code, c.seconds, c.is_open ? "Open" : "Closed", h("span", {},
        button(c.is_open ? "Close" : "Open", () =>
          then(db.from("competitions").update({ is_open: !c.is_open }).eq("id", c.id))),
        button("Edit", () => admin(c)),
        button("Delete", () => confirm("Delete it and its results?") &&
          then(db.from("competitions").delete().eq("id", c.id))),
        button("Results", () => leaderboard(c.code)))])),
    form,
    h("h2", {}, "Competitors (" + people.length + ")"),
    table(["Name", "Username", "Phone", "Grade", "Account"], people.map((p) =>
      [p.name + " " + p.father, p.username, p.phone, p.grade,
        button(p.approved ? "Block" : "Approve", () =>
          then(db.from("profiles").update({ approved: !p.approved }).eq("id", p.id)))])),
    h("h2", {}, "Participation"),
    table(["Name", "Code", "Status", "Score", ""], tries.map((t) =>
      [t.profiles.name + " " + t.profiles.father, t.competitions.code,
        t.finished_at ? "Finished" : "Started", t.score,
        button("Reset attempt", () => confirm("Remove this attempt?") &&
          then(db.from("attempts").delete().eq("id", t.id)))])),
    button("Refresh", () => admin()));
}

// ---------- Start ----------
async function start() {
  const { data: { session } } = await db.auth.getSession();
  const nav = document.getElementById("nav");
  nav.replaceChildren();
  if (!session) return authPage(false);
    const { data: profile, error } = await db.from("profiles").select().eq("id", session.user.id).single();
  if (error) {
    if (!error.message.includes("JWT")) return say(error.message);
    await db.auth.signOut({ scope: "local" });
    authPage(false);
    return say("Please sign in again.");
  }
  me = profile;
  nav.append(button("Sign out", async () => {
    if (test) clearInterval(test.timer);
    test = null;
    await db.auth.signOut();
    start();
  }));
  if (me.is_admin) return admin();
  if (localStorage.getItem("pending-" + me.id)) return send();
  lobby();
}
start();

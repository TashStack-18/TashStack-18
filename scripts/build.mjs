// Builds every animated picture on the profile into assets/generated/.
//   In GitHub Actions: reads live stats using GITHUB_TOKEN.
//   On your computer:  node scripts/preview-stats.mjs && node scripts/build.mjs --stats stats.json
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";

// Your text, projects and hackathons live in profile.json. Edit that file, not this one.
const me = JSON.parse(readFileSync("profile.json", "utf8"));
const LILAC = "#b98cff";
const PINK = "#ff6fb5";
// -----------------------------------------------------------------------------

async function loadStats() {
  const i = process.argv.indexOf("--stats");
  if (i > -1) return JSON.parse(readFileSync(process.argv[i + 1], "utf8"));

  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("Set GITHUB_TOKEN or pass --stats <file>");
  const query = `query($login: String!) { user(login: $login) {
    createdAt
    followers { totalCount } following { totalCount } starredRepositories { totalCount }
    pullRequests { totalCount } issues { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC) { totalCount nodes {
      isFork stargazerCount forkCount
      languages(first: 10) { edges { size node { name } } } } }
    contributionsCollection { totalCommitContributions contributionCalendar {
      weeks { contributionDays { date contributionCount } } } }
  } }`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "User-Agent": "profile-builder" },
    body: JSON.stringify({ query, variables: { login: me.login } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub API failed: ${JSON.stringify(json.errors ?? json)}`);
  const u = json.data.user;
  const nodes = u.repositories.nodes;
  const languages = {};
  for (const repo of nodes.filter((r) => !r.isFork)) {
    for (const { size, node } of repo.languages.edges) languages[node.name] = (languages[node.name] ?? 0) + size;
  }
  const cc = u.contributionsCollection;
  // GitHub only answers one year at a time, so ask year by year since the account began
  const history = new Map();
  for (let from = new Date(u.createdAt); from < new Date(); from = new Date(from.getTime() + 365 * 864e5)) {
    const to = new Date(Math.min(from.getTime() + 365 * 864e5 - 1000, Date.now()));
    const part = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "User-Agent": "profile-builder" },
      body: JSON.stringify({
        query: `query($login: String!, $from: DateTime!, $to: DateTime!) { user(login: $login) {
          contributionsCollection(from: $from, to: $to) { contributionCalendar {
            weeks { contributionDays { date contributionCount } } } } } }`,
        variables: { login: me.login, from: from.toISOString(), to: to.toISOString() },
      }),
    }).then((r) => r.json());
    if (part.errors || !part.data) throw new Error(`GitHub API failed: ${JSON.stringify(part.errors ?? part)}`);
    for (const w of part.data.user.contributionsCollection.contributionCalendar.weeks) {
      for (const d of w.contributionDays) history.set(d.date, Math.max(d.contributionCount, history.get(d.date) ?? 0));
    }
  }
  return {
    history: [...history].sort((a, b) => a[0].localeCompare(b[0])),
    createdAt: u.createdAt,
    followers: u.followers.totalCount,
    following: u.following.totalCount,
    starred: u.starredRepositories.totalCount,
    repos: u.repositories.totalCount,
    stars: nodes.reduce((n, r) => n + r.stargazerCount, 0),
    forks: nodes.reduce((n, r) => n + r.forkCount, 0),
    prs: u.pullRequests.totalCount,
    issues: u.issues.totalCount,
    commits: cc.totalCommitContributions,
    languages,
    days: cc.contributionCalendar.weeks.flatMap((w) => w.contributionDays.map((d) => [d.date, d.contributionCount])),
  };
}

const stats = await loadStats();
const days = stats.days;
const total = days.reduce((n, d) => n + d[1], 0);
const history = stats.history ?? days;
const allTime = history.reduce((n, d) => n + d[1], 0);
let run = 0;
let best = 0;
let bestEnd = 0;
history.forEach(([, c], i) => {
  run = c ? run + 1 : 0;
  if (run > best) { best = run; bestEnd = i; }
});
let current = 0;
let currentEnd = 0;
for (let i = history.length - 1; i >= 0; i--) {
  if (history[i][1]) { if (!current) currentEnd = i; current++; }
  else if (i < history.length - 1) break; // today may still be empty
}
const activeDays = days.filter((d) => d[1]).length;
const peak = Math.max(0, ...days.map((d) => d[1]));

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const png = (name) => `data:image/png;base64,${readFileSync(`assets/avatars/${name}.png`).toString("base64")}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Shared look: transparent background, lilac to pink outlines that draw themselves in.
const style = `<style>
  text { font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif; fill: #f4edff; }
  .h { font-size: 24px; font-weight: 800; fill: url(#ink); }
  .b { font-size: 14px; }
  .s { font-size: 12px; fill: #c5b4e3; }
  .k { font-size: 12px; font-weight: 700; letter-spacing: 1px; fill: ${PINK}; }
  .in { animation: in .7s ease both; }
  .once { animation: once .7s ease both; }
  .draw { stroke-dasharray: 100; animation: draw 9s ease infinite both; }
  .bob { animation: bob 3.6s ease-in-out infinite; }
  .breathe { animation: breathe 3.6s ease-in-out infinite; }
  @keyframes breathe { 50% { transform: translateY(4px); } }
  .sway { animation: sway 2.4s ease-in-out infinite; transform-origin: 50% 100%; transform-box: fill-box; }
  .spark { animation: twinkle 3s ease-in-out infinite; transform-origin: center; transform-box: fill-box; }
  @keyframes in { from { opacity: 0; transform: translateY(10px); } }
  @keyframes once { from { opacity: 0; transform: translateY(10px); } }
  @keyframes draw { 0% { stroke-dashoffset: 100; } 18%, 100% { stroke-dashoffset: 0; } }
  @keyframes bob { 50% { transform: translateY(-7px); } }
  @keyframes sway { 0%, 100% { transform: rotate(-2.5deg); } 50% { transform: rotate(2.5deg); } }
  @keyframes twinkle { 0%, 100% { opacity: .2; transform: scale(.6); } 50% { opacity: 1; transform: scale(1); } }
  @media (prefers-color-scheme: light) {
    text { fill: #2b1a47; } .s { fill: #6b5890; } .k { fill: #c2307c; }
    .h { fill: url(#inkDark); }
  }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
</style>`;

const grad = (id, a, b, c) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
const defs = `<defs>
  ${grad("line", LILAC, PINK, LILAC)}
  ${grad("ink", "#d9c2ff", "#ff9fd0", "#d9c2ff")}
  ${grad("inkDark", "#7c3aed", "#d6338a", "#7c3aed")}
  ${grad("wash", "#a970ff", "#ff5fae", "#a970ff")}
</defs>`;

const svg = (w, h, body, label, extra = "", x = 0, y = 0) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}" role="img" aria-label="${esc(label)}">${style}${defs}${extra}${body}</svg>\n`;

const panel = (x, y, w, h, delay = 0) => `
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="url(#wash)" fill-opacity=".07"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" pathLength="100" fill="none" stroke="url(#line)" stroke-width="2" class="draw" style="animation-delay:${delay}s"/>`;

const fade = (delay, body) => `<g class="in" style="animation-delay:${delay.toFixed(2)}s">${body}</g>`;

const seated = (name, x, bottom, size) =>
  `<clipPath id="seat-${name}"><rect x="${x}" y="${bottom - size - 8}" width="${size}" height="${size + 8}"/></clipPath>
  <g clip-path="url(#seat-${name})"><g class="breathe"><image x="${x}" y="${bottom - size}" width="${size}" height="${size}" href="${png(name)}"/></g></g>`;

const hover = (name, x, y, size) =>
  `<linearGradient id="fg-${name}" x1="0" y1="0" x2="0" y2="1"><stop offset=".76" stop-color="#fff"/><stop offset=".99" stop-color="#000"/></linearGradient>
  <mask id="fm-${name}" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${size}" height="${size}"><rect x="${x}" y="${y}" width="${size}" height="${size}" fill="url(#fg-${name})"/></mask>
  <g class="bob"><image x="${x}" y="${y}" width="${size}" height="${size}" href="${png(name)}" mask="url(#fm-${name})"/></g>`;

const sparkle = (x, y, r, delay) =>
  `<path class="spark" style="animation-delay:${delay}s" fill="${PINK}" d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z"/>`;

const out = {};

// ---- 1. holo card -----------------------------------------------------------
{
  const rows = me.card.skills.slice(0, 3).map(([name, type], i) => {
    const y = 370 + i * 26;
    return `<circle cx="30" cy="${y - 5}" r="5" fill="${i === 1 ? PINK : LILAC}"/>
      <text x="44" y="${y}" class="ct" style="font-size:14px;font-weight:600">${esc(name)}</text>
      <text x="278" y="${y}" text-anchor="end" class="cp" style="font-size:11px;letter-spacing:1.5px">${type}</text>`;
  }).join("");

  const tiles = [
    [total, "CONTRIBUTIONS · 1 YEAR"], [esc(me.highlight.value), esc(me.highlight.label)],
    [stats.repos, "PUBLIC REPOS"], [me.hackathons.length, "HACKATHONS"],
  ].map(([value, label], i) => fade(0.9 + i * 0.15, `
    <g transform="translate(${392 + (i % 2) * 241} ${214 + Math.floor(i / 2) * 104})">
      ${panel(0, 0, 227, 90, 0.9 + i * 0.15)}
      <text x="20" y="48" class="h" style="font-size:32px">${value}</text>
      <text x="20" y="71" class="s" style="letter-spacing:1.6px;font-size:11px">${label}</text>
    </g>`)).join("");

  const body = `
  <circle cx="155" cy="155" r="152" fill="url(#blobA)"/>
  <circle cx="240" cy="335" r="152" fill="url(#blobB)"/>
  <g class="bob">
    <g transform="translate(42 30) rotate(-3 150 220)">
      <rect width="300" height="440" rx="24" fill="url(#glass)"/>
      <path d="M24 0H168L0 250V24Q0 0 24 0Z" fill="#fff" opacity=".07"/>
      <rect width="300" height="440" rx="24" fill="none" stroke="url(#holo)" stroke-width="2.5"/>
      <rect x="6" y="6" width="288" height="428" rx="19" fill="none" stroke="#fff" stroke-opacity=".28"/>
      <rect width="300" height="440" rx="24" pathLength="100" fill="none" stroke="#fff" stroke-width="3" style="stroke-dasharray:14 86;animation:run 5s linear infinite"/>
      <text x="22" y="37" class="ct" style="font-size:22px;font-weight:800">${esc(me.name)}</text>
      <text x="278" y="36" text-anchor="end" class="cp" style="font-size:13px">✦ AI</text>
      <rect x="22" y="56" width="256" height="264" rx="16" fill="url(#art)" stroke="#fff" stroke-opacity=".45"/>
      <image x="22" y="56" width="256" height="264" preserveAspectRatio="xMidYMid slice" clip-path="url(#artClip)" href="${png("main")}"/>
      <rect x="22" y="56" width="256" height="264" rx="16" fill="none" stroke="#fff" stroke-opacity=".45"/>
      <text x="150" y="342" text-anchor="middle" class="ct" style="font-size:10px;letter-spacing:2px;opacity:.85">${esc(me.card.tagline.toUpperCase())} · SINCE ${stats.createdAt.slice(0, 4)}</text>
      ${rows}
      <g clip-path="url(#cardClip)" style="mix-blend-mode:screen">
        <g style="animation:sweep 4.5s ease-in-out infinite"><rect y="-90" width="150" height="640" fill="url(#foil)" transform="rotate(22 75 220)"/></g>
      </g>
    </g>
  </g>
  ${fade(0.2, `<text x="392" y="72" class="k" style="font-size:19px;letter-spacing:5px">✦ HELLO, I'M</text>`)}
  ${fade(0.4, `<text x="390" y="130" class="h" style="font-size:46px">${esc(me.name)}</text>`)}
  ${fade(0.6, `<text x="392" y="166" class="b" style="font-size:16px">${esc(me.role)}</text>`)}
  <path d="M392 188H860" pathLength="100" stroke="url(#wash)" stroke-width="2" class="draw" style="animation-delay:.7s"/>
  ${tiles}
  ${fade(1.7, `<text x="392" y="452" class="s" style="font-style:italic;font-size:19px">${esc(me.motto)}</text>`)}
  ${[[368, 50, 9, 0], [24, 470, 6, 1], [866, 70, 11, 0.5], [880, 440, 7, 1.6], [720, 36, 5, 2.2], [370, 420, 6, 2.7]].map((s) => sparkle(...s)).join("")}`;

  out.hero = svg(900, 490, body, `Holo card of ${me.name}`, `<style>
    @keyframes sweep { 0% { transform: translateX(-420px); } 65%, 100% { transform: translateX(470px); } }
    @keyframes run { to { stroke-dashoffset: -100; } }
    .ct { fill: #fff; } .cp { fill: #ffc3e2; font-weight: 700; }
    @media (prefers-color-scheme: light) { .ct { fill: #2b1a47; } .cp { fill: #b02a70; } }
  </style><defs>
    ${grad("holo", LILAC, PINK, "#c9a7ff")}
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".17"/><stop offset=".45" stop-color="${LILAC}" stop-opacity=".10"/>
      <stop offset="1" stop-color="${PINK}" stop-opacity=".22"/></linearGradient>
    <linearGradient id="art" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${LILAC}" stop-opacity=".45"/><stop offset="1" stop-color="${PINK}" stop-opacity=".45"/></linearGradient>
    <radialGradient id="blobA"><stop offset="0" stop-color="${LILAC}" stop-opacity=".55"/><stop offset="1" stop-color="${LILAC}" stop-opacity="0"/></radialGradient>
    <radialGradient id="blobB"><stop offset="0" stop-color="${PINK}" stop-opacity=".5"/><stop offset="1" stop-color="${PINK}" stop-opacity="0"/></radialGradient>
    <linearGradient id="foil" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${LILAC}" stop-opacity="0"/><stop offset=".3" stop-color="${PINK}" stop-opacity=".28"/>
      <stop offset=".5" stop-color="#fff" stop-opacity=".4"/><stop offset=".7" stop-color="${LILAC}" stop-opacity=".28"/>
      <stop offset="1" stop-color="${PINK}" stop-opacity="0"/></linearGradient>
    <clipPath id="cardClip"><rect width="300" height="440" rx="20"/></clipPath>
    <clipPath id="artClip"><rect x="22" y="56" width="256" height="264" rx="16"/></clipPath>
  </defs>`);
}

// A round framed portrait with a slowly turning ring.
const portrait = (cx, cy, r) => `<clipPath id="portrait"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#face)"/>
    <g clip-path="url(#portrait)"><image x="${cx - r * 1.13}" y="${cy - r * 1.04}" width="${r * 2.26}" height="${r * 2.26}" href="${png("main")}"/></g>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="url(#line)" stroke-width="3"/>
    <circle cx="${cx}" cy="${cy}" r="${r + 8}" pathLength="100" fill="none" stroke="url(#line)" stroke-width="1.5" style="stroke-dasharray:22 78;animation:orbit 7s linear infinite"/>`;
const portraitDefs = `<style>@keyframes orbit { to { stroke-dashoffset: -100; } }</style>
    <defs><linearGradient id="face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e4d0ff"/><stop offset="1" stop-color="#ff9fd0"/></linearGradient></defs>`;

// ---- 2. about, with the framed portrait --------------------------
{
  // Each entry in "about" (profile.json) is one short paragraph. Words between **stars** are highlighted.
  // Long paragraphs wrap onto more lines by themselves.
  let y = 84;
  const items0 = me.about.map((text, i) => {
    const parts = text.split("**");
    const words = parts.flatMap((part, n) => part.split(" ").filter(Boolean).map((word, k) =>
      ({ word, bold: n % 2 === 1, glue: k === 0 && n > 0 && !part.startsWith(" ") && !parts[n - 1].endsWith(" ") })));
    const lines = [[]];
    let length = 0;
    for (const w of words) {
      if (length + w.word.length > 76 && !w.glue) { lines.push([]); length = 0; }
      lines.at(-1).push(w);
      length += w.word.length + 1;
    }
    const top = y;
    y += lines.length * 22 + 14;
    return fade(0.5 + i * 0.35, lines.map((line, n) =>
      `<text x="30" y="${top + n * 22}" class="b" style="font-size:15.5px">${line.map((w, k) =>
        `<tspan${w.bold ? ' class="cp"' : ""}>${k && !w.glue ? " " : ""}${esc(w.word)}</tspan>`).join("")}</text>`).join(""));
  }).join("");
  const quoteY = y - 6;
  const items = items0 + fade(2.4, `<rect x="30" y="${quoteY}" width="4" height="28" rx="2" fill="url(#wash)"/>
    <text x="46" y="${quoteY + 20}" class="h" style="font-size:18px;font-style:italic">${esc(me.line)}</text>`);
  const h = Math.max(300, quoteY + 56);

  out.about = svg(900, h, `${panel(6, 6, 888, h - 12)}
    <text x="30" y="48" class="h">About me</text>
    ${items}
    ${portrait(752, h / 2, 108)}`, "About me",
    portraitDefs + `<style>.cp { fill: #ff9fd0; font-weight: 700; } @media (prefers-color-scheme: light) { .cp { fill: #b02a70; } }</style>`);
}
// ---- 2b. currently learning -------------------------------------------------
{
  const rows = Math.max(...me.learning.map((c) => c.items.length));
  const h = 124 + rows * 34;
  const columns = me.learning.map((column, c) => {
    const mid = 234 + c * 432;
    return `<rect x="${mid - 140}" y="66" width="280" height="30" rx="12" fill="url(#wash)" fill-opacity=".26" stroke="url(#line)" stroke-width="2"/>
      <text x="${mid}" y="86" text-anchor="middle" class="w">${esc(column.title.toUpperCase())}</text>` +
      column.items.map((item, i) => fade(0.5 + (i + c) * 0.18, `<rect x="${mid - 140}" y="${106 + i * 34}" width="280" height="26" rx="13" fill="url(#wash)" fill-opacity=".10" stroke="url(#line)" stroke-opacity=".55"/>
        <text x="${mid}" y="${124 + i * 34}" text-anchor="middle" class="b" style="font-size:13px">${esc(item)}</text>`)).join("");
  }).join("");
  out.learning = svg(900, h, `${panel(6, 6, 888, h - 12)}<text x="30" y="46" class="h">Currently learning</text>${columns}`,
    "Currently learning: " + me.learning.flatMap((c) => c.items).join(", "),
    `<style>.w { fill: #fff; font-weight: 800; font-size: 12px; letter-spacing: 1.5px; } @media (prefers-color-scheme: light) { .w { fill: #2b1a47; } }</style>`);
}

// ---- 3. tech stack: one card, a row for each kind, with the coding avatar -------------
// Edit "stack" in profile.json. Names that also appear in "icons" get their logo.
{
  const url = `https://skillicons.dev/icons?i=${me.icons.map(([key]) => key).join(",")}&theme=dark`;
  // Use the fresh icon strip when online, otherwise the copy saved last time.
  try {
    const res = await fetch(url);
    if (res.ok) writeFileSync("assets/raw/icons.svg", await res.text());
  } catch {}
  const strip = readFileSync("assets/raw/icons.svg").toString("base64");
  // The strip holds every icon side by side, 56.25 apart and 48 wide.
  const natural = (me.icons.length * 300 - 44) * 0.1875;
  const logo = new Map(me.icons.map(([, name], i) => [name, i]));

  let y = 66;
  let chips = "";
  me.stack.forEach(([kind, items], row) => {
    const top = y;
    let x = 170;
    const body = items.map((item) => {
      const icon = logo.get(item);
      const width = Math.round(item.length * 7.3 + 24 + (icon === undefined ? 0 : 22));
      if (x + width > 660) { x = 170; y += 34; }
      const chip = `<rect x="${x}" y="${y}" width="${width}" height="28" rx="9" fill="url(#wash)" fill-opacity=".10" stroke="url(#line)" stroke-opacity=".55"/>` +
        (icon === undefined ? "" : `<svg x="${x + 8}" y="${y + 5}" width="18" height="18" viewBox="${icon * 56.25} 0 48 48"><use href="#strip"/></svg>`) +
        `<text x="${x + width / 2 + (icon === undefined ? 0 : 11)}" y="${y + 19}" text-anchor="middle" class="b" style="font-size:13px;font-weight:600">${esc(item)}</text>`;
      x += width + 7;
      return chip;
    }).join("");
    y += 42;
    chips += fade(0.4 + row * 0.15, `<rect x="30" y="${top}" width="126" height="28" rx="9" fill="url(#wash)" fill-opacity=".26" stroke="url(#line)" stroke-width="2"/>
      <text x="93" y="${top + 19}" text-anchor="middle" class="w">${esc(kind.toUpperCase())}</text>${body}`);
  });
  const h = y + 6;

  const href = png("laptop");
  const codeLines = [[0, 34, PINK], [8, 46, LILAC], [8, 28, "#ffc3e2"], [16, 36, LILAC], [0, 20, PINK]].map(([dx, w, color], i) =>
    `<rect class="type" x="${822 + dx}" y="${44 + i * 10}" width="${w}" height="4" rx="2" fill="${color}" style="animation-delay:${i * 0.45}s"/>`).join("");
  const symbols = [["&lt;/&gt;", 842, 0], ["{ }", 868, 1.1], [";", 826, 2.2]].map(([t, x, delay]) =>
    `<text class="rise" x="${x}" y="182" style="animation-delay:${delay}s;fill:${PINK};font-size:15px;font-weight:700">${t}</text>`).join("");

  out.stack = svg(900, h, `${panel(6, 6, 888, h - 12)}<text x="30" y="46" class="h">Tech stack</text>${chips}
    <g transform="translate(668 ${h - 208}) scale(1.01)"><g class="coding"><image width="200" height="200" href="${href}"/></g></g>
    <g transform="translate(-6 -4)">
    <rect x="812" y="26" width="82" height="76" rx="9" fill="#1d1233" stroke="url(#line)" stroke-width="1.5"/>
    <circle cx="822" cy="35" r="2.5" fill="${PINK}"/><circle cx="830" cy="35" r="2.5" fill="${LILAC}"/>
    ${codeLines}<rect class="cursor" x="846" y="83" width="5" height="9" fill="#fff"/>
    ${symbols}</g>`, "Tech stack: " + me.stack.map(([kind, items]) => `${kind}: ${items.join(", ")}`).join(". "), `<style>
    .w { fill: #fff; font-weight: 800; font-size: 11px; letter-spacing: 1px; }
    @media (prefers-color-scheme: light) { .w { fill: #2b1a47; } }
    .coding { animation: coding 2.8s ease-in-out infinite; }
    .type { transform-box: fill-box; transform-origin: left; animation: type 3.2s steps(9) infinite; }
    .rise { opacity: 0; animation: rise 3.3s ease-out infinite; }
    .cursor { animation: blink .9s steps(1) infinite; }
    @keyframes coding { 50% { transform: translateY(-2.5px); } }
    @keyframes type { 0% { transform: scaleX(0); } 45%, 92% { transform: scaleX(1); } 100% { transform: scaleX(0); } }
    @keyframes rise { 0% { opacity: 0; transform: translateY(0); } 20% { opacity: 1; } 100% { opacity: 0; transform: translateY(-62px); } }
    @keyframes blink { 50% { opacity: 0; } }
  </style><defs><image id="strip" width="${natural}" height="48" href="data:image/svg+xml;base64,${strip}"/></defs>`);
}

// ---- 4. projects ------------------------------------------------------------
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
out["projects-title"] = svg(900, 62, `<text x="14" y="38" class="h">Projects</text>
  <rect x="14" y="50" width="872" height="3" rx="1.5" fill="url(#wash)" fill-opacity=".8"/>`, "Projects");
me.projects.forEach((p, i) => {
  out[`project-${slug(p.title)}`] = svg(440, 150, `${panel(4, 4, 432, 142, i * 0.15)}
    ${fade(0.3 + i * 0.15, `<text x="24" y="42" class="h" style="font-size:20px">${esc(p.title)}</text>
    ${p.lines.map((l, n) => `<text x="24" y="${72 + n * 20}" class="b">${esc(l)}</text>`).join("")}
    <circle cx="29" cy="123" r="5" fill="url(#line)"/><text x="42" y="127" class="s">${esc(p.tag)}</text>
    ${p.type ? `<rect x="330" y="110" width="88" height="25" rx="12.5" fill="url(#wash)" fill-opacity=".3" stroke="url(#line)" stroke-width="1.5"/>
    <text x="374" y="127" text-anchor="middle" class="b" style="font-size:12px;font-weight:700">${esc(p.type)}</text>` : ""}`)}
    ${sparkle(408, 30, 8, i * 0.5)}`, `${p.title}: ${p.lines.join(" ")}`);
});

// ---- 5. hackathons: the wins on show, the rest as small tiles --------------
// GitHub can't put links inside a picture, so the card is cut into pieces that sit
// edge to edge. Each entry's "link" in profile.json is what its piece opens.
const hackathonRows = [];
// Each entry in profile.json: name, project, focus, result, note, highlight (true = large card).
{
  const wins = me.hackathons.filter((x) => x.highlight);
  const others = me.hackathons.filter((x) => !x.highlight);
  const tag = (item) => [item.project, item.focus].filter(Boolean).join("  ·  ");
  const wrap = (text, max) => (text || "").split(" ").filter(Boolean).reduce((lines, word) => {
    if (lines.length && (lines.at(-1) + " " + word).length <= max) lines[lines.length - 1] += " " + word;
    else lines.push(word);
    return lines;
  }, []);
  const wide = (656 - 14 * (wins.length - 1)) / Math.max(1, wins.length);
  const big = wins.map((item, i) => {
    const x = 224 + i * (wide + 14);
    const [icon, ...value] = item.result.split(" ");
    return fade(0.5 + i * 0.25, `
      <rect x="${x}" y="66" width="${wide}" height="204" rx="18" fill="url(#wash)" fill-opacity=".22" stroke="url(#line)" stroke-width="2"/>
      <text x="${x + 18}" y="118" style="font-size:40px">${icon}</text>
      <text x="${x + 78}" y="104" class="h" style="font-size:30px">${esc(value.join(" "))}</text>
      <text x="${x + 79}" y="127" class="s">${esc(item.note || "")}</text>
      <path d="M${x + 18} 146H${x + wide - 18}" stroke="url(#wash)" stroke-opacity=".6"/>
      <text x="${x + 18}" y="180" class="b" style="font-size:17px;font-weight:800">${esc(item.name)}</text>
      <text x="${x + 18}" y="208" class="cp" style="font-size:14px">${esc(tag(item))}</text>
      ${wrap(item.mine, 44).map((line, n) => `<text x="${x + 18}" y="${236 + n * 17}" class="b" style="font-size:12.5px">${esc(line)}</text>`).join("")}
      ${sparkle(x + wide - 22, 90, 8, i * 0.9)}`);
  });
  const small = others.map((item, i) => {
    const x = 30 + (i % 3) * 285;
    const y = 286 + Math.floor(i / 3) * 152;
    const lines = [""];
    for (const word of item.name.split(" ")) {
      if (lines.at(-1) && (lines.at(-1) + " " + word).length > 26) lines.push(word);
      else lines[lines.length - 1] += (lines.at(-1) ? " " : "") + word;
    }
    return fade(1 + i * 0.2, `
      <rect x="${x}" y="${y}" width="270" height="140" rx="14" fill="url(#wash)" fill-opacity=".08"/>
      <rect x="${x}" y="${y + 18}" width="4" height="104" rx="2" fill="url(#wash)"/>
      ${lines.map((line, n) => `<text x="${x + 18}" y="${y + 26 + n * 18}" class="b" style="font-weight:700">${esc(line)}</text>`).join("")}
      <text x="${x + 18}" y="${y + 68}" class="cp" style="font-size:12px">${esc(tag(item))}</text>
      <text x="${x + 18}" y="${y + 87}" class="s" style="font-size:12px">${esc(item.result)}</text>
      ${wrap(item.mine, 39).map((line, n) => `<text x="${x + 18}" y="${y + 111 + n * 16}" class="b" style="font-size:11.5px">${esc(line)}</text>`).join("")}`);
  });
  const rowCount = Math.ceil(others.length / 3);
  const h = 302 + rowCount * 152 - 4;
  const style = `<style>.cp { fill: #ff9fd0; font-weight: 700; } @media (prefers-color-scheme: light) { .cp { fill: #b02a70; } } .draw { animation: none; stroke-dasharray: none; }</style>`;
  // one piece: the whole card's frame, plus only what falls inside this window
  const piece = (name, x, y, w, ph, body, alt, link) => {
    out[name] = svg(w, ph, panel(6, 6, 888, h - 12) + body, alt, style, x, y);
    return { name, alt, link, width: Math.floor((w / 900) * 10000) / 100 };
  };
  const title = `<text x="30" y="46" class="h">Hackathon projects and experiences</text>`;
  hackathonRows.push([piece("hackathons-title", 0, 0, 900, 58, title, "Hackathon projects and experiences")]);
  const edges = [217, ...wins.slice(1).map((_, i) => Math.round(224 + (i + 1) * (wide + 14) - 7)), 900];
  hackathonRows.push([
    piece("hackathons-trophy", 0, 58, 217, 220, hover("trophy", 18, 62, 196), ""),
    ...wins.map((item, i) => piece(`hackathons-win-${i}`, edges[i], 58, edges[i + 1] - edges[i], 220, big[i], `${item.name}: ${item.result}. ${item.mine || ""}`, item.link)),
  ]);
  const cuts = [0, 307, 593, 900];
  for (let r = 0; r < rowCount; r++) {
    const top = 278 + r * 152;
    hackathonRows.push([0, 1, 2].map((c) => {
      const item = others[r * 3 + c];
      return piece(`hackathons-tile-${r * 3 + c}`, cuts[c], top, cuts[c + 1] - cuts[c], r === rowCount - 1 ? h - top : 152,
        item ? small[r * 3 + c] : "", item ? `${item.name}: ${item.result}. ${item.mine || ""}` : "", item?.link);
    }));
  }
}

// ---- 6. stats ---------------------------------------------------------------
{
  const list = (x, title, rows, delay) => `<text x="${x}" y="84" class="k">${title}</text>` +
    rows.map((r, i) => fade(delay + i * 0.12, `<circle cx="${x + 4}" cy="${108 + i * 25}" r="3.5" fill="url(#line)"/>
      <text x="${x + 18}" y="${113 + i * 25}" class="b">${esc(r)}</text>`)).join("");

  const joined = new Date(stats.createdAt).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  const activity = [`${plural(stats.commits, "commit")} this year`, plural(stats.prs, "pull request"), plural(stats.issues, "issue"), `Joined ${joined}`];
  const community = [plural(stats.followers, "follower"), `Following ${stats.following}`, `Starred ${stats.starred}`, plural(stats.forks, "fork")];
  const work = [`${stats.repos} public repos`, plural(activeDays, "active day"), `Current streak: ${plural(current, "day")}`, `Best streak: ${plural(best, "day")}`];

  const sum = Object.values(stats.languages).reduce((a, b) => a + b, 0) || 1;
  const langs = Object.entries(stats.languages).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const shades = ["#a56bff", "#ff5fae", "#d3b3ff", "#ffa6d2", "#7c4dd6", "#d63d8f"];
  let lx = 30;
  const bar = langs.map(([, size], i) => {
    const w = (size / sum) * 390;
    const r = `<rect x="${lx.toFixed(1)}" y="262" width="${w.toFixed(1)}" height="12" fill="${shades[i]}"/>`;
    lx += w;
    return r;
  }).join("");
  const legend = langs.map(([name, size], i) => {
    const x = 30 + (i % 2) * 200;
    const y = 300 + Math.floor(i / 2) * 26;
    return fade(1 + i * 0.1, `<circle cx="${x + 5}" cy="${y - 4}" r="5" fill="${shades[i]}"/>
      <text x="${x + 18}" y="${y}" class="b">${esc(name)}</text>
      <text x="${x + 180}" y="${y}" text-anchor="end" class="s">${((size / sum) * 100).toFixed(1)}%</text>`);
  }).join("");

  // 3D contribution calendar
  const TW = 6.6;
  const TH = 3.6;
  const tops = ["#8a7ab0", "#c9a7ff", "#b47cff", "#e070d0", "#ff5fae"];
  const offset = new Date(`${days[0][0]}T00:00:00Z`).getUTCDay();
  const cubes = days.map(([, count], i) => {
    const week = Math.floor((i + offset) / 7);
    const day = (i + offset) % 7;
    const level = count === 0 ? 0 : count < 3 ? 1 : count < 6 ? 2 : count < 10 ? 3 : 4;
    const h = count ? 5 + Math.min(count, 14) * 3 : 2;
    const x = 500 + (week - day) * TW;
    const y = 190 + (week + day) * TH - h;
    const c = tops[level];
    const o = level ? 1 : 0.28;
    return { order: week + day, svg: `<g class="once" style="animation-delay:${(0.6 + week * 0.025).toFixed(2)}s"><g opacity="${o}">
      <path d="M${x} ${y}l${TW} ${TH}l${-TW} ${TH}l${-TW} ${-TH}z" fill="${c}"/>
      <path d="M${x - TW} ${y + TH}l${TW} ${TH}v${h}l${-TW} ${-TH}z" fill="${c}"/><path d="M${x - TW} ${y + TH}l${TW} ${TH}v${h}l${-TW} ${-TH}z" fill="#000" opacity=".22"/>
      <path d="M${x} ${y + 2 * TH}l${TW} ${-TH}v${h}l${-TW} ${TH}z" fill="${c}"/><path d="M${x} ${y + 2 * TH}l${TW} ${-TH}v${h}l${-TW} ${TH}z" fill="#000" opacity=".4"/>
    </g></g>` };
  }).sort((a, b) => a.order - b.order).map((c) => c.svg).join("");

  out.stats = svg(900, 460, `${panel(6, 6, 888, 446)}
    <text x="30" y="48" class="h">GitHub stats</text>
    <text x="870" y="46" text-anchor="end" class="s">updated ${days.at(-1)[0]}</text>
    ${list(30, "ACTIVITY", activity, 0.4)}${list(330, "COMMUNITY", community, 0.6)}${list(630, "BUILDING", work, 0.8)}
    <path d="M30 218H870" stroke="url(#wash)" stroke-opacity=".5"/>
    <text x="30" y="246" class="k">MOST USED LANGUAGES</text>
    <clipPath id="bar"><rect x="30" y="262" width="390" height="12" rx="6"/></clipPath><g clip-path="url(#bar)">${bar}</g>${legend}
    <text x="870" y="246" text-anchor="end" class="k">CONTRIBUTIONS IN 3D</text>
    ${cubes}
    <text x="30" y="430" class="s">Busiest day: ${peak} · Average on active days: ${(total / (activeDays || 1)).toFixed(1)}</text>`, `GitHub statistics for ${me.login}`);
}

// ---- 6b. streaks: total, current and longest ------------------------------
{
  const nice = (iso, year) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US",
    { month: "short", day: year ? undefined : "numeric", year: year ? "numeric" : undefined, timeZone: "UTC" });
  const range = (length, end) => !length ? "starts with the next commit"
    : length === 1 ? nice(history[end][0]) : `${nice(history[end - length + 1][0])} - ${nice(history[end][0])}`;
  const column = (x, value, label, dates, delay) => fade(delay, `
    <text x="${x}" y="96" text-anchor="middle" class="h" style="font-size:44px">${value}</text>
    <text x="${x}" y="134" text-anchor="middle" class="b" style="font-weight:700">${label}</text>
    <text x="${x}" y="158" text-anchor="middle" class="s">${esc(dates)}</text>`);
  out.streak = svg(900, 200, `${panel(6, 6, 888, 188)}
    <path d="M300 46V158M600 46V158" stroke="url(#wash)" stroke-opacity=".45" stroke-width="2"/>
    ${column(153, allTime.toLocaleString("en-US"), "Total contributions", `${nice(stats.createdAt.slice(0, 10), true)} - today`, 0.3)}
    ${column(747, best, "Longest streak", range(best, bestEnd), 0.7)}
    ${fade(0.5, `
      <circle cx="450" cy="86" r="48" fill="url(#wash)" fill-opacity=".14" stroke="url(#line)" stroke-width="5"/>
      <rect x="434" y="24" width="32" height="28" rx="14" fill="#1b1428"/>
      <text x="450" y="47" text-anchor="middle" style="font-size:24px">\u{1F525}</text>
      <text x="450" y="102" text-anchor="middle" class="h" style="font-size:44px">${current}</text>
      <text x="450" y="160" text-anchor="middle" class="cp" style="font-size:15px">Current streak</text>
      <text x="450" y="180" text-anchor="middle" class="s">${esc(range(current, currentEnd))}</text>`)}
    ${sparkle(40, 34, 8, 0.4)}${sparkle(860, 166, 8, 1.6)}`,
    `${allTime} total contributions, current streak ${current}, longest streak ${best}`,
    `<style>.cp { fill: #ff9fd0; font-weight: 700; } @media (prefers-color-scheme: light) { .cp { fill: #b02a70; } rect[fill="#1b1428"] { fill: #fff; } }</style>`);
}

// ---- 7. contribution maze ---------------------------------------------------
{
  const P = 20;
  const X0 = 14;
  const Y0 = 62;
  const offset = new Date(`${days[0][0]}T00:00:00Z`).getUTCDay();
  const weeks = Math.ceil((days.length + offset) / 7);
  const count = new Map(days.map(([, n], i) => [i + offset, n]));
  const W = X0 * 2 + weeks * P - 2;

  // Lines copied from your reference. flat: [row line, from col, to col]  upright: [col line, from row, to row]
  const walls = [[1,8,12],[1,21,24],[1,29,32],[1,41,45],[2,0,2],[2,6,10],[2,13,19],[2,34,40],[2,43,47],[2,51,53],
    [3,2,4],[3,18,19],[3,25,26],[3,27,28],[3,34,35],[3,49,51],[4,8,12],[4,19,21],[4,25,28],[4,32,34],[4,41,45],
    [5,0,2],[5,4,5],[5,13,19],[5,20,22],[5,31,33],[5,34,40],[5,48,49],[5,51,53],[6,1,3],[6,5,7],[6,46,48],[6,50,52]];
  const posts = [[4,1,5],[3,4,5],[6,2,5],[8,4,6],[12,1,2],[12,3,4],[16,2,3],[16,4,5],[19,3,4],[21,1,4],[20,5,6],[22,5,6],
    [25,2,4],[28,2,4],[31,5,6],[33,5,6],[32,1,4],[34,3,4],[37,2,3],[37,4,5],[41,1,2],[41,3,4],[45,4,6],[47,2,5],[49,1,5],[50,4,5]];
  const blocked = (a, b) => (a[0] === b[0]
    ? walls.some(([r, from, to]) => r === Math.max(a[1], b[1]) && a[0] >= from && a[0] < to)
    : posts.some(([col, from, to]) => col === Math.max(a[0], b[0]) && a[1] >= from && a[1] < to));
  const id = ([x, y]) => x * 7 + y;
  const around = (p) => [[p[0] + 1, p[1]], [p[0], p[1] + 1], [p[0] - 1, p[1]], [p[0], p[1] - 1]]
    .filter(([x, y]) => x >= 0 && x < weeks && y >= 0 && y < 7 && !blocked(p, [x, y]));
  const walk = (start, goal) => {
    const queue = [[start]];
    const seen = new Set([id(start)]);
    while (queue.length) {
      const path = queue.shift();
      if (id(path.at(-1)) === goal) return path.slice(1);
      for (const next of around(path.at(-1))) {
        if (!seen.has(id(next))) { seen.add(id(next)); queue.push([...path, next]); }
      }
    }
    return [];
  };

  // She sweeps left to right over your contributions, then walks back.
  const snake = (i) => (Math.floor(i / 7) % 2 ? 6 - (i % 7) : i % 7);
  const food = [...count].filter(([, n]) => n > 0).map(([i]) => i)
    .sort((a, b) => Math.floor(a / 7) - Math.floor(b / 7) || snake(a) - snake(b));
  const route = [[0, 3]];
  const eatenAt = new Map([[3, 0]]);
  const go = (target) => {
    for (const p of walk(route.at(-1), target)) {
      route.push(p);
      if (!eatenAt.has(id(p))) eatenAt.set(id(p), route.length - 1);
    }
  };
  for (const target of food) if (!eatenAt.has(target)) go(target);
  go(3);
  const last = route.length - 1;
  const DUR = (last * 0.17).toFixed(2);

  let cells = "";
  for (const [i, n] of count) {
    const x = X0 + Math.floor(i / 7) * P;
    const y = Y0 + (i % 7) * P;
    cells += `<rect x="${x}" y="${y}" width="18" height="18" rx="4" fill="${LILAC}" fill-opacity=".09"/>`;
    if (!n) continue;
    const fill = n < 3 ? "#56308a" : n < 6 ? "#8b52c9" : n < 10 ? "#c864c4" : "#ff6fb5";
    cells += `<rect x="${x}" y="${y}" width="18" height="18" rx="4" fill="${fill}" fill-opacity=".88"/>`;
  }

  const lines = walls.map(([r, a, b]) => `M${X0 + a * P - 1} ${Y0 + r * P - 1}H${X0 + b * P - 1}`).join("") +
    posts.map(([col, a, b]) => `M${X0 + col * P - 1} ${Y0 + a * P - 1}V${Y0 + b * P - 1}`).join("");

  let months = "";
  let seenMonth = -1;
  let lastLabel = -3;
  for (let w = 0; w < weeks; w++) {
    const date = new Date(`${days[Math.max(0, w * 7 - offset)][0]}T00:00:00Z`);
    if (date.getUTCMonth() === seenMonth) continue;
    seenMonth = date.getUTCMonth();
    if (w - lastLabel < 3) continue;
    lastLabel = w;
    months += `<text x="${X0 + w * P}" y="52" class="s" style="font-size:12px">${date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}</text>`;
  }

  const points = route.map(([x, y]) => `${X0 + x * P + 9} ${Y0 + y * P + 9}`).join(";");
  // She faces the way she is going: the picture looks left, so mirror it for rightward steps.
  // While moving straight up or down she keeps the last way she faced.
  const faces = [];
  const turnTimes = [];
  for (let i = 0; i < last; i++) {
    const dx = route[i + 1][0] - route[i][0];
    const face = dx > 0 ? "-1 1" : dx < 0 ? "1 1" : faces.at(-1) ?? "-1 1";
    if (face === faces.at(-1)) continue;
    faces.push(face);
    turnTimes.push((i / last).toFixed(5));
  }
  const turn = `<animateTransform attributeName="transform" type="scale" dur="${DUR}s" repeatCount="indefinite" calcMode="discrete" values="${faces.join(";")}" keyTimes="${turnTimes.join(";")}"/>`;
  const open = "M54 168L-30 136L-30 200Z";
  const shut = "M54 168L-30 167L-30 169Z";
  const head = `data:image/png;base64,${readFileSync("assets/avatars/barbie.png").toString("base64")}`;
  const chomp = `<mask id="bite" maskUnits="userSpaceOnUse" x="-40" y="-10" width="320" height="240">
    <rect x="-40" y="-10" width="320" height="240" fill="#fff"/>
    <path fill="#000" d="${open}"><animate attributeName="d" dur=".64s" repeatCount="indefinite" values="${open};${shut};${open}"/></path></mask>`;

  const H = Y0 + 7 * P + 8;
  out.graph = svg(W, H, `
    <text x="${X0}" y="24" class="h" style="font-size:21px">✦ ${total} contributions in the last year</text>
    <text x="${W - X0}" y="23" text-anchor="end" class="s">${plural(activeDays, "active day")} · best streak ${plural(best, "day")} · busiest day ${peak}</text>
    ${months}${cells}
    <path d="${lines}" fill="none" stroke="url(#wall)" stroke-width="1.8" stroke-linecap="square"/>
    <g><animateTransform attributeName="transform" type="translate" dur="${DUR}s" repeatCount="indefinite" values="${points}"/>
      <g>${turn}<g transform="scale(.105) translate(-130 -107)"><image width="261" height="214" href="${head}" mask="url(#bite)"/></g></g></g>`,
    `${total} contributions in the last year`, `<defs>${chomp}<linearGradient id="wall" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="0">
      <stop offset="0" stop-color="${LILAC}"/><stop offset=".5" stop-color="${PINK}"/><stop offset="1" stop-color="${LILAC}"/></linearGradient></defs>`);
}

// ---- 8. footer --------------------------------------------------------------
out.footer = svg(900, 210, `${panel(6, 20, 888, 184)}
  ${seated("wave", 40, 203, 178)}
  ${fade(0.4, `<text x="480" y="108" text-anchor="middle" class="h" style="font-size:28px">Thanks for stopping by ✦</text>`)}
  ${fade(0.8, `<text x="480" y="142" text-anchor="middle" class="b">Let's build something interesting.</text>`)}
  ${sparkle(780, 60, 12, 0)}${sparkle(830, 160, 8, 1)}${sparkle(728, 52, 6, 2)}`, "Thanks for stopping by");

rmSync("assets/generated", { recursive: true, force: true });
mkdirSync("assets/generated", { recursive: true });
for (const [name, content] of Object.entries(out)) writeFileSync(`assets/generated/${name}.svg`, content);
// clear out pictures that are no longer made
for (const file of readdirSync("assets/generated")) if (!out[file.replace(/\.svg$/, "")]) rmSync(`assets/generated/${file}`);
console.log(`${Object.keys(out).length} pictures written; ${total} contributions, streak ${current}, best ${best}`);

const attr = (t) => esc(t).replace(/"/g, "&quot;");
const block = (inner) => `<p align="center">\n${inner}\n</p>\n`;
// The ?v= part changes whenever a picture changes, so browsers never show an old cached copy.
const version = (file) => createHash("sha1").update(out[file]).digest("hex").slice(0, 8);
const pic = (file, alt, width = "100%") => `<img src="./assets/generated/${file}.svg?v=${version(file)}" width="${width}" alt="${attr(alt)}">`;
const badge = (href, label, message, color, logo) =>
  `  <a href="${attr(href)}"><img src="https://img.shields.io/badge/${label}-${encodeURIComponent(message.replace(/-/g, "--").replace(/_/g, "__"))}-${color}?style=for-the-badge&logo=${logo}&logoColor=white&labelColor=3B1D63" alt="${label}"></a>`;
writeFileSync("README.md", [
  "<!-- This file is rebuilt automatically. Edit profile.json instead. -->\n",
  block("  " + pic("hero", `${me.name}: ${me.role}`)),
  block("  " + pic("about", "About me: " + me.about.map((text) => text.replaceAll("**", "")).join(" ") + " " + me.line)),
  block("  " + pic("learning", "Currently learning: " + me.learning.flatMap((c) => c.items).join(", "))),
  block("  " + pic("stack", "Tech stack: " + me.stack.map(([kind, items]) => `${kind}: ${items.join(", ")}`).join(". "))),
  block("  " + pic("projects-title", "Projects")),
  block(me.projects.map((p) => {
    const image = pic(`project-${slug(p.title)}`, `${p.title}${p.type ? ` (${p.type} project)` : ""}: ${p.lines.join(" ")}`, "49%");
    return p.link ? `  <a href="${attr(p.link)}">${image}</a>` : "  " + image;
  }).join("\n")),
  block(hackathonRows.map((row) => row.map((p) =>
    `<a href="${attr(p.link || "https://github.com/" + me.login)}">${pic(p.name, p.alt, p.width + "%").replace("<img ", '<img align="top" ')}</a>`).join("")).join("<br>")),
  block("  " + pic("stats", "GitHub stats, languages and a 3D contribution calendar")),
  block("  " + pic("streak", `${allTime} total contributions, current streak ${current}, longest streak ${best}`)),
  block("  " + pic("graph", `${total} contributions in the last year`)),
  block([badge(me.linkedin, "LinkedIn", me.name, "8B5CF6", "linkedin"), badge("mailto:" + me.email, "Email", me.email, "EC4899", "gmail")].join("\n")),
  block("  " + pic("footer", "Thanks for stopping by")),
].join("\n"));

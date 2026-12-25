// Only for previewing on your computer: builds stats.json from public GitHub pages.
import { writeFileSync } from "node:fs";

const login = "TashStack-18";
const get = async (url, json = true) => {
  const res = await fetch(url, { headers: { "User-Agent": "profile-preview" } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return json ? res.json() : res.text();
};
const api = "https://api.github.com";

const user = await get(`${api}/users/${login}`);
const repos = await get(`${api}/users/${login}/repos?per_page=100`);
const prs = await get(`${api}/search/issues?q=author:${login}+type:pr`);
const issues = await get(`${api}/search/issues?q=author:${login}+type:issue`);
const commits = await get(`${api}/search/commits?q=author:${login}+author-date:>=${new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10)}&per_page=1`);
const starred = await get(`${api}/users/${login}/starred?per_page=100`);

const languages = {};
for (const repo of repos.filter((r) => !r.fork)) {
  const bytes = await get(repo.languages_url);
  for (const [name, size] of Object.entries(bytes)) languages[name] = (languages[name] ?? 0) + size;
}

const html = await get(`https://github.com/users/${login}/contributions`, false);
const dates = {};
for (const m of html.matchAll(/<td[^>]*data-date="([^"]+)"[^>]*id="([^"]+)"/g)) dates[m[2]] = m[1];
const days = [];
for (const m of html.matchAll(/<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]+)</g)) {
  if (dates[m[1]]) days.push([dates[m[1]], Number(/^(\d+) contribution/.exec(m[2])?.[1] ?? 0)]);
}
days.sort((a, b) => a[0].localeCompare(b[0]));

writeFileSync("stats.json", JSON.stringify({
  createdAt: user.created_at,
  followers: user.followers,
  following: user.following,
  starred: starred.length,
  repos: user.public_repos,
  stars: repos.reduce((n, r) => n + r.stargazers_count, 0),
  forks: repos.reduce((n, r) => n + r.forks_count, 0),
  prs: prs.total_count,
  issues: issues.total_count,
  commits: commits.total_count,
  languages,
  days,
}));
console.log("stats.json written:", days.length, "days,", Object.keys(languages).join(", "));

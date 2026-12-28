// Reads public GitHub data for the profile cards and saves it to profile/data/github.json.
// Needs GITHUB_TOKEN. Without it, prints a message and exits cleanly (render.mjs then uses sample data).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(path.join(here, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('fetch: GITHUB_TOKEN is not set, skipping fetch. Cards will use existing or sample data.');
  process.exit(0);
}

async function gql(query, variables = {}) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'profile-cards',
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GitHub GraphQL ${res.status}: ${await res.text()}`);
  const json = await res.json();
  if (json.errors) throw new Error(`GitHub GraphQL: ${JSON.stringify(json.errors)}`);
  return json.data;
}

const login = config.username;

const base = await gql(
  `query($login: String!) {
    user(login: $login) {
      login
      followers { totalCount }
      pullRequests { totalCount }
      issues { totalCount }
      # Repos I own that are public and not forks (matches the stars and languages below).
      publicRepos: repositories(first: 1, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) { totalCount }
      contributionsCollection {
        contributionYears
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount contributionLevel } }
        }
      }
    }
  }`,
  { login },
);
const user = base.user;
if (!user) throw new Error(`User ${login} not found`);

// Commits: sum public commit contributions across every contribution year.
const years = user.contributionsCollection.contributionYears;
const yearFields = years
  .map((y) => `y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y}-12-31T23:59:59Z") { totalCommitContributions }`)
  .join('\n');
const yearData = years.length ? (await gql(`query($login: String!) { user(login: $login) { ${yearFields} } }`, { login })).user : {};
const commits = Object.values(yearData).reduce((s, v) => s + v.totalCommitContributions, 0);

// Stars and language sizes from owned, public, non-fork repositories (paged).
let stars = 0;
const languages = {};
let cursor = null;
for (;;) {
  const page = await gql(
    `query($login: String!, $cursor: String) {
      user(login: $login) {
        repositories(first: 100, after: $cursor, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
          pageInfo { hasNextPage endCursor }
          nodes {
            name
            stargazerCount
            languages(first: 20, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } }
          }
        }
      }
    }`,
    { login, cursor },
  );
  const repos = page.user.repositories;
  for (const r of repos.nodes) {
    stars += r.stargazerCount;
    for (const e of r.languages.edges) {
      const l = (languages[e.node.name] ??= { name: e.node.name, color: e.node.color, size: 0 });
      l.size += e.size;
    }
  }
  if (!repos.pageInfo.hasNextPage) break;
  cursor = repos.pageInfo.endCursor;
}

const calendar = user.contributionsCollection.contributionCalendar;
const data = {
  fetchedAt: new Date().toISOString(),
  login: user.login,
  stats: {
    commits,
    pullRequests: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    stars,
    repos: user.publicRepos.totalCount,
    followers: user.followers.totalCount,
  },
  languages: Object.values(languages).sort((a, b) => b.size - a.size),
  calendar: {
    total: calendar.totalContributions,
    days: calendar.weeks.flatMap((w) => w.contributionDays).map((d) => ({
      date: d.date,
      count: d.contributionCount,
      level: ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'].indexOf(d.contributionLevel),
    })),
  },
};

await mkdir(path.join(here, 'data'), { recursive: true });
await writeFile(path.join(here, 'data', 'github.json'), JSON.stringify(data, null, 2) + '\n');
console.log(`fetch: saved profile/data/github.json (${data.calendar.total} contributions in the last year, ${commits} commits).`);

import fs from "node:fs";

const username = process.env.USERNAME;
const token = process.env.GITHUB_TOKEN;

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "User-Agent": "profile-stats-action",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, variables }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text}`);
  const json = JSON.parse(text);
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

const data = await gql(
  `
    query($login: String!) {
      user(login: $login) {
        contributionsCollection {
          totalCommitContributions
          totalPullRequestContributions
          totalIssueContributions
          restrictedContributionsCount
        }
        repositories(first: 100, ownerAffiliations: OWNER, isFork: false) {
          nodes {
            name
            stargazerCount
            languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
              edges {
                size
                node { name color }
              }
            }
          }
        }
      }
    }
  `,
  { login: username }
);

const user = data.user;
const c = user.contributionsCollection;
const commits = c.totalCommitContributions + c.restrictedContributionsCount;
const prs = c.totalPullRequestContributions;
const issues = c.totalIssueContributions;
const repos = user.repositories.nodes || [];
const stars = repos.reduce((sum, r) => sum + r.stargazerCount, 0);
const reposCount = repos.length;

const langMap = new Map();
for (const repo of repos) {
  for (const edge of repo.languages.edges || []) {
    const prev = langMap.get(edge.node.name) || {
      name: edge.node.name,
      color: edge.node.color || "#C8BE25",
      size: 0,
    };
    prev.size += edge.size;
    langMap.set(edge.node.name, prev);
  }
}

const langs = [...langMap.values()].sort((a, b) => b.size - a.size).slice(0, 6);
const totalSize = langs.reduce((s, l) => s + l.size, 0) || 1;

const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/"/g, "&quot;");

const statsSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="190" viewBox="0 0 440 190">
  <rect width="440" height="190" rx="12" fill="#1A1B27"/>
  <text x="24" y="38" fill="#C8BE25" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700">${esc(username)}'s GitHub Stats</text>
  <text x="24" y="74" fill="#A9B1D6" font-family="Segoe UI, Arial, sans-serif" font-size="14">Total Commits (Year): <tspan fill="#FFFFFF" font-weight="700">${commits}</tspan></text>
  <text x="24" y="102" fill="#A9B1D6" font-family="Segoe UI, Arial, sans-serif" font-size="14">Pull Requests: <tspan fill="#FFFFFF" font-weight="700">${prs}</tspan></text>
  <text x="24" y="130" fill="#A9B1D6" font-family="Segoe UI, Arial, sans-serif" font-size="14">Issues: <tspan fill="#FFFFFF" font-weight="700">${issues}</tspan></text>
  <text x="24" y="158" fill="#A9B1D6" font-family="Segoe UI, Arial, sans-serif" font-size="14">Total Stars: <tspan fill="#FFFFFF" font-weight="700">${stars}</tspan>  ·  Public Repos: <tspan fill="#FFFFFF" font-weight="700">${reposCount}</tspan></text>
</svg>`;

let barX = 24;
const barSvgParts = langs.map((l) => {
  const w = Math.max(4, Math.round((l.size / totalSize) * 392));
  const part = `<rect x="${barX}" y="58" width="${w}" height="10" rx="3" fill="${esc(l.color)}"/>`;
  barX += w;
  return part;
});

const listSvgParts = langs.map((l, idx) => {
  const pct = ((l.size / totalSize) * 100).toFixed(1);
  const col = idx % 2 === 0 ? 24 : 230;
  const row = Math.floor(idx / 2);
  const y = 98 + row * 28;
  return `
    <circle cx="${col + 6}" cy="${y - 4}" r="5" fill="${esc(l.color)}"/>
    <text x="${col + 18}" y="${y}" fill="#C0CAF5" font-family="Segoe UI, Arial, sans-serif" font-size="13">${esc(l.name)} <tspan fill="#9AA5CE">${pct}%</tspan></text>
  `;
});

const langsSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="190" viewBox="0 0 440 190">
  <rect width="440" height="190" rx="12" fill="#1A1B27"/>
  <text x="24" y="38" fill="#C8BE25" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700">Most Used Languages</text>
  <rect x="24" y="58" width="392" height="10" rx="3" fill="#2F334D"/>
  ${barSvgParts.join("\n")}
  ${listSvgParts.join("\n")}
</svg>`;

fs.mkdirSync("assets", { recursive: true });
fs.writeFileSync("assets/github-stats.svg", statsSvg);
fs.writeFileSync("assets/top-langs.svg", langsSvg);

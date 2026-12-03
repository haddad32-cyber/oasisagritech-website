# oasisagritech-website (link list): working notes for Claude

The README links every product repository and its live page. It is **not** the deployed site source: that is `C:\Users\hadda\code\oasisagritech-site`. Pull request #2 proposes moving the site into this repo, but it was made before Drumline and PivotEye were added.

When a product is added, add a line to the README list here and a product page in the site source.

Read `README.md` first.

## Owner and priorities (all Oasis Agritech projects)

- Owner: Hicham Haddad (GitHub `oasisagritech`). He is not a programmer: explain in plain
  words and lead with what it means on the farm.
- Projects are for Egyptian farms, built cheap and simple first, offline, with no paid cloud services.
  Each product has a live page and build kit on https://oasisagritech.org.
- Ask before anything public or outward: merging or pushing to `main`, deploying the website,
  buying anything.
- Commit email: `227237375+oasisagritech@users.noreply.github.com`. Never commit the personal email.

## Where things live

| What | Where |
|---|---|
| This repo on this PC | `C:\Users\hadda\code\oasisagritech-website` |
| Live website source (deployed) | `C:\Users\hadda\code\oasisagritech-site`, Cloudflare Worker `oasis-agritech-project-catalog`, `npm run deploy` |
| Website pull request #2 (older copy of the site) | `oasisagritech/oasisagritech-website`. It predates Drumline and PivotEye: merging and deploying it as-is would remove them from the live site |
| Other products | oasis-chicken-sounds-monitoring, oasis-fish-monitoring, ptadsp-observation-tools, oasis-drumline, oasis-hatch-listener, oasis-pivoteye (local folder `pivoteye`), all under `C:\Users\hadda\code\` |

Cloud "project threads" on claude.ai also work on these repos and open pull requests from
`claude/project-thread-*` branches. Check open PRs before changing the same files.

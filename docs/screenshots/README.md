# Last Bundle — app screenshots

Real captures from the running app, taken with headless Chrome against the
production build. Demo workspace with sample data (Meena / Warm Hands Trust);
no real people, addresses, or phone numbers.

| File | Screen | Route |
|---|---|---|
| `01-landing.png` | Landing — "One missed pickup. Not one missed winter. Ever." | `/` |
| `02-login.png` | Role OTP login (Coordinator / Volunteer / Donor) | `#login` |
| `03-coordinator-desk.png` | Coordinator desk — at-risk first, privacy shield, one-tap backup | `#app` (demo coordinator) |
| `04-citizen-report.png` | Citizen Report — no login, exact landmark private | `#report` |
| `05-transparency.png` | Transparency dashboard — public counts only | `#transparency` |
| `gallery.svg` | All five as one labelled gallery (embedded thumbnails) | — |

Live app: https://manivelk036-boop.github.io/last-bundle-aws-winter-hacks-2026/

Refreshed as the app changes (hourly push check). To retake: build `ui/`
(`npm run build`), serve `ui/dist`, and capture the routes above at
1440×1000 with headless Chrome; the coordinator desk uses the labelled
"Demo Coordinator · Meena" login so the desk shows the seeded sample
workspace.

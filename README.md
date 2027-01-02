# ValidPrompt

A private workspace for writing, checking and keeping AI prompts. No account needed.

**Live site:** https://validprompt.vercel.app

![The ValidPrompt workspace: a library on the left, a prompt in sections in the middle, and check results on the right](docs/screenshots/workspace-light.png)

| Dark theme, copying as API code | On a phone |
| --- | --- |
| ![Dark theme with the Copy panel open](docs/screenshots/workspace-dark.png) | ![The prompt check on a phone](docs/screenshots/phone-check.png) |

The screenshots were taken in test mode, which uses fixed sample text in place of a real AI.

## What it does

**Works without AI, a server or a connection to one**

- **Sections.** Task, context, role, examples, rules and output format, with different guidance for text, coding, image, video and agent prompts.
- **Prompt check.** Finds vague words, conflicting instructions, leftover placeholders, pasted API keys, missing limits for agents and more. Choose a finding to select the words it is about. It uses fixed rules, so it can miss things or flag something that is fine.
- **Questions.** A short list for each kind of prompt. Answers go into the right section.
- **Variables.** Write `{{client_name}}` and fill it in when you copy.
- **Library.** Folders, search, the last 50 versions of each prompt, import and export.
- **Compare.** Any two versions or prompts, side by side, word by word.
- **Copy** as Markdown, XML, JSON, plain text, or JavaScript, Python and cURL code for OpenAI and Claude.
- **Share links** that hold only the parts you tick. The text is in the link after `#`, which browsers do not send to servers.
- **17 starters** for seven lines of work.

**With AI**

- **Write** a prompt from an idea.
- **Ask** follow-up questions about your idea first.
- **Improve** a prompt, with a list of what changed and why. Nothing is replaced until you accept it.
- **Your own key.** Use OpenAI or Anthropic directly from your browser, without the site's daily limit.

Light and dark themes, keyboard shortcuts (`Ctrl /` or `⌘ /` lists them) and phone layouts are included.

## Privacy

- Prompts are stored in your browser only. Clearing site data deletes them, so export anything you want to keep.
- AI requests made with the site's key pass through the server to the AI provider. The app does not log or store them.
- Requests made with your own key go straight to the provider. The key is stored **unencrypted** in the browser: until the tab closes, or longer if you tick "Remember on this device".
- To count daily use, the server stores a keyed hash of the visitor's address that changes every day. It does not store the address.

## Run it

You need Node.js 22.

```bash
npm install
npm run dev
```

Open http://localhost:3000. No settings are required. To turn on AI, copy `.env.example` to `.env` and add a key. To try the interface with sample answers, set `AI_PROVIDER=fake`.

### Settings

Every setting is optional and explained in [`.env.example`](.env.example). The main ones:

| Variable | Purpose | Default |
| --- | --- | --- |
| `AI_PROVIDER` | `openai`, `anthropic` or `fake` | `openai` |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` | Key for the chosen provider | none, AI off |
| `AI_MODEL` | Model name | `gpt-6-luna` or `claude-haiku-5-5` |
| `VISITOR_DAILY_LIMIT` | AI requests per visitor per day | 10 |
| `SITE_DAILY_LIMIT` | AI requests for the whole site per day | 300 |
| `DATABASE_URL`, `DIRECT_URL` | PostgreSQL, for counting use | none |
| `USAGE_HASH_SECRET` | Secret for hashing addresses | derived from `DATABASE_URL` |

In production, AI from the site's key stays off until there is a database, because the limits could not be enforced without one.

### Deploy

1. Create the table once: `npm run prisma:migrate`. Builds never change the database.
2. Set the variables above on your host.
3. Build with `npm run build`. On Vercel, `npm run deploy` does the same.

Outside Vercel, set `TRUSTED_PROXY_HOPS` to the number of proxies in front of the app. Otherwise all visitors share one allowance.

## How the budget is protected

Each AI request must come from the site's own pages, fit the input limit, and pass the visitor limit and then the site-wide limit. Both limits are checked and counted in one database statement, so parallel requests cannot slip past. Answers have a length cap and a time limit, and stop when the visitor leaves. If the counter is down, no AI request is made.

For a hard stop, also set a spending limit in your provider's dashboard.

## Tests

```bash
npm run lint
npm run typecheck
npm test
npm run build && npm run test:e2e
```

Browser tests cover desktop and phone sizes, including automated accessibility checks. Database tests run when `TEST_DATABASE_URL` points to a disposable PostgreSQL. No test calls a real AI.

## Code map

| Path | Contents |
| --- | --- |
| `src/lib/prompt` | Sections, check, variables, formats, comparison, starters |
| `src/lib/ai` | Provider interface, instructions, streaming format |
| `src/lib/server` | Limits, visitor hashing, request handling |
| `src/components` | The workspace |
| `docs/ROADMAP.md` | Research, priorities and what is not planned |

## License

See [LICENSE](LICENSE).

## Author

Made by The Valid Creative.

- This project: [validprompt.thevalidcreative.com](https://validprompt.thevalidcreative.com)
- Portfolio: [thevalidcreative.com](https://www.thevalidcreative.com)
- GitHub: [thevalidcreative](https://github.com/thevalidcreative)
- LinkedIn: [thevalidcreative](https://www.linkedin.com/in/thevalidcreative)
- X: [yovalidcreative](https://x.com/yovalidcreative)

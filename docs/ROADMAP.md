# ValidPrompt roadmap

Written 1 January 2027, after reading the whole codebase, building it, and researching the market.

**How the sources were read.** Anthropic's documentation was opened directly. The OpenAI, Google and
competitor sites were not reachable from the build environment, so those points come from search
excerpts of the linked pages. Treat competitor prices as indicative and check them before quoting them.

## 1. What was wrong

| Area | Finding | Severity |
| --- | --- | --- |
| Generation | The code is hard-wired to `gpt-5-nano`. OpenAI lists that model as [shut down on 11 December 2026](https://developers.openai.com/api/docs/deprecations), with `gpt-6-luna` as the replacement. The app's only feature has probably failed since then. | Critical |
| Database safety | The Vercel build runs `prisma migrate deploy`, and preview and production share one `DATABASE_URL`. Pushing any branch with a new migration would change the production database. | Critical |
| Budget | No site-wide ceiling, no output cap, no timeout. The 500-character limit exists only in the browser, so the API accepts any size. | High |
| Rate limit | Outside Vercel, a made-up `X-Forwarded-For` header gives a fresh allowance. Count and increment are separate steps, so parallel requests can slip past. | High |
| Privacy | Raw IP addresses are stored and never removed. | High |
| Dependencies | `npm audit` reported 23 problems: 3 critical, 16 high, 4 moderate. | High |
| Errors | Provider and database messages were sent to visitors word for word. Errors also appeared inside the result box, with a Copy button. | Medium |
| Origin check | Depends on one exact `FRONTEND_URL`, so preview and local URLs are refused unless it is changed. | Medium |
| Interface | The "Try It Now" button did nothing, two referenced files (`grid.svg`, the Clash Display font) did not exist, one decoration flashed endlessly, and there were no labels, themes or meaningful error states. | Medium |
| README | Said the database is SQLite (it is PostgreSQL), and left out `DIRECT_URL` and `FRONTEND_URL`, without which the app refuses every request. | Medium |
| Quality | No tests and no CI. | Medium |

## 2. What still matters in a prompt

Modern models need less decoration, and some old habits now cost quality.

| Guidance | Source | What ValidPrompt does with it |
| --- | --- | --- |
| Define the outcome, constraints and output format; let the model choose the steps. | [OpenAI reasoning best practices](https://developers.openai.com/api/docs/guides/reasoning-best-practices) | Sections for task, context, rules and output. No forced persona. |
| Skip "think step by step" with reasoning models. | [OpenAI reasoning best practices](https://developers.openai.com/api/docs/guides/reasoning-best-practices) | The check flags it. |
| Say each instruction once; keep examples only when they earn their place. | [Using GPT-6](https://developers.openai.com/api/docs/guides/prompt-guidance) | The check flags repeats. Examples are optional. |
| Explain why instead of shouting. Say what to do, not only what to avoid. | [Claude prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) | The check flags capital-letter emphasis and rules that are only "don't". |
| Use clear separators such as headings or XML tags for mixed content. | [Claude best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices), [OpenAI](https://developers.openai.com/api/docs/guides/reasoning-best-practices) | Copy as Markdown or XML. A prompt with one section gets no headings at all. |
| Gemini may drop constraints that appear too early. | [Gemini 3 prompting guide](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/start/gemini-3-prompting-guide) | Rules and output format come after task and context. |
| Images: name the subject and use, then composition, aspect ratio and placement. | [OpenAI image prompting](https://developers.openai.com/api/docs/guides/image-prompting) | Image prompts get their own section names and are written as prose. |
| Agents: say what counts as done and which actions need confirmation. | [Using GPT-6](https://developers.openai.com/api/docs/guides/prompt-guidance) | The check asks agent prompts for a finish line and limits. |

## 3. Who it is for

People who reuse prompts in chat, coding, image and agent tools and have nowhere good to keep them:
freelancers, marketers, teachers, support leads and individual developers. They want a clear prompt,
a reason for each change, and a private place to keep it, without signing up.

It is **not** for engineering teams that need production logging, evaluations or runtime prompt
delivery. PromptLayer and PromptHub serve them well.

## 4. Alternatives

| Product | State | Good at | Gap ValidPrompt can fill |
| --- | --- | --- | --- |
| [PromptPerfect](https://promptbuilder.cc/promptperfect-alternative) | Reported closed on 1 September 2026 | Was the best-known one-click optimizer | Its users need a replacement |
| [OpenAI prompt optimizer](https://developers.openai.com/api/docs/guides/prompt-optimizer) | Shut down on 30 November 2026 | Optimizing against datasets | Same |
| [Anthropic Console](https://support.claude.com/en/articles/8606378-how-do-i-use-the-workbench) | The Workbench ended on 17 August 2026. Its replacement does not save prompts or variables. Docs conflict on whether the [generator and improver](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-tools) remain. | Trying Claude models | Saved prompts, variables and versions, for any model |
| [AIPRM](https://www.aiprm.com/tutorials/get-the-basics/about-plans-and-pricing/) | Active | Very large community library | Private prompts are reported to be [capped by plan](https://promptbuilder.cc/blog/best-ai-prompt-manager-tools-2026) |
| [PromptHub](https://www.prompthub.us/pricing) | Active | Team versioning, branches, pipelines | The free plan is public only; private starts at $12 a month |
| [PromptLayer](https://www.promptlayer.com/blog/best-prompt-management-tools-2026-field-guide/) | Active | Logging, evaluations, observability | Built for engineering teams |

**Position:** a private prompt workspace with no account, which explains its advice and keeps working when the AI does not.

## 5. Features, ranked

| # | Feature | Why it ranks here | Status |
| --- | --- | --- | --- |
| 1 | Prompt check without AI | Most useful thing that costs nothing and never runs out | This release |
| 2 | Editable sections | Everything else builds on them | This release |
| 3 | Private library with folders, search, versions, import and export | The reason to come back. Competitors charge for it or make it public | This release |
| 4 | Improve a prompt, with each change explained | Replaces the closed optimizers and teaches as it goes | This release |
| 5 | Follow-up questions | Missing context is the usual cause of weak prompts | This release, with an offline version |
| 6 | Variables | Turns a one-off into a reusable template | This release |
| 7 | Five targets: text, coding, image, video, agent | Each needs different information | This release |
| 8 | Side-by-side comparison | Makes AI edits reviewable | This release |
| 9 | Copy as Markdown, XML, JSON, text or API code | Gets the prompt to where it is used | This release |
| 10 | Share links | Sharing without accounts or a server copy | This release |
| 11 | Bring your own key | Removes the daily limit without raising the site's cost | This release |
| 12 | Starter collections by profession | Solves the blank page | This release |

## 6. Later, and not planned

- **Later:** run a prompt against two models and compare answers. Valuable, but it multiplies cost, so it should start with visitors' own keys.
- **Later:** optional encrypted sync between devices. It needs accounts or a passphrase design.
- **Later:** installable offline app.
- **Not planned:** a numeric "prompt score". There is no honest way to calculate one, so the check lists specific findings instead.
- **Not planned:** a public community library. It needs moderation this project cannot staff.

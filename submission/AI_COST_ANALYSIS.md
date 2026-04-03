# AI Cost Analysis

Date: April 2, 2026

## Bottom Line

For the current ChatBridge build, AI cost should be low enough for an early submission and a small pilot. The main reason is architectural: the host chat uses one default model path, while Chess, Vocab Builder, and Math Defender run mostly client-side and do not make their own model calls.

- Expected AI spend: about `$0.005` per student session
- Safer planning budget: `$0.01` per student session
- Practical early pilot budget: `$50-$150/month` is enough for demo use and a light classroom pilot

## Repo Basis

This estimate is based on the current codebase:

- Default chat model is `openai/gpt-4o-mini` in `repos/chatbridge-platform/src/shared/defaults.ts`
- App tool instructions and compact app context are injected into the normal chat prompt in `repos/chatbridge-platform/src/renderer/packages/model-calls/stream-text.ts`
- Automatic session/thread naming is a separate small model call in `repos/chatbridge-platform/src/renderer/stores/session/naming.ts`
- The three external plugin repos do not currently include model SDK usage or direct model calls

That means the main AI cost driver is still chat volume, not time spent inside the app workspace.

## Pricing Basis

Official pricing checked on April 2, 2026:

- `gpt-4o-mini` input: `$0.15 / 1M tokens`
- `gpt-4o-mini` output: `$0.60 / 1M tokens`

External capability note:

- Google Calendar reminder creation is available at no additional cost, subject to quota, so it does not materially change the AI budget

## Assumptions

I used conservative early-MVP assumptions rather than best-case demo numbers:

- Average assistant turn: `2,000` input tokens + `300` output tokens
- Typical session: `10` assistant turns
- Session/thread naming: `1` extra call per session at about `600` input + `30` output tokens
- Average sessions per user per month for projections: `8`
- Average app tool invocations per session: `1-2`, but the current apps are mostly deterministic and client-side, so tool routing does not materially change the token budget
- No separate AI billing for Chess gameplay, Vocab Builder flashcards, or Math Defender gameplay
- Optional long-thread compaction and image generation are excluded from the base estimate because they are not required for the early submission path

## Unit Economics

### 1. Main chat turn

`2,000 input * $0.15 / 1,000,000 = $0.00030`

`300 output * $0.60 / 1,000,000 = $0.00018`

Per assistant turn: `~$0.00048`

### 2. Typical session

`10 turns * $0.00048 = $0.00480`

### 3. Session naming overhead

`600 input * $0.15 / 1,000,000 = $0.00009`

`30 output * $0.60 / 1,000,000 = $0.000018`

Naming overhead per session: `~$0.00011`

### 4. Total

- Expected session cost: `~$0.0049`, rounded to `~$0.005/session`
- Planning budget with buffer: `~$0.01/session`

Even a heavier session with longer replies is still likely to stay around `1 cent` or less.

## Scenario Budget

| Scenario | Sessions / day | Expected monthly AI cost | Buffered monthly budget |
| --- | ---: | ---: | ---: |
| Demo + QA | 25 | ~$3.75 | ~$7.50 |
| Light pilot | 200 | ~$30 | ~$60 |
| Larger pilot | 1,000 | ~$150 | ~$300 |

## Required User-Scale Projection Table

Using the assumptions above:

- `8` sessions per user per month
- expected cost of `~$0.005 / session`
- safer buffered planning budget of `~$0.01 / session`

| Users | Sessions / month | Expected monthly AI cost | Buffered monthly budget |
| ---: | ---: | ---: | ---: |
| 100 | 800 | ~$4 | ~$8 |
| 1,000 | 8,000 | ~$40 | ~$80 |
| 10,000 | 80,000 | ~$400 | ~$800 |
| 100,000 | 800,000 | ~$4,000 | ~$8,000 |

These numbers are intentionally simple and conservative. They assume the current product shape, where most of the embedded app time is spent inside deterministic client-side UIs rather than on separate model calls.

## Watchouts

- If we add web search, image generation, or always-on long-thread summarization, AI cost will rise and should be re-estimated
- If we switch the default model from `gpt-4o-mini` to a larger model, the numbers above will no longer hold
- The cheapest way to control spend is to keep the app UIs deterministic and local, and use the model mainly for chat guidance, routing, and follow-up

## Recommendation For Early Submission

For the write-up, I would state:

> ChatBridge currently uses a low-cost single-model path (`gpt-4o-mini`) for host chat, while the embedded apps run without their own model calls. Under conservative assumptions, expected AI cost is about half a cent per student session, and a safer planning budget is about one cent per session.

## Sources

- OpenAI GPT-4o mini model page: https://developers.openai.com/api/docs/models/gpt-4o-mini
- OpenAI pricing docs: https://developers.openai.com/api/docs/pricing
- Google Calendar API quota and pricing note: https://developers.google.com/workspace/calendar/api/guides/quota

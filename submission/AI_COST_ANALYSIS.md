# AI Cost Analysis

Date: April 4, 2026

## Bottom Line

For the current ChatBridge build, AI cost should still be low enough for the final submission and a small pilot. The main reason is architectural: the host chat uses one default model path, while Chess, Vocab Builder, and Math Defender run mostly client-side and do not make their own model calls.

Adding Langfuse tracing to every tool call does not materially change the unit economics of a single student session. It adds a small observability line item on top of AI spend, with a production-shaped floor that is dominated by Langfuse's base plan rather than runaway variable cost at small scale.

- Expected AI spend: about `$0.005` per student session
- Safer planning budget: `$0.01` per student session
- Expected tracing spend with Langfuse Cloud Core: usually `~$29/month` at small-pilot scale
- Practical early pilot budget with tracing enabled: `~$80-$180/month` is enough for demo use and a light classroom pilot

## Repo Basis

This estimate is based on the current codebase:

- Default chat model is `openai/gpt-4o-mini` in `repos/chatbridge-platform/src/shared/defaults.ts`
- App tool instructions and compact app context are injected into the normal chat prompt in `repos/chatbridge-platform/src/renderer/packages/model-calls/stream-text.ts`
- Automatic session/thread naming is a separate small model call in `repos/chatbridge-platform/src/renderer/stores/session/naming.ts`
- The three external plugin repos do not currently include model SDK usage or direct model calls

That means the main AI cost driver is still chat volume, not time spent inside the app workspace. If we add Langfuse tracing to every tool call, that becomes a second, much smaller usage curve to model separately.

## Pricing Basis

Official pricing checked on April 4, 2026:

- `gpt-4o-mini` input: `$0.15 / 1M tokens`
- `gpt-4o-mini` output: `$0.60 / 1M tokens`
- Langfuse Cloud Hobby: free, `50k units / month`, `1,000 requests / min`, `2 users`
- Langfuse Cloud Core: `$29 / month`, `100k units / month` included, then `$8 / 100k units` from `100k-1M`, `$7 / 100k` from `1M-10M`, `$6.5 / 100k` from `10M-50M`, and `$6 / 100k` above `50M`
- Langfuse Cloud Pro: `$199 / month`, same unit pricing, `20,000 requests / min`

External capability note:

- Google Calendar reminder creation is available at no additional cost, subject to quota, so it does not materially change the AI budget

## Assumptions

I used conservative MVP assumptions rather than best-case demo numbers:

- Average assistant turn: `2,000` input tokens + `300` output tokens
- Typical session: `10` assistant turns
- Session/thread naming: `1` extra call per session at about `600` input + `30` output tokens
- Average sessions per user per month for projections: `8`
- Average app tool invocations per session: `1-2`, but the current apps are mostly deterministic and client-side, so tool routing does not materially change the token budget
- ChatBridge now ships platform-owned Langfuse tracing for app tool discovery, app opens, delivered app tool invocations, app readiness, and app completion events
- I model `1 billable Langfuse unit` per traced tool or app-lifecycle event as the base case
- Sensitivity case: `2 traced tool calls per session` to cover one app launch plus one follow-up tool or capability event
- No separate AI billing for Chess gameplay, Vocab Builder flashcards, or Math Defender gameplay
- Optional long-thread compaction and image generation are excluded from the base estimate because they are not required for the final submission path

Important modeling note:

- Langfuse's visible pricing page exposes pricing in `billable units`, but the page does not define that unit inline. I am therefore using a conservative operational assumption of `1 Langfuse billable unit per traced tool call`.
- Important submission note: the current implementation traces platform-owned app/tool lifecycle events, not every possible renderer action or full raw transcript. The Langfuse table below is therefore best read as a conservative operational model for traced app/tool activity, not as a guarantee that every future product event will be emitted one-for-one.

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

| Scenario | Sessions / day | Expected monthly AI cost | Buffered monthly AI budget | Langfuse Core tracing cost | Combined expected monthly total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Demo + QA | 25 | ~$3.75 | ~$7.50 | ~$29 | ~$32.75 |
| Light pilot | 200 | ~$30 | ~$60 | ~$29 | ~$59 |
| Larger pilot | 1,000 | ~$150 | ~$300 | ~$29 | ~$179 |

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

## Optional Langfuse Tracing Add-On

For production-style tracing, Langfuse Cloud Core is the most realistic baseline, not Hobby:

- Hobby is free up to `50k units / month`, but it is limited to `2 users` and `30 days` of data
- Core is `$29 / month`, includes `100k units / month`, and supports unlimited users with `90 days` of history

Using the same `8 sessions / user / month` assumption:

| Users | Sessions / month | Langfuse units / month at `1` traced tool call / session | Langfuse Core monthly cost | Langfuse units / month at `2` traced tool calls / session | Langfuse Core monthly cost |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 800 | 800 | ~$29.00 | 1,600 | ~$29.00 |
| 1,000 | 8,000 | 8,000 | ~$29.00 | 16,000 | ~$29.00 |
| 10,000 | 80,000 | 80,000 | ~$29.00 | 160,000 | ~$33.80 |
| 100,000 | 800,000 | 800,000 | ~$85.00 | 1,600,000 | ~$143.00 |

Interpretation:

- At `100` to `10,000` users, tracing is mostly a fixed observability cost, not a runaway usage cost
- Even at `100,000` users, tracing is still much smaller than the LLM bill in the current product shape
- The more important Langfuse risk at higher scale is not dollars first, but ingestion throughput and operational fit

## Combined AI + Tracing Readout

Putting the AI table and Langfuse table together:

| Users | Expected monthly AI cost | Langfuse Core at `1` traced tool call / session | Langfuse Core at `2` traced tool calls / session | Combined expected monthly total |
| ---: | ---: | ---: | ---: | ---: |
| 100 | ~$4 | ~$29 | ~$29 | ~$33 |
| 1,000 | ~$40 | ~$29 | ~$29 | ~$69 |
| 10,000 | ~$400 | ~$29 | ~$33.80 | ~$429-$434 |
| 100,000 | ~$4,000 | ~$85 | ~$143 | ~$4,085-$4,143 |

## Scalability Readout at 10,000 Concurrent Requests

The monthly cost table above is about volume, not concurrency. The grader feedback asked the right next question: what happens if `10,000` requests hit ChatBridge at once?

The main answer is that the first bottleneck is not the plugins themselves. The plugins are mostly client-side. The first bottleneck is the host chat path:

- outbound model-provider throughput and rate limits
- server concurrency for streaming responses
- the latency of the default chat model path under spike load

Secondary bottlenecks:

- `/api/chatbridge/app-session-token`
- `/api/chatbridge/auth/google/status`
- `/api/chatbridge/capabilities/google-calendar/create`
- tracing ingestion if every tool call is sent to Langfuse Cloud

These routes are lighter than model calls, but they sit directly on the app-launch and reminder-creation paths for authenticated apps.

Tracing-specific scalability note:

- Langfuse Hobby advertises `1,000 requests / min`
- Langfuse Core advertises `4,000 requests / min`
- Langfuse Pro advertises `20,000 requests / min`

So if ChatBridge later traces every tool call, a spike of `10,000` near-simultaneous tool events could become an observability bottleneck on Hobby or Core even if the app itself stays up. For that concurrency target, the safer production answer is:

- use `Core` for normal pilot traffic
- move to `Pro` before treating `10,000 concurrent traced events` as an expected operating mode
- or buffer/export traces asynchronously instead of blocking user-visible paths on immediate delivery

Lower-risk paths:

- reviewed app snapshots are static and CDN-friendly
- registration review storage is not on the hot student request path

Best next mitigations:

- horizontally scale the host chat path separately from reviewer/admin functionality
- cache static reviewed app assets and approved catalog reads aggressively
- keep gameplay and study loops deterministic in the browser
- rate-limit provider-backed capability routes independently from chat generation
- keep reducing the heaviest reviewed app bundles so client cold starts stay fast on classroom devices

## Watchouts

- If we add web search, image generation, or always-on long-thread summarization, AI cost will rise and should be re-estimated
- If we trace more than one Langfuse billable unit per user-visible tool call, the tracing table should be scaled up proportionally
- If we want `10,000 concurrent traced tool events` as a real SLO, Langfuse plan choice and buffering strategy become architecture decisions, not just budget decisions
- If we switch the default model from `gpt-4o-mini` to a larger model, the numbers above will no longer hold
- The cheapest way to control spend is to keep the app UIs deterministic and local, and use the model mainly for chat guidance, routing, and follow-up

## Recommendation For Final Submission

For the write-up, I would state:

> ChatBridge currently uses a low-cost single-model path (`gpt-4o-mini`) for host chat, while the embedded apps run without their own model calls. Under conservative assumptions, expected AI cost is about half a cent per student session, and a safer planning budget is about one cent per session. The platform now emits Langfuse traces for approved app/tool lifecycle events, which adds a modest observability cost layer, typically around a `$29/month` production baseline at pilot scale and still much smaller than model spend at larger user counts. At larger scale, the first throughput bottleneck is still the host chat inference path, but tracing ingestion would become a secondary scaling concern once tool-call volume spikes.

## Sources

- OpenAI GPT-4o mini model page: https://developers.openai.com/api/docs/models/gpt-4o-mini
- OpenAI pricing docs: https://developers.openai.com/api/docs/pricing
- Langfuse pricing: https://langfuse.com/pricing
- Google Calendar API quota and pricing note: https://developers.google.com/workspace/calendar/api/guides/quota

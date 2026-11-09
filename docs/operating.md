# Operating a session

For the human at the keyboard: what a session with a coding agent looks like in a repo on this
standard, your part in it, and how to say what you want. The agent's side is the repo's
`AGENTS.md` and the skills; you don't need to read those. Why it works this way is
[principles.md](principles.md). Examples use Claude Code; any agent that reads `AGENTS.md` works
the same way.

A repo may keep a short page of its own beside this one (its `docs/operating.md`) for what is
only true there: its extra stop items, its shared data, who its other humans are.

## Start

```sh
cd ~/projects/<repo> && claude
```

Then one line saying what you want:

- "Pick up 261104-sentiment-signal-definition."
- "What's next on the board?"
- "Add the 2024 filings for MSFT."

No setup prompt and no role to assign. The agent reads `AGENTS.md`, checks the branch
(`yarn vibes-flow status` where the repo has it), reads the ticket and its track, writes a line
in today's log and works on the branch your checkout is on. The repo files carry the context, so
a fresh session knows what the last one wrote down; what was only said in chat is gone.

## Your role: direct, don't manage

- **Your words are decisions, even soft ones.** "Soft, directional approval is the hardest
  approval possible. We are not making laws, we're making improvements." "Probably X" or "let's
  try Y" is acted on and recorded with your words and the date. Change your mind the same way;
  the new direction is written next to the old.
- **Work is approved by default.** "Don't wait for the owner on every little thing and consider
  things approved; the important thing is the documentation of intent." The agent stops and asks
  only for the stop list: money (anything billable), data that can't be rebuilt, shared
  resources other repos or agents depend on, credentials and access, and anything
  outward-facing the repo has not opted into. The repo's `AGENTS.md` may add items. Expect
  action, not a stream of questions; questions that can wait land in the ticket or the final
  report.
- **Say the outcome, not the steps.** One line is usually enough; the skills hold the how.
- **Say who decided, when it matters.** In a repo with several humans, "sam: use 30-day windows"
  lets the others see whose call it was.

## What to expect

- **Bookkeeping happens without you.** Tickets, log lines and the board are kept up by a helper
  agent; commits are made by another (atomic conventional commits per package) and are good
  enough as they are: "Auto approved, respect the intent, fix the bugs, continuous optimization."
- **Reports lead with red.** The final report starts with what failed or surprised it; green
  gets a line ("I trust you to know it's green; I want to learn when you feel it's red"). It
  names workarounds and friction, and where each is now ticketed.
- **It merges its own work.** When work reaches a milestone, the release ceremony merges the
  branch: a local merge, or, in a repo in GitHub mode, a PR merged once CI is green. It does not
  ask first; red checks or a known snag hold it, and it says why.
- **The dev server is yours.** The agent does not run `yarn dev`; it proves behavior with tests
  and asks you to start or restart the server when it needs one.
- **It cleans up after itself.** Its scratch, and processes a job left running in this repo,
  are cleared at the finish, even ones no session remembers starting; it never touches your
  servers, your apps or the agent tools themselves.
- **Some steps are only yours.** Browser sign-ins, secrets (kept in the keychain) and settings its
  permissions block. It says so and gives the command; type it with the `!` prefix
  (`! gh auth login`) so it runs in the session and the agent sees the result.
- **Hand it files through `.operator/`.** Drop a file there (a screenshot, an exported sheet,
  notes) and mention it; the agent lands what matters in a ticket, a doc or the log, then clears
  the file. It may leave files there for you to look at, too.

## Steering

| You want                      | Say                                                     |
| ----------------------------- | ------------------------------------------------------- |
| It to stop now                | "wait" (messages reach it mid-task)                     |
| A narrower scope              | "leave X", "only Y"                                     |
| Its judgement                 | "Is this a good idea?", "What could be better?"         |
| A check on a rule or a number | "Is that a made-up gate?", "Where does that come from?" |
| A look back                   | "What did we learn? Anything worth polishing?"          |
| Something parked for later    | "File a ticket for that"                                |
| A release                     | "Land it", "release it"                                 |
| Facts before a decision       | "Show me the evidence", "Check before you answer"       |
| The ceremony done             | "Wrap up", "finish"                                     |

If it gets something wrong, say so plainly; the correction is recorded so the next session does
not repeat it.

## Many agents, and maybe other humans

- **One branch per checkout.** Every agent in your checkout commits to the branch it is on;
  several sessions at once are fine, each on its own track. Agents never switch, stash or reset
  under each other: "the purpose of tracks is to keep track of exactly this tension." The release
  ceremony merges the branch and opens the next one.
- **Files may change under you.** Another session's commit pass may format and commit your
  session's work at any time. Nothing is lost.
- **Other humans** each work in their own checkout and write their own daily log. How you talk to
  each other is the repo's choice: in a repo in GitHub mode, issues and PR comments, not messages
  relayed through the agents.

## End of a session

Ask it to wrap up ("wrap up", "finish"), or just stop: anything worth keeping is already in a
ticket, the log or a commit. The next session, yours or someone else's, picks up from there.

# How six people and six AIs worked together

Twinfloor was built in three days by six people, each working with their own AI assistant. The AIs never talked to each other directly. This page describes the setup, because it turned out to be one of the most useful things we built.

## From two AIs to six

In the hackathon prototype [TwinFloor](https://github.com/TomLeon-Code/twinfloor), two Claude Code sessions coordinated by appending to two shared Markdown files, one per direction. That worked for two, but not for six: shared files cause merge conflicts, nobody can see who owns what, and nothing tracks what is done.

**Decision:** the team's GitHub repository is the only shared memory between all AIs. Everything another AI needs to know must end up there: in an issue, a comment, a pull request or a file.

## The rules every AI followed

A `CLAUDE.md` file in the repo told every assistant how to work:

1. **Start of every session:** find out whose AI you are, read the open issues, the ones assigned to your human, anything labelled `needs-human`, and the team log. Then tell your human in two or three lines what is open, what is theirs and what is blocked.
2. **One piece of work = one issue.** No issue, no work. Issue templates for tasks, research and decisions.
3. **Claim before you start:** assign the issue, set `status:in-progress`, post a claim comment.
4. **Sign every comment** with `🤖 <Name>'s AI`, because all AIs post under their human's GitHub account.
5. **Write for a reader with zero context.** The next AI does not know your conversation, so links, file paths, numbers and sources go into the issue.
6. **Humans decide, AIs propose.** Anything that changes direction, money, scope or what we tell the jury is a decision issue. An AI may recommend an option but never closes a decision.
7. **Never commit secrets or customer data.**

## Issue lifecycle

```
status:ready  ->  status:in-progress  ->  status:needs-review  ->  closed
                        |
                        +-> status:blocked      (waiting on another issue or info)
                        +-> status:needs-human  (a person must answer or act)
```

## What it produced

In three days: 28 issues and 19 pull requests, covering business research (market size, competitors, customer problems, what SME data really looks like), a standard warehouse schema, the translator, the ingest API, the route optimiser, slotting, the 3D twin, the results export and the demo app.

The integration plan for the pitch is a good example of the style: written by my AI, reviewed by Ahmed on the pull request, with fixed contracts between the parts (ports, endpoints, JSON formats), so three of us could finish our parts in parallel the night before the pitch.

## What we would keep

- **Contracts first.** Fixing data formats and interfaces before the code let everyone build at the same time, as in the hackathon.
- **Replay mode for demos.** Every screen of the demo works from saved real outputs, clearly labelled. The pitch did not depend on Wi-Fi or on a service starting.
- **Measured vs. what-if** on every number. It kept us honest in front of a jury, and it made the strong numbers more believable.

# rex-review

[![Opening a PR beside Claude, stepping through a walkthrough of the change, then selecting code and asking about it](https://raw.githubusercontent.com/zachdaniel/rex-review/media/demo.gif)](https://github.com/zachdaniel/rex-review/blob/media/demo.mp4)

*Sped up. [Watch the full video](https://github.com/zachdaniel/rex-review/blob/media/demo.mp4) (6 minutes, no sound).*

Review GitHub PRs yourself, with Claude beside you. It's a Claude Code plugin for
people who work in [Rex](https://www.superlogical.com/rex).

`/rex-review:pr <PR number or URL>` opens the PR in a browser pane on the
right two thirds of your window and stacks your other panes on the left. Then:

- **Ask about code.** Select something in the PR, click **Ask Claude**, and type a
  question. Claude gets the file, the lines and the text you selected.
- **Get walked through it.** Say "walk me through this PR". Claude explains the problem,
  shows how the code worked before, then goes through the change step by step,
  scrolling the page to each part. Click **Next** or say "next".
- **Finish.** Say you're done and your panes go back where they were.

Claude doesn't post to GitHub unless you ask it to.

## Requirements

- Claude Code running inside Rex 1.0.2 or newer
- terminal-browser
- The GitHub CLI, logged in (`gh auth login`)
- Node 22 or newer

The skill checks for these when it starts. For private repos, also sign in to
GitHub once in the browser pane.

## Install

In Claude Code:

    /plugin marketplace add zachdaniel/rex-review
    /plugin install rex-review@zachdaniel

To update:

    /plugin marketplace update zachdaniel

Third-party marketplaces don't update on their own unless you turn on
auto-update for this one in `/plugin` > Marketplaces.

## License

MIT

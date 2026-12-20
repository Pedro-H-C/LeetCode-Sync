# LeetCode Sync

A Chrome extension (Manifest V3) that automatically commits every solution that gets **Accepted** on [leetcode.com](https://leetcode.com/) to a GitHub repository of your choice.

- **No backend, no server:** everything runs locally in your browser.
- **Exact code:** it pushes the code LeetCode recorded as Accepted, not whatever is in the editor afterwards.
- **Organized by language:** `Python/0001-two-sum.py`, `JavaScript/0217-contains-duplicate.js`, and so on.
- **Least privilege:** it uses a Fine-grained Personal Access Token scoped to a single repository, with Contents read/write only.
- **Reliable:** persistent queue, automatic retries with backoff, duplicate detection, and recovery if Chrome closes mid-sync.

> **About the commit history:** this project was built and used on another computer.
> I'm only publishing it now so it's backed up, which is why the whole thing arrives
> in a single commit. It's already complete and working, not a work in progress.

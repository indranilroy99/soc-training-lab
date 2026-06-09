# Branch Protection

Use GitHub branch protection for `main` so production updates are reviewed before they reach the classroom server.

## Recommended `main` Settings

Open GitHub repository settings, then go to **Branches** and add a branch protection rule for:

```text
main
```

Enable these settings:

| Setting | Recommendation |
|---|---|
| Require a pull request before merging | Enabled |
| Required approvals | At least 1 |
| Dismiss stale pull request approvals when new commits are pushed | Enabled |
| Require review from Code Owners | Optional, enable when CODEOWNERS exists |
| Require status checks to pass before merging | Enabled |
| Required status checks | `Verify application` from the CI workflow |
| Require branches to be up to date before merging | Recommended |
| Require conversation resolution before merging | Enabled |
| Require signed commits | Optional |
| Require linear history | Optional |
| Include administrators | Recommended for production discipline |
| Restrict who can push to matching branches | Optional, use for small release teams |
| Allow force pushes | Disabled |
| Allow deletions | Disabled |

## Operating Rules

- Do not push directly to `main`.
- Open a pull request for every code, content, installer, and documentation change.
- Let CI complete before merging.
- Keep version bumps as pull requests.
- Create release tags manually only after the version bump PR has been merged.

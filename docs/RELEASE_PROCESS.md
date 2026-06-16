# Release Process

DIAAS-SEC uses semantic versioning in the form:

```text
MAJOR.MINOR.PATCH
```

## Version Meaning

| Change type | Use when |
|---|---|
| Patch | Fixes, documentation updates, installer updates, security hardening, UI polish, and other non-breaking corrections |
| Minor | Backward-compatible features, new admin tools, new labs, or new analyst workflows that do not break existing sessions |
| Major | Breaking changes to routes, authentication, lab format, scoring behavior, database compatibility, or deployment assumptions |

## Current Release Track

Continue patch releases through `3.0.19`. The next release after `3.0.19` is `3.1.0`; do not create `3.0.20`.

## Version Bump Workflow

Use the manual GitHub Actions workflow named **Version Bump PR**.

1. Open **Actions** in GitHub.
2. Select **Version Bump PR**.
3. Run the workflow manually.
4. Enter the target semantic version, for example `3.0.1`.

The workflow creates a branch named:

```text
release/bump-v3.0.1
```

It then runs `scripts/bump-version.js`, commits only version-related changes, pushes the release bump branch, and opens a pull request into `main`.

The workflow does not:

- push directly to `main`
- merge the pull request
- create a tag
- create a release
- deploy the application

## Manual Release Tag

After the version bump pull request is reviewed, passes CI, and is merged into `main`, create the release tag manually:

```bash
git checkout main
git pull --ff-only origin main
git tag -a v3.0.1 -m "DIAAS-SEC v3.0.1"
git push origin v3.0.1
```

Create a GitHub release only when the classroom deployment team is ready to treat that tag as a release point.

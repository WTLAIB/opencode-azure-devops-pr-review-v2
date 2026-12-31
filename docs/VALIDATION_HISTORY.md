# Validation history

Earlier validation records, failed experiments and retired behavior are not kept on `main`. They stand as they
were written in the pages this one links. Test counts, pending status, permissions, settings, publication
formats and instructions in them apply to their recorded revisions. They are not current setup or acceptance
instructions.

Use [current validation](VALIDATION.md), [README](../README.md),
[project verification](VERIFICATION.md) and [commenting](COMMENTING.md) for the
maintained behavior. Later success does not rewrite an earlier failure, restore
publication authorization, or establish model accuracy for other PRs.

| Records | Where they are |
| --- | --- |
| The acceptance of each release from 0.1.0 to 0.5.11, the comparisons of OpenCode releases up to 2.4.5, the live runs and measurements of those versions, and the MCP-based revisions before them | [Validation history as of 2026-12-14](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/63a0d53dd21f3134540fad128791ff3daacfddbc/docs/VALIDATION_HISTORY.md), in commit `63a0d53` |
| The acceptance of 0.6.0 and what was checked after its publication | [Validation as of 2026-12-23](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/b49fa322f5634f6d2b3889b93e04730467da7241/docs/VALIDATION.md#060-after-publication-2026-12-08), in commit `b49fa32` |
| The acceptance of 0.6.1 and what was checked after its publication | [Validation as of 2026-12-24](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/e1761313739110275e87a65b4652558157b682de/docs/VALIDATION.md#061-after-publication-2026-12-13), in commit `e176131` |
| The acceptance of 0.6.2 and what was checked after its publication | [Validation as of 2026-12-25](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/3c07d7122a4209275e872626bacff952a3d08d14/docs/VALIDATION.md#062-after-publication-2026-12-16), in commit `3c07d71` |
| The acceptance of 0.6.3 and of 0.6.4 and what was checked after their publication | [Validation as of 2026-12-26](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/980ccc5dedbfd67a4c1fcb7831bdbc472426f9ad/docs/VALIDATION.md#064-after-publication-2026-12-23), in commit `980ccc5` |
| The acceptance of 0.7.0 and what was checked after its publication | [Validation as of 2026-12-26, with the record of 0.11.1](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/83216f2ffb49694ff80835ee8ccaf772eeee2cf3/docs/VALIDATION.md#070-after-publication-2026-12-23), in commit `83216f2` |
| The acceptance of 0.7.1 and what was checked after its publication | [Validation as of 2026-12-28, at the release of 0.11.2](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/06d1f31d5b680ca7e3a14af32516a8297540e0f6/docs/VALIDATION.md#071-after-publication-2026-12-23), in commit `06d1f31` |
| The acceptance of 0.7.2 and what was checked after its publication | [Validation as of 2027-01-01, at the release of 0.11.3](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/f127a3a6910f4b581882dd6c343c75cfd75a5419/docs/VALIDATION.md#072-after-publication-2026-12-23), in commit `f127a3a` |

In a clone, `git show 63a0d53:docs/VALIDATION_HISTORY.md` prints the first of these pages and
`git show b49fa32:docs/VALIDATION.md` the second; with `e176131`, `3c07d71`, `980ccc5`, `83216f2`,
`06d1f31` or `f127a3a` in its place, the third, the fourth, the fifth, the sixth, the seventh or the eighth.

Records that leave the current page later get a row here, which links the page that held them in the commit
before they left.

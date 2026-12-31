# Azure DevOps access

AZPR calls the Azure DevOps Services REST API itself, with a personal access
token (PAT) from its own settings: alone in a file named by `azure.patFile`
(recommended) or in `azure.pat`. No MCP server is involved and AZPR reads no
other component's configuration.

## Configure

1. Create a PAT in Azure DevOps (User settings → Personal access tokens) for
   **one organization** with these scopes:
   - **Code: Read** — PR metadata, iterations, changes and file content;
   - **Pull Request Threads: Read & write** — reading discussions and posting
     comments.

   Global PATs ("All accessible organizations") stop working on
   [2027-01-27](https://devblogs.microsoft.com/devops/reduce-pat-usage-in-azure-devops-2026-refresh/);
   use an organization-scoped token. `Code: Read & write` also works but allows
   pushing code, which AZPR never needs.
2. In OpenCode's terminal UI, run `/pr-setup` and paste the PAT into its
   dialog: AZPR asks Azure DevOps whether it works, then saves it alone in a
   file only you can read and names that file in the settings. Without the
   terminal UI, put the PAT in such a file yourself, as the
   [quickstart](QUICKSTART.md#save-the-pat-in-a-private-file-terminal) shows,
   then run `/pr-setup --organization YOUR_ORGANIZATION --model PROVIDER/MODEL`
   (add `--pat-file` for a file other than `${XDG_CONFIG_HOME:-~/.config}/azpr/pat`).
   To edit the settings by hand instead, use the file `/pr-setup` names: an
   explicit `options.settingsFile`; `settings.json` next to a source
   installation (`plugins/azpr-v2/settings.json`); otherwise
   `${XDG_CONFIG_HOME:-~/.config}/azpr/settings.json`:

   ```json
   { "azure": { "organization": "YOUR_ORGANIZATION", "patFile": "/home/YOU/.config/azpr/pat" } }
   ```

   `"pat": "YOUR_PAT"` in place of `patFile` also works but keeps the secret in
   `settings.json`; set one of the two, not both. Restart the OpenCode service
   (`opencode service restart`) after editing the file; a first setup by
   `/pr-setup` is loaded at once.

3. Run `/pr-check <PR URL>`; it reads the PR, its changes, one HEAD and one BASE
   file and the discussions without any model request.

The PAT is sent only to `https://dev.azure.com/<organization>` as
`Authorization: Basic base64(":" + PAT)`, inside a `CONNECT` tunnel when
`azure.proxy` is set. It never appears in receipts, reports,
diagnostics or error messages. AZPR opens `azure.patFile` without following
symbolic links and refuses it unless it is a regular file owned by the OpenCode
user with no group or other access (mode 600) holding one token; it reads the
file at start and again before each command, and a file that changed blocks new
commands until OpenCode restarts. The installer keeps `settings.json` at mode 600
and preserves it on `--replace`; keep it out of repositories and shared profiles.
PR URLs whose organization differs from `azure.organization` are refused before
any request.

## Proxies and TLS inspection

When dev.azure.com is reachable only through a proxy, a direct connection fails
and `/pr-check` reports `network error (ECONNREFUSED)` (or a timeout, or
`ENOTFOUND`) under PR metadata. Point AZPR at the proxy in `settings.json` and
restart the OpenCode service:

```json
{ "azure": { "proxy": "http://proxy.example.com:8080" } }
```

- `azure.proxy` applies only to AZPR's Azure DevOps calls, not to model
  providers or other plugins. Credentials go in the URL as
  `http://user:password@host:port`, percent-encoded (`@` is `%40`); they are
  never shown in reports or diagnostics. Only Basic proxy authentication is
  supported; for an NTLM or Kerberos proxy run a local forwarder (such as Px or
  Cntlm) and point `azure.proxy` at it. HTTPS requests are tunnelled with
  `CONNECT`, so the proxy sees `dev.azure.com:443` but not the PAT, unless it
  inspects TLS.
- Many corporate proxies inspect TLS: they present certificates signed by a
  company root CA, and requests fail with `the server's TLS certificate was not
  accepted (UNABLE_TO_GET_ISSUER_CERT_LOCALLY)` or a similar code. Save that root
  CA certificate as a PEM file and set `azure.caFile` to its absolute path; AZPR
  trusts it in addition to the built-in roots. On Windows (also for WSL) the
  certificate is in the certificate store (certmgr.msc → Trusted Root
  Certification Authorities); export it as "Base-64 encoded X.509 (.CER)".
  `openssl s_client -proxy host:port -connect dev.azure.com:443 -showcerts`
  shows the chain the proxy presents.
- `azure.verifyTls: false` turns certificate checks off for these calls, the
  equivalent of `curl -k` or `NODE_TLS_REJECT_UNAUTHORIZED=0`. Anyone who can
  intercept the connection can then read the PAT, so use it only when the CA
  certificate cannot be obtained. `/pr-check` shows a WARNING row while it is
  off.
- Settings and the CA file are read when OpenCode loads AZPR; restart the
  OpenCode service after changing either. `/pr-check` lists the proxy
  (without credentials) and
  the number of extra CA certificates.
- Without `azure.proxy`, OpenCode's runtime (Bun) still honours `HTTPS_PROXY`
  and `NO_PROXY` in the OpenCode process environment, and `NODE_EXTRA_CA_CERTS`
  for extra CA certificates. Those apply to every connection OpenCode makes,
  including model providers; `azure.proxy` and `azure.caFile` limit the change
  to AZPR. See [company networks](ENTERPRISE.md#company-networks) for package
  downloads and the service environment.
- `NO_PROXY` applies to `azure.proxy` as well: Bun connects directly to a host
  it lists. Keep `dev.azure.com` out of the service environment's `NO_PROXY`
  when Azure DevOps must go through the proxy. OpenCode 2.3.0 merges
  `NO_PROXY` and `no_proxy` and adds `127.0.0.1`, `localhost` and `::1`.
- The three settings rely on the per-request proxy and TLS options of Bun's
  `fetch`. A runtime whose `fetch` would ignore them makes AZPR refuse to load
  instead of connecting directly.

## REST API and versions

Every request pins `api-version=7.1`, the latest **released** version of each
resource below. The service reports, per resource, a minimum of 1.0 or 3.0, a
released version of 7.1 and a maximum of 7.2 (preview). Released versions stay
supported; preview versions may be deactivated 12 weeks after their release,
which is why AZPR does not use 7.2-preview (the MCP 2.9.0 client did). The
fields AZPR reads were compared on 5.0, 5.1, 6.0, 7.0, 7.1 and 7.2-preview
against a live organization and were identical.

Paths are relative to
`https://dev.azure.com/{organization}/{project}/_apis/git/repositories/{repository}/`.

| Use | Request | Scope |
| --- | --- | --- |
| PR identity, status, title, description, refs | `GET pullRequests/{id}` | Code (Read) |
| Iterations: latest source commit and merge base (`commonRefCommit`) | `GET pullRequests/{id}/iterations` | Code (Read) |
| Changed files of the latest iteration against the merge base | `GET pullRequests/{id}/iterations/{n}/changes?$top=2000&$skip=` | Code (Read) |
| Only where the PR's source moved during a review: what changed between the reviewed iteration and the one seen at the final recheck | `GET pullRequests/{id}/iterations/{n}/changes?$top=2000&$skip=&$compareTo={reviewed}` | Code (Read) |
| The PR's commit messages (newest 100), reviewer context | `GET pullRequests/{id}/commits?$top=100` | Code (Read) |
| Only for a review made with `--since`: the changed files of the iteration the earlier review reviewed, as listed now | `GET pullRequests/{id}/iterations/{n}/changes?$top=2000&$skip=` | Code (Read) |
| Only for a review made with `--since`, where the PR has a later iteration: what changed since the iteration the earlier review reviewed, and since each older one at which a finding that is still open was reported | `GET pullRequests/{id}/iterations/{n}/changes?$top=2000&$skip=&$compareTo={m}` | Code (Read) |
| Only for a review made with `--since`, where the source commit changed: whether Azure DevOps still has the commit the earlier review reviewed and compares it with the source now | `GET diffs/commits?baseVersion={X}&baseVersionType=commit&targetVersion={Y}&targetVersionType=commit&$top=1` | Code (Read) |
| Discussions, existing markers and read-back; for a review made with `--since` also which comments of fixed findings are still open, where there is such a comment | `GET pullRequests/{id}/threads` | Code (Read) or Pull Request Threads |
| Summary and inline comments | `POST pullRequests/{id}/threads` | Pull Request Threads (Read & write) or Code (Read & write) |
| File content and folder listings at a commit | `GET items?path=…` / `GET items?scopePath=…&recursionLevel=…` with `versionDescriptor.versionType=commit` | Code (Read) |
| The whole repository at a commit as a zip, for content search | `GET items?scopePath=/&recursionLevel=Full&$format=zip` with `versionDescriptor.versionType=commit` | Code (Read) |

One request has no project or repository: the access check of `/pr-setup` in
the terminal UI, relative to `https://dev.azure.com/{organization}/_apis/git/`.

| Use | Request | Scope |
| --- | --- | --- |
| Whether the PAT is accepted for the organization and may read code, before setup saves it | `GET pullrequests?$top=1` | Code (Read) |

It asks for at most one pull request of the organization and reads nothing
of the answer but that it is a list. It is sent once, without the retries of
other reads, since a person waits for it. On 2026-11-18 a live organization
answered a valid PAT with 200, an unknown token with 401 and no content, and
an unknown organization with 404; `_apis/connectionData`, which would name
the token's owner, exists only as a preview version and is not used.

Azure DevOps Server (on-premises) supports 7.1 from Azure DevOps Server 2022.1,
but AZPR accepts only Azure DevOps Services URLs (`dev.azure.com/<org>` and
`<org>.visualstudio.com`).

## Who calls what

- **Runtime** (deterministic code): the snapshot (PR, iterations, all change
  pages, commit messages), for a review made with `--since` what it builds on
  (the earlier iteration's change list, the comparison of the two iterations,
  the commit comparison, the files of earlier findings at both commits, and
  the files in which a correction is named, at both commits),
  the check of every finding's location (the file at
  the reviewed commit, from the run's cache where a session read it already),
  the final version recheck and the pre-publication recheck (PR and
  iterations), `/pr-check` reads, the discussion digest for comment planning,
  the HEAD source for planning of a file whose text the review did not save
  (no reviewer read it, or the saved text cannot be used), thread creation and
  marker read-back.
- **Reviewers** (models) use six read-only AZPR tools, visible only in AZPR's
  private sessions and always bound to the run's repository. They start from
  each file's diff, read whole files only for the context a change needs,
  search the repository's contents at the PR's commit for callers,
  definitions and the code a test exercises, and see the PR's commit
  messages. Every answer
  stays below 48,000 UTF-8 bytes: OpenCode keeps only a preview of a tool
  output over its default limit of 51,200 bytes, and private reviewers cannot
  read the rest it saves:
  - `azpr_read_diff` — what the PR changed in one file: BASE → HEAD hunks with
    both line numbers, 5 unchanged lines before and 3 after each change
    (extended to the start of the enclosing block when it is near). A change
    repeated at least three times in a file with only different strings or
    numbers is folded to one line per repeat listing the values that differ.
    The diff is computed locally from the two file reads below;
  - `azpr_read_file` — one file at `head`, `base` or a full commit SHA as
    numbered lines, at most 1,000 lines (45,000 bytes) per call; a line longer
    than one read is returned in parts with `startColumn`, keeping its line
    number, so no source is out of reach;
  - `azpr_search_code` — literal text in the contents of every text file at
    `head`, `base` or a commit, changed or not, as `path:line: text` matches
    (at most 100, 20 per file), optionally limited to a folder or a name glob.
    The runtime downloads the repository once per run and commit as a zip
    (at most `azure.archiveMegabytes`, 100 MB by default) and searches it in memory; files over 2 MB, binary files
    and anything beyond 256 MB of text are not searched. A larger archive, or
    a ZIP64 or encrypted one, makes the tool answer that search is
    unavailable; the review continues with the other tools, and its report
    and receipt state that file contents could not be searched. Azure
    DevOps Code Search is not used: it searches
    [indexed branches](https://learn.microsoft.com/en-us/azure/devops/project/search/functional-code-search?view=azure-devops)
    rather than an arbitrary commit; AZPR searches the repository snapshot at
    the selected commit;
  - `azpr_find_files` — repository paths by name or glob, from one recursive
    listing per commit and folder (read once per run); names only;
  - `azpr_list_files` — one folder's entries (optionally recursive), at most
    1,000 entries;
  - `azpr_pr_threads` — live discussion threads, filterable by path or thread ID.

  Ordinary OpenCode sessions do not see these tools, and private sessions see no
  other tools except native read/glob/grep (and shell when the `shell` setting
  allows it). The duplicate check and the comment planner have the same tools
  as the reviewers; the check of earlier findings (`--since`) has them without
  the PR's discussions and without a shell; the severity rating has AZPR's
  tools without the PR's discussions, and none of the native ones. There are
  no write tools for models.

## Snapshot semantics

- **head** is the latest iteration's source commit (the code under review).
- **base** is that iteration's common commit with the target branch (the merge
  base), the comparison Azure DevOps shows in the PR's Files view. When Azure
  reports no merge base, base is the target branch tip and the report says so.
- **files** are the latest iteration's changes against the merge base, read in
  pages of 2,000 until Azure reports no further page.
- A head that moved during the review is recorded and changes no status; a
  moved base is a warning. Publication reads the head again and places each
  inline comment where the lines it quotes are at that head
  ([commenting](COMMENTING.md#publication)).
- A review made with `--since` reads more of what Azure DevOps says, and holds
  it to a stricter rule. A change list counts as complete only where every
  page but the last names the page that continues it (`nextSkip` equal to the
  entries read so far, with a `nextTop` above zero) and the last names none
  (neither field, or both zero); any other answer means that no review is
  made. Each file's entry is compared between the two iterations by its path,
  change types, earlier path and the object IDs Azure DevOps gives for its two
  sides, and the comparison of the two iterations (`$compareTo`) is a second
  witness: a file that either calls changed is reviewed. (It also names files
  whose content is the same at both commits, some as renamed from one another:
  they are reviewed once more.) The commit comparison must name the two commits
  as its ends; an answer that a commit does not exist, as when Azure DevOps no
  longer has one that a force push replaced, means that no review is made.
  Nothing is asked of the source's history, so a rebase or a force push is a
  push like any other. The iteration the earlier review reviewed must still be
  listed with the same source and common commits and the same files. To follow a finding's
  lines, its file is read at both commits: the file counts as not there only
  where Azure DevOps answers with its own error for a missing item
  (`GitItemNotFoundException`), and a 404 that names the commit or the
  repository, like any other failed read, ends the run without a review. A
  list that Azure DevOps cut short and still ended plainly would be taken for
  whole: that cannot be seen from its answer. A review without `--since` reads
  its pages as before; where they do not show the list to be complete by this
  rule, it does not say that the PR can be wrapped up.

## Reliability

- All calls share one queue (`azure.concurrency`) with a per-call timeout
  (`azure.callTimeoutSeconds`) that aborts the HTTP request and frees the slot.
  AZPR switches off the runtime's own idle limit for these requests (Bun's
  fetch would end a call that receives nothing for five to six minutes), so a
  longer timeout takes effect.
- Reads retry network errors, timeouts, throttling (429, honouring
  `Retry-After` up to 60 seconds) and 5xx responses twice with backoff.
- Writes are never retried. A write whose outcome is unknown (timeout, a lost
  connection after sending, a success whose JSON answer breaks off or cannot be
  read, or a 5xx from a proxy or gateway that may have forwarded it) is
  recorded as uncertain and resolved by reading the markers back; publishing
  again sends it only once 15 minutes have passed without its marker
  ([publication](COMMENTING.md#publication)).
- A certificate that is not trusted fails at once: the handshake failed, so
  nothing was sent. An error answer without Azure DevOps' `X-TFS-ProcessId`
  response header (which Azure DevOps puts on every answer) is reported as the
  answer of a proxy or gateway, not as a PAT or permission problem. So is an
  HTML page with status 200 and without that header where a file or the
  repository archive was asked for: it is never taken for the file. A 203
  answer, with which Azure DevOps refuses a PAT, and a redirect are read as a
  refused PAT whoever sent them, so also a proxy's own sign-in page that comes
  as either.
- The text of a file is read once per run and cached; binary files (a NUL byte
  in the first 8,000 bytes) and files over 10 MB are reported, not shown. A
  publication to a PR that moved reads the bytes of each file it places
  comments in, at both commits, once per publication and apart from that
  cache.

## Troubleshooting

| Message | Meaning |
| --- | --- |
| `Azure DevOps rejected the PAT for organization "x" (HTTP 203)` (or 401) | The PAT is invalid, expired, revoked or not valid for this organization. Azure answers with a sign-in page (HTTP 203) instead of 401. Where the PAT is in order, look at the proxy: its own sign-in page, sent as HTTP 203 or as a redirect, is reported the same way. |
| `Azure DevOps refused … (HTTP 403 …)` | The PAT lacks a scope or the user lacks access to the project or repository. |
| `azure.patFile could not be used (…)` | The file is missing, a symbolic link, not a regular file, owned by another user, accessible by group or others (`chmod 600` it) or larger than 4 KB. |
| `azure.patFile must hold only the Azure DevOps PAT (…)` | The file is empty, holds more than one token or still a placeholder. |
| `azure.patFile changed since OpenCode loaded it` | Restart the OpenCode service to use the new PAT; running commands keep the old one. |
| `Azure DevOps could not find … (HTTP 404 TF…)` | Wrong project, repository, PR ID or path; Azure's error code is shown. |
| `The PR belongs to organization "x", but azure.organization is "y"` | Configure the PAT and organization of that PR. |
| `… did not finish within the per-call timeout` | Azure DevOps or the network did not answer; reads were retried. |
| `network error (ECONNREFUSED)` (or `ETIMEDOUT`, `ENOTFOUND`) | OpenCode cannot reach dev.azure.com; behind a corporate proxy set `azure.proxy`. With a proxy set, the proxy itself is unreachable. |
| `the server's TLS certificate was not accepted (…)` | A proxy inspects HTTPS with its own CA (or the clock is wrong); set `azure.caFile`. Not retried. |
| `A proxy refused … it requires authentication (HTTP 407)` | Put the proxy credentials in `azure.proxy`. |
| `A proxy or gateway answered … instead of Azure DevOps` | A proxy or firewall answered (no Azure DevOps response headers), for example for a blocked destination; check its policy for dev.azure.com. |
| `The PR has no source/base commit yet` | Azure DevOps has not finished evaluating the PR; retry shortly. |

Exact-host fixtures set `AZPR_TEST_AZURE_BASE_URL` to a loopback fake service
(`localhost`, `::1` or an address in 127.0.0.0/8); any other host is refused,
so the PAT can only reach `dev.azure.com`.

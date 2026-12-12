# Upgrading OpenCode

AZPR is tested with one OpenCode release, which the README's
[Compatibility](../README.md#compatibility) row names. This page is the way
to take an OpenCode that npm installed to that release, with a copy of its
database made first, and the way back. The notes of a release of AZPR that
moves to a newer OpenCode say what is particular to its two releases: what
the newer one changes in the database, and whether AZPR and OpenCode can be
upgraded in either order.

## Before you upgrade

Back up OpenCode's database before the upgrade. A newer OpenCode can change
the database as it starts, and the release you came from is not made to run
on what it changed: where that was tried, OpenCode 2.4.5 started on a
database that 2.5.1 had changed and no longer found a record it had kept
there. So do not run the earlier release on the database of the later one:
going back needs the database as it was before the upgrade, which the
commands below copy first, together with the files OpenCode keeps beside it
(the `blobs` directory). Close every OpenCode that uses the database first:
the commands below stop the background service, but a terminal UI or an
`opencode serve` that you started yourself writes to the same database, and
files copied while one of them writes may not fit together.

The commands ask OpenCode where it keeps the database and that directory
(`opencode debug paths`), as it finds them in the shell you run them in
(`XDG_DATA_HOME` and `OPENCODE_DB` can move them). Where you gave OpenCode's
background service an environment of its own (the `env` of its settings)
that names another database or data directory, export the same values in
that shell first (`export OPENCODE_DB=…`, `export XDG_DATA_HOME=…`), for
these commands and for those that go back: they then back up and restore
what the service uses. The commands install OpenCode with npm; use `sudo`
for the install (`sudo npm install -g …`) where your npm prefix needs it.
Run them only where that npm installed the `opencode` your shell runs:
`command -v opencode` is then in the `bin` directory that `npm prefix -g`
names (`sudo npm prefix -g` where you install with `sudo`). Another npm
changes another copy, which stays changed.

## Back up and upgrade

Put the release you upgrade to in the first line, written as the
Compatibility row writes it:

```sh
version=X.Y.Z
test "$version" != X.Y.Z &&
  data=$(opencode debug paths data) &&
  db=$(realpath "$(opencode debug paths db)") &&
  backup=~/opencode-db-backup-$(date +%Y%m%d-%H%M%S) &&
  test -f "$db" &&
  mkdir -m 700 "$backup" "$backup/db" &&
  opencode service stop &&
  cp -p "$db" "$backup/db"/ &&
  { test ! -e "$db-wal" || cp -p "$db-wal" "$backup/db"/; } &&
  { test ! -e "$db-shm" || cp -p "$db-shm" "$backup/db"/; } &&
  { test ! -e "$data/blobs" || cp -pRH "$data/blobs" "$backup"/; } &&
  npm install -g "@opencode/cli@$version" &&
  test "$(NO_COLOR=1 opencode --version)" = "opencode v$version" &&
  opencode service start &&
  echo "Database as it was before the upgrade: $backup"
```

With the first line left as it is, the commands end at once and change
nothing. Each step runs only when the one before it succeeded, so OpenCode
is not upgraded without its backup, and where no database is found where
OpenCode says it keeps it, the commands end before they make the backup
directory or stop the service. Only the database with the two files SQLite
keeps beside it (in the backup's `db` directory) and the `blobs` directory
are copied. A database that is a link is copied from the file it names,
beside which SQLite keeps those two files, and a `blobs` directory that is a
link to another place is copied as the directory it names. Every run makes a
directory of its own, readable by you alone, so this backup is never mixed
with an earlier one and never replaces it; the last line says where it is.

The line after the install checks that the `opencode` your shell runs is now
the release of the first line (`NO_COLOR=1` keeps its answer plain where
colours are forced). Where npm installed it somewhere else (another prefix,
another Node version), or where your OpenCode came another way (its install
script, a package manager), the commands end there: run them again with the
install line replaced by the way you install OpenCode. If a step before the
service starts fails (a copy, the install, that check), the database is as
it was and the service is still stopped: start it with `opencode service
start`. If the commands' own `opencode service start` fails, the new release
may have begun to change the database, which it does as it starts, and may
still be at it: keep the backup (the newest `~/opencode-db-backup-…`), run
`opencode service start` again after a while (it waits for a service that is
still starting), and do not run these commands again, which would back up
the changed database as the one before the upgrade.

## Going back

To go back to the release you came from, the backup takes the place of the
database, and what was done since the upgrade (every conversation of that
time, not only reviews) is not in it. So the database of that time is moved
aside, into a directory of its own that only you can read, and nothing is
deleted. Close every OpenCode first, as for the upgrade; put the directory
the upgrade named and the release you go back to in the first two lines:

```sh
backup=~/opencode-db-backup-YYYYMMDD-HHMMSS
version=X.Y.Z
test "$version" != X.Y.Z &&
  data=$(opencode debug paths data) &&
  db=$(realpath "$(opencode debug paths db)") &&
  name=$(basename "$db") &&
  since=~/opencode-db-since-upgrade-$(date +%Y%m%d-%H%M%S) &&
  test -f "$backup/db/$name" &&
  mkdir -m 700 "$since" "$since/db" &&
  opencode service stop &&
  npm install -g "@opencode/cli@$version" &&
  test "$(NO_COLOR=1 opencode --version)" = "opencode v$version" &&
  { test ! -e "$db" || mv "$db" "$since/db"/; } &&
  { test ! -e "$db-wal" || mv "$db-wal" "$since/db"/; } &&
  { test ! -e "$db-shm" || mv "$db-shm" "$since/db"/; } &&
  { test ! -L "$data/blobs" || { blobs=$(realpath "$data/blobs") &&
    ln -s "$blobs" "$since/blobs" && rm "$data/blobs"; }; } &&
  { test ! -e "$data/blobs" || mv "$data/blobs" "$since"/; } &&
  { test ! -e "$backup/blobs" || cp -pR "$backup/blobs" "$data"/; } &&
  cp -p "$backup/db/$name" "$db" &&
  { test ! -e "$backup/db/$name-wal" || cp -p "$backup/db/$name-wal" "$db-wal"; } &&
  { test ! -e "$backup/db/$name-shm" || cp -p "$backup/db/$name-shm" "$db-shm"; } &&
  opencode service start &&
  echo "Database as it was since the upgrade: $since"
```

When the backup is not where the first line says, the commands end before
they stop the service, and nothing is moved or installed; with the second
line left as it is, they end at once. They find the database and the `blobs`
directory as the upgrade did, so run them in the same environment. The check
after the install ends them before anything is moved where the `opencode`
your shell runs is not the version of the second line. The files SQLite
keeps beside the database are moved with it: one of the newer database left
beside the restored one would be applied to it. A database that is a link
stays in place, and the file it names is moved and restored. A `blobs`
directory that was a link is put aside as a link to the place it named,
which keeps what OpenCode made of it since the upgrade, and the copy takes
its place as a directory. If a step fails, the backup stays where it was,
and what was moved is in the directory the command made
(`~/opencode-db-since-upgrade-…`). Where it was a step before the service
starts, the service is still stopped: start it with `opencode service start`
once the database is in place. Keep that directory, and the place a `blobs`
link named, until you know you will not want what they hold.

## What was run

On 2026-12-13 both sets of commands were run as they are written here, with
the release filled in, with `bash` and with `dash`, in a sandbox with a home
directory of its own, OpenCode's managed service and the real OpenCode 2.4.5
and 2.5.1 (only `npm` was replaced by a stand-in that switched between
them). With the release left as it is written here, each set ended at once:
no backup was made, nothing was put aside, and the service went on
answering. The backup, readable by its owner alone, held the database
itself, also where it was a link, with the files SQLite keeps beside it, and
the files of the `blobs` directory, also where that directory was a link.
2.5.1 served a session and a stored file that 2.4.5 had made, and moved the
record of an artifact out of the table where 2.4.5 keeps it. After going
back, 2.4.5 ran on its restored database, with that record where 2.4.5 looks
for it again, and served its session and the file; the database of 2.5.1,
with a session made on it, was in the directory put aside. Without a
database, or without the backup, the commands ended before the service was
stopped; a copy that failed ended the upgrade before anything was installed;
and where the `opencode` the shell runs was not the release named (as where
npm installs somewhere else), going back ended before anything was moved.
The commands with a line taken out, and two earlier drafts of them, failed
where they should. This holds for a backup that completed, with every
OpenCode closed, the paths the service really uses and an OpenCode installed
with npm. Not shown: a way back that fails after its moves, a service that
does not start, and a downgrade in place that works.

With the release numbers written into them, as the notes of AZPR 0.5.10 and
0.6.1 gave them, the commands were run so from 2.4.2 to 2.4.5 and from 2.4.5
to 2.5.1. A release of AZPR that moves the tested OpenCode version runs this
page's commands again between its two releases and brings this section up to
date.

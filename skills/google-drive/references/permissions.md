# Drive permissions: who sees and writes what

Three separate things decide whether a call works. Most confusion comes from mixing them up.

1. **Identity**: whose account is acting (the owner, or a service account).
2. **Sharing**: what that account may do to a file (owner, Editor, Viewer).
3. **Scope**: what this token was allowed to ask for (`drive`, `drive.readonly`, `drive.file`).

A call needs all three. A fourth, **ownership**, decides whose storage a new file uses: whoever
creates a file in My Drive owns it.

## Our identities

**The standard: one owner login per machine** (OAuth, `drive` scope) that both reads and writes. The
5090 has had one since 2026-12-21 (owner approved). It replaces the last two rows, which stay only
until the jobs using them move. For a personal Google account that is
the supported fit: service accounts can't own files, and shared drives need Google Workspace. Each
machine gets its own OAuth client in our published project, so one can be revoked alone. Set one up
with [add-machine.sh](../scripts/add-machine.sh), which signs in, places the login and tests it.

| Name | Acts as | Scope | Sees | Creates files | Lives on |
| --- | --- | --- | --- | --- | --- |
| rclone `gdrive:` | the owner | `drive` | everything | yes, owner's | the Mac and the 5090, each its own |
| Colab's mount | the owner | set by Google's own client | all of My Drive | yes, owner's | one Colab session |
| `colab-drive-reader` key (rclone `gdrive-ro:`) | a service account | `drive.readonly` in our code | what is shared with it: `My Drive/projects` | **no** | the Mac, Colab, the 5090, a pod |
| rclone `gdrive-pod:` | the owner | `drive.file` | **only files made by our Cloud project** | yes, owner's | the Mac, the 5090, a pod |

Measured 2026-12-21 on one folder (`media-guides-ocr/pages`): owner 1,528 files, service account
1,528, `gdrive-pod` 1,275. The 253 it left out were not reported in any way.

## `drive.file`: per app, not per folder

- It covers the files our app created, or that a user opened with it. Being able to see a folder
  does not mean seeing everything in it.
- **"Our app" is the Cloud project, not the OAuth client** (measured 2026-12-19). `gdrive:` and
  `gdrive-pod:` are two clients in one project, so `gdrive-pod:` sees and can delete what the Mac
  wrote. A real fence needs a separate Cloud project.
- **Files written through Colab's mount were made by Google's app, not ours**, so `gdrive-pod:`
  never sees them. That is the usual reason for a short listing.
- So a `drive.file` writer must not merge, dedupe or decide "missing" from its own listing. It
  writes a folder only it writes, and lists with the service-account key, which sees everything.
- **The two together make a machine two-way**: read and list with the key, write with
  `gdrive-pod:`. The 5090 has both (checked 2026-12-21).

## Service accounts

- Google: "Service accounts don't have storage quota and can't own files." Creating in My Drive
  returns 403 `storageQuotaExceeded`. This is about the service account's storage, not the owner's.
- Measured 2026-12-18: overwriting a file the owner made works, and the owner still owns it. We
  don't build on that; writes go through the mount or an owner token.
- Google's other answers need a paid Workspace: a shared drive (the organization owns the files),
  or domain-wide delegation (`--drive-impersonate`).
- It sees only what is shared with its email address. Sharing a parent covers everything below:
  `My Drive/projects` is shared, so a new repo folder there needs no extra step.
- **"Read-only" is our code's choice, not the key's limit.** The key's holder can ask for the full
  `drive` scope, and the folder is shared with it as Editor (checked 2026-12-21), so a leaked key
  could change or overwrite files. Sharing as Viewer would make it truly read-only.

## The Colab mount

- `colab drivemount -s <session>` mounts My Drive at `/content/drive/MyDrive`. A person approves
  on a Google page, then presses Enter in the terminal.
- One approval per session. A replaced VM is a new session and needs a new one.
- It reaches all of My Drive, not only `projects/`, so a job takes its root as a setting and
  writes only under it.
- No credential of ours is on the VM, which is why this is the standard for writing.

## How long access lasts

- A refresh token of an OAuth app whose publishing status is **Testing** expires in **7 days**.
  Ours must be published ("In production"). Check this first when a login dies weekly.
- A token unused for six months expires. So can one the owner revokes.
- Each account keeps 100 live refresh tokens per client; the next one silently kills the oldest.
- A service-account key does not expire on that schedule. It works until deleted.
- rclone's shared built-in client is being retired during 2026. Every remote sets its own
  `client_id`.

## Setting up a new machine

1. Colab: the mount. Nothing to set up.
2. Any other machine: ask the owner first, naming the machine. The login reaches the whole Drive;
   Google has none limited to one folder.
3. The owner creates a client in [Google's console](https://console.cloud.google.com/auth/clients/create?project=football-scans-rclone):
   type Desktop app, named for the machine, the AI-agent box unchecked, then Download JSON.
4. Run `add-machine.sh <ssh-host> <client.json>` in a Rex pane. The owner clicks Allow. The script
   places the login and tests create, list, read, overwrite and delete, and compares a file count
   with the Mac's. `add-machine.sh --probe <ssh-host>` repeats the test any time.

Inspect a remote without printing secrets: `rclone config redacted <remote>`. Never
`rclone config show` in a log or a chat.

## Revoking

- A service-account key: delete the key in Cloud Console, or unshare the folder.
- An OAuth token: remove the app under the Google account's third-party access, or delete the
  OAuth client. Clients in the same project may lose access together, so check the Mac's
  `gdrive:` afterward.

## Sources

Google: [shared drives](https://developers.google.com/workspace/drive/api/guides/about-shareddrives),
[scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth),
[OAuth tokens](https://developers.google.com/identity/protocols/oauth2).
rclone: [drive](https://rclone.org/drive/). "Measured" lines are our own tests.

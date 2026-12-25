# Drive troubleshooting

First question: **which identity is this?** Repeat the listing from the Mac with `gdrive:`. If the
Mac sees the file, it is a permission or scope problem, not missing data.

| Symptom | Likely cause | Do |
| --- | --- | --- |
| 403 `storageQuotaExceeded`, with plenty of space | a service account tried to create a file | write through the Colab mount or an owner token |
| A file is missing or a listing is short, with no error | a `drive.file` token can't see files another app made | compare counts with the Mac; read with the service-account key |
| 404 on a file you know exists | not shared with this identity, or the token's scope hides it | the same; for the service account, share the parent folder |
| Two files with one name | two writers, one couldn't see the other's file | see "Duplicates" below |
| `invalid_grant`, or a login that dies weekly | expired or revoked refresh token; an app still in Testing lasts 7 days | publish the app, then `rclone config reconnect <remote>:` on the Mac (the owner signs in) |
| `colab drivemount` fails within seconds | no real terminal | open it in a Rex pane |
| The job says `waiting for Drive mount` | nobody approved this session, or the VM was replaced | open the pane for the current session |
| `[Errno 5] Input/output error` on the mount | a folder with very many files, or many small reads | pack into shards; copy to local disk first |
| Colab's ssh link drops after rclone starts | seen in both repos on 2026-12-15 and 2026-12-21; cause unproven | no rclone on Colab: use the mount or the key |
| Uploads stop, 403 on every write | the 750 GB daily limit | wait a day; `--drive-stop-on-upload-limit` makes it fail at once |
| Files land in `<repo>/<repo>/...` | the remote is already rooted at the repo folder | drop the repo name from the path |
| Copying many files crawls | the limit on new files per second | pack first |

## Duplicates

Find them: `rclone dedupe list gdrive:<path>` (it only lists).

Don't let `rclone dedupe` choose "newest" or "largest": either copy may hold data the other lacks. Every mode
but `list` also starts by merging folders with one name and deleting identical copies, without asking.

Two **folders** with one name come from parallel copies that each created the parent. Make the parent once
(`rclone mkdir`) before starting them. To mend it: compare the two by md5, then `rclone dedupe` that parent.

1. Stop both writers and any mirror job.
2. Copy both versions somewhere safe, by file id if the names collide.
3. Merge by content, then check the merged file holds everything from both.
4. Move the originals to a dated `_dupes-<date>/` folder, upload the merged file, check md5.
5. Give each writer its own folder, so it can't happen again.

## Recovering a deleted or overwritten file

- rclone sends deletions to Drive's trash by default. List it with
  `rclone lsf --drive-trashed-only gdrive:<path>`; the owner can restore from the web page.
- An overwritten file may have earlier versions in the web page's version history. Look soon: one may be
  deleted after 30 days, or once there are 100 newer ones.

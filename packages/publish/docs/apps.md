# App Deployment on Release (`src/deploy.ts`, `vibes.json` `apps`)

Apps under `apps/<name>` are tagged like packages, and their deployment target is declared in
`vibes.json` under `apps`:

```json
{
  "apps": {
    "apps/hexagonoids": {
      "host": "vercel",
      "deployMode": "git-integrated"
    },
    "apps/blog": {
      "host": "firebase",
      "deployMode": "ci-deployed",
      "deployScript": "deploy:blog"
    }
  }
}
```

## Two Deploy Modes

| Mode | Default hosts | What `vibes-publish ci` does on release |
| --- | --- | --- |
| **`git-integrated`** | `vercel`, `github-pages` | Explicit no-op (`git-integrated (<host> deploys automatically on push to main)`). In `ciMode: "auto"`, the release commit carries `[skip ci]`, so Vercel deploys the merged PR once and skips the release metadata commit (no double deploy). |
| **`ci-deployed`** | `firebase`, `cloudflare` | Runs `yarn <deployScript>` (defaulting to root `deploy:<folder>`) after packages publish and tags are pushed, on any release or `workflow_dispatch`. If the script is missing, prints an explicit no-op naming the expected script. |

Set `"host": "none"` for an app that is not deployed.

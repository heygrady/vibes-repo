import type { VibesConfig } from "@heygrady/vibes-config";
import { describe, expect, it } from "vite-plus/test";
import { defaultDeployMode, planAppDeploys } from "../src/index.ts";

function withApps(apps: VibesConfig["apps"]): VibesConfig {
  return {
    kind: "app",
    visibility: "public",
    publish: { strategy: "registry", ciMode: "auto" },
    apps,
    environments: { local: {} },
  };
}

describe("app deployment contract", () => {
  it("maps hosts to their default deploy modes", () => {
    expect(defaultDeployMode("vercel")).toBe("git-integrated");
    expect(defaultDeployMode("github-pages")).toBe("git-integrated");
    expect(defaultDeployMode("firebase")).toBe("ci-deployed");
    expect(defaultDeployMode("cloudflare")).toBe("ci-deployed");
  });

  it("plans git-integrated hosts as explicit no-ops and ci-deployed hosts against root scripts", () => {
    const config = withApps({
      "apps/hexagonoids": { host: "vercel" },
      "apps/blog": { host: "firebase" },
      "apps/tecmo": { host: "cloudflare", deployScript: "deploy:tecmo-prod" },
      "apps/missing": { host: "firebase" },
      "apps/local": { host: "none" },
    });
    const scripts = {
      "deploy:blog": "firebase deploy",
      "deploy:tecmo-prod": "wrangler deploy",
    };
    expect(planAppDeploys(config, scripts)).toEqual([
      {
        dir: "apps/hexagonoids",
        host: "vercel",
        mode: "git-integrated",
        action: "no-op",
        reason: "git-integrated (vercel deploys automatically on push to main)",
      },
      {
        dir: "apps/blog",
        host: "firebase",
        mode: "ci-deployed",
        action: "run",
        script: "deploy:blog",
        reason: "yarn deploy:blog -> firebase",
      },
      {
        dir: "apps/tecmo",
        host: "cloudflare",
        mode: "ci-deployed",
        action: "run",
        script: "deploy:tecmo-prod",
        reason: "yarn deploy:tecmo-prod -> cloudflare",
      },
      {
        dir: "apps/missing",
        host: "firebase",
        mode: "ci-deployed",
        action: "no-op",
        reason: 'no root script "deploy:missing" (add it or set apps.apps/missing.deployScript)',
      },
    ]);
  });

  it("honors explicit deployMode overrides", () => {
    const config = withApps({
      "apps/web": { host: "vercel", deployMode: "ci-deployed", deployScript: "deploy:web" },
      "apps/docs": { host: "cloudflare", deployMode: "git-integrated" },
    });
    expect(planAppDeploys(config, { "deploy:web": "vercel --prod" })).toEqual([
      {
        dir: "apps/web",
        host: "vercel",
        mode: "ci-deployed",
        action: "run",
        script: "deploy:web",
        reason: "yarn deploy:web -> vercel",
      },
      {
        dir: "apps/docs",
        host: "cloudflare",
        mode: "git-integrated",
        action: "no-op",
        reason: "git-integrated (cloudflare deploys automatically on push to main)",
      },
    ]);
  });
});

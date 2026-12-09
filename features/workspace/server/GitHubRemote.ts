import type { BranchHome } from "./GitCheckout.ts";
const EXE_GITHUB = "github.int.exe.xyz";
type GitHubHost = "github.com" | typeof EXE_GITHUB;
export function githubRemote(remote: string): { repo: string; apiHost: GitHubHost } | null {
  const proxy = remote.match(
    /^https:\/\/github\.int\.exe\.xyz\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i,
  );
  const match =
    proxy ??
    remote.match(
      /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i,
    );
  if (!match) return null;
  return { repo: match[1]!.toLowerCase(), apiHost: proxy ? EXE_GITHUB : "github.com" };
}

export interface BranchHead {
  readonly name: string;
  readonly repo: string;
}

export type BranchRemote =
  | { readonly on: "none" }
  | { readonly on: "other" }
  | { readonly on: "github"; readonly apiHost: GitHubHost; readonly head: BranchHead | null };

export function branchRemote({ upstream, url }: BranchHome): BranchRemote {
  if (!url) return { on: "none" };
  const github = githubRemote(url);
  if (!github) return { on: "other" };
  return {
    on: "github",
    apiHost: github.apiHost,
    head: upstream ? { name: upstream.name, repo: github.repo } : null,
  };
}

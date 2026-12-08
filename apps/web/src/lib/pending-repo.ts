let pendingRepoUrl = "";

export function setPendingRepo(url: string): void {
  pendingRepoUrl = url.trim();
}

export function consumePendingRepo(): string {
  const val = pendingRepoUrl;
  pendingRepoUrl = "";
  return val;
}

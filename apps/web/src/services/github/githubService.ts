export interface GitHubRepoItem {
  id: number;
  name: string;
  fullName: string;
  htmlUrl: string;
  isPrivate: boolean;
  defaultBranch: string;
  language: string | null;
  updatedAt: string;
  description: string | null;
}

export interface GitHubUser {
  login: string;
  name: string | null;
  avatarUrl: string;
  htmlUrl: string;
}

export interface GitHubConnectionPayload {
  ok?: boolean;
  connected?: boolean;
  source?: string;
  oauthConfigured?: boolean;
  user?: GitHubUser | null;
  repos?: GitHubRepoItem[];
  error?: string;
}

export async function fetchGithubConnection(
  forceRefresh = false
): Promise<GitHubConnectionPayload> {
  const res = await fetch(
    forceRefresh ? "/api/github/connection?refresh=1" : "/api/github/connection"
  );
  return (await res.json()) as GitHubConnectionPayload;
}

export async function postGithubConnectionAction(
  body: { action: "save_token"; token: string } | { action: "use_gh_cli" }
): Promise<GitHubConnectionPayload> {
  const res = await fetch("/api/github/connection", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as GitHubConnectionPayload;
  if (!res.ok || !data.ok) {
    throw new Error(data.error ?? "Failed to update GitHub connection");
  }
  return data;
}

export async function deleteGithubConnection(): Promise<void> {
  await fetch("/api/github/connection", { method: "DELETE" });
}

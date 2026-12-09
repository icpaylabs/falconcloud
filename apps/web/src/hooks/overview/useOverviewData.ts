"use client";

import useSWR from "swr";

export interface RecentDeployment {
  id: string;
  projectId: string;
  projectName: string;
  framework: string;
  branch: string;
  status: string;
  liveUrl: string | null;
  totalBytes: number;
  durationMs: number | null;
  createdAt: string;
}

const fetcher = (url: string) => fetch(url).then((r) => r.json());

export function useOverviewData() {
  const { data: depData } = useSWR<{ ok: boolean; deployments?: RecentDeployment[] }>(
    "/api/deployments",
    fetcher,
    { revalidateOnFocus: false }
  );
  const { data: projData } = useSWR<{ ok: boolean; projects?: unknown[] }>(
    "/api/projects",
    fetcher,
    { revalidateOnFocus: false }
  );
  const { data: setData } = useSWR<{ ok: boolean; runnerHealthy?: boolean }>(
    "/api/settings",
    fetcher,
    { revalidateOnFocus: false }
  );

  return {
    deployments: depData?.ok && depData.deployments ? depData.deployments : [],
    projectCount: projData?.ok && projData.projects ? projData.projects.length : 0,
    runnerHealthy: setData?.ok ? Boolean(setData.runnerHealthy) : null,
  };
}

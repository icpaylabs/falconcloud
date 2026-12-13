"use client";

import { useRef } from "react";
import { UploadGlassIcon } from "@thesvg/ui-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatBytes } from "@/lib/utils";

export interface UploadedStaticFile {
  path: string;
  contentBase64: string;
  size: number;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

interface StaticBundleDropzoneProps {
  projectName: string;
  setProjectName: (v: string) => void;
  files: UploadedStaticFile[];
  setFiles: (files: UploadedStaticFile[]) => void;
}

export function StaticBundleDropzone({
  projectName,
  setProjectName,
  files,
  setFiles,
}: StaticBundleDropzoneProps) {
  const folderInputRef = useRef<HTMLInputElement>(null);

  const handleFolderSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (selected.length === 0) return;

    const firstRel = selected[0].webkitRelativePath || selected[0].name;
    const folderName = firstRel.includes("/") ? firstRel.split("/")[0] : "";
    if (!projectName.trim() && folderName) setProjectName(folderName);

    const encoded: UploadedStaticFile[] = await Promise.all(
      selected.map(async (file) => {
        const rel = file.webkitRelativePath || file.name;
        const stripped = rel.includes("/") ? rel.split("/").slice(1).join("/") : rel;
        const buf = await file.arrayBuffer();
        return {
          path: stripped || file.name,
          contentBase64: arrayBufferToBase64(buf),
          size: file.size,
        };
      })
    );
    setFiles(encoded);
  };

  const totalSize = files.reduce((acc, f) => acc + f.size, 0);

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="static-project-name" className="text-xs text-muted-foreground">
          Project Name
        </Label>
        <Input
          id="static-project-name"
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          placeholder="my-static-site"
        />
      </div>

      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-muted/15 p-8 text-center">
        <input
          ref={folderInputRef}
          type="file"
          webkitdirectory=""
          multiple
          className="hidden"
          onChange={(e) => void handleFolderSelect(e)}
        />
        <UploadGlassIcon className="size-7 text-muted-foreground" />
        <div className="space-y-1">
          <p className="text-sm font-medium">
            {files.length > 0
              ? `${files.length} files ready (${formatBytes(totalSize)})`
              : "Select your built static folder (dist / out / build)"}
          </p>
          <p className="text-xs text-muted-foreground">
            Deploys directly to an ICP Asset Canister — no GitHub repository required.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => folderInputRef.current?.click()}
        >
          {files.length > 0 ? "Choose Another Folder" : "Choose Static Folder"}
        </Button>
      </div>
    </div>
  );
}

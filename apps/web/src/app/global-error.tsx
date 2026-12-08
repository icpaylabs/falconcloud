"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground antialiased">
        <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center shadow-lg">
          <h1 className="text-xl font-semibold">FalconCloud Application Error</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {error.message || "A critical application error occurred."}
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-4 inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Reload Application
          </button>
        </div>
      </body>
    </html>
  );
}

import { useState } from "react";

import { cn } from "@/lib/utils";

/**
 * A cover from Goodreads' image server over a plain tile of the title. The tile is always
 * there, so it also shows for a cover that failed before the page's script was running.
 * Both are decoration: the title is beside them as text. `className` sets the width.
 *
 * Give it the cover as its `key`, so one that failed is not held against the next book.
 */
export function BookCover({
  title,
  coverUrl,
  className,
}: {
  title: string;
  coverUrl: string | null;
  className: string;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative aspect-[2/3] overflow-hidden rounded-md border border-border bg-muted",
        className,
      )}
    >
      <span className="line-clamp-6 p-1.5 text-[10px] leading-tight font-medium text-muted-foreground">
        {title}
      </span>
      {coverUrl && !failed ? (
        <img
          src={coverUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full object-cover"
        />
      ) : null}
    </div>
  );
}

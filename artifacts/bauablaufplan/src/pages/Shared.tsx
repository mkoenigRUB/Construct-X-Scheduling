import type { ReactNode } from "react";

export function PageHeading({ eyebrow, title, description, action, className, hideEyebrow }: { eyebrow?: string; title: string; description?: string; action?: ReactNode; className?: string; hideEyebrow?: boolean }) {
  return <div className={["page-heading", className].filter(Boolean).join(" ")}><div>{!hideEyebrow && <div className="eyebrow">{eyebrow || "CONSTRUCT-X"}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action && <div className="heading-action">{action}</div>}</div>;
}

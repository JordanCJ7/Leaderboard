import type { EventType } from "@prisma/client";

export interface MaskableEvent {
  id: string;
  type: EventType;
  title: string;
  url: string | null;
  isPrivateRepo: boolean;
  repositoryName: string;
  repositoryFullName?: string;
}

const PRIVATE_EVENT_LABELS: Record<EventType, string> = {
  PR_MERGED: "Private Pull Request (Merged)",
  PR_OPENED: "Private Pull Request (Opened)",
  CODE_REVIEW: "Private Code Review",
  COMMIT: "Private Commit",
  ISSUE_OPENED: "Private Issue Opened",
  ISSUE_TRIAGED: "Private Issue Triaged",
};

export function maskEventForViewer<T extends MaskableEvent>(
  event: T,
  canViewPrivateRepos: boolean
): T {
  if (!event.isPrivateRepo || canViewPrivateRepos) {
    return event;
  }

  return {
    ...event,
    title: PRIVATE_EVENT_LABELS[event.type] ?? "Private Repository Contribution",
    url: null,
    repositoryName: "Private Repository (SESC Internal)",
    ...(event.repositoryFullName !== undefined
      ? { repositoryFullName: "sliitsesc/private-repo" }
      : {}),
  };
}

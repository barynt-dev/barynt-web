import type { SearchableIssue } from "@/types";

export interface IssueSwitchOption {
  identifier: string;
  title: string;
}

export interface IssueNavigationScope {
  options: readonly IssueSwitchOption[];
  select: (identifier: string) => void;
}

export function projectIssueOptions(
  issues: SearchableIssue[],
  projectId: string,
  prefix: string,
): IssueSwitchOption[] {
  return issues
    .filter((issue) => issue.project === projectId)
    .sort((a, b) => a.key - b.key)
    .map((issue) => ({
      identifier: `${prefix}-${issue.key}`,
      title: issue.title,
    }));
}

export function issueNavigation(
  scope: IssueNavigationScope,
  current: string,
  disabled: boolean,
) {
  const index = scope.options.findIndex(
    (issue) => issue.identifier === current,
  );
  const previous = index > 0 ? scope.options[index - 1] : undefined;
  const next = index >= 0 ? scope.options[index + 1] : undefined;

  return {
    current,
    previous:
      previous && !disabled
        ? () => scope.select(previous.identifier)
        : undefined,
    next: next && !disabled ? () => scope.select(next.identifier) : undefined,
    options: scope.options,
    select: scope.select,
    disabled,
  };
}

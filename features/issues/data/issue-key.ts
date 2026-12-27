/**
 * The issue a search may name by its key: `ORB-12`, `WEB2-12` or just `12`
 * (BARY-324). Prefixes are upper-case letters and digits (`basePrefix`,
 * `uniquePrefix` adds a digit on a clash), so the part before the dash may
 * hold digits too. The number is capped at nine digits so nothing exceeds
 * the column's int range.
 */
export interface IssueKeyQuery {
  key: number;
  /** Upper-case, as stored; absent for a bare number. */
  prefix?: string;
}

export function parseIssueKey(q: string): IssueKeyQuery | undefined {
  const m = q.trim().match(/^(?:([a-z0-9]+)-)?(\d{1,9})$/i);
  if (!m) return undefined;
  return m[1]
    ? { key: Number(m[2]), prefix: m[1].toUpperCase() }
    : { key: Number(m[2]) };
}

/**
 * The `where` condition for that key: with a prefix, only the issue in the
 * project that carries it — not number 12 of every project.
 */
export function issueKeyWhere(query: IssueKeyQuery): {
  key: number;
  project?: { prefix: string };
} {
  return query.prefix
    ? { key: query.key, project: { prefix: query.prefix } }
    : { key: query.key };
}

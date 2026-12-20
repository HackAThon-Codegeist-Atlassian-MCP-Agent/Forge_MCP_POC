import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';

const resolver = new Resolver();

const PAGE_SIZE = 50;
const MAX_PAGES = 20;

const mapIssue = (issue) => {
  const status = issue?.fields?.status;

  return {
    id: String(issue?.id || ''),
    key: issue?.key || '',
    summary: issue?.fields?.summary || '',
    statusName: status?.name || 'Unknown',
    statusCategoryKey: status?.statusCategory?.key || 'undefined',
  };
};

const groupByStatus = (issues) => {
  const groups = {};

  for (const issue of issues || []) {
    const statusName = issue.statusName || 'Unknown';

    if (!groups[statusName]) {
      groups[statusName] = {
        statusName,
        statusCategoryKey: issue.statusCategoryKey || 'undefined',
        count: 0,
        issues: [],
      };
    }

    groups[statusName].count += 1;
    groups[statusName].issues.push(issue);
  }

  return Object.values(groups).sort((left, right) =>
    left.statusName.localeCompare(right.statusName)
  );
};

resolver.define('getBoardIssuesByStatus', async ({ payload, context }) => {
  try {
    const boardId = String(payload?.boardId || context?.extension?.board?.id || '');

    if (!/^\d+$/.test(boardId)) {
      return { error: 'Board ID is missing from the current board context.' };
    }

    const issues = [];
    let nextPageToken;
    let pages = 0;

    do {
      const response = nextPageToken
        ? await api
            .asUser()
            .requestJira(
              route`/rest/software/1.0/board/${boardId}/issue?fields=summary,status&maxResults=${PAGE_SIZE}&nextPageToken=${nextPageToken}`
            )
        : await api
            .asUser()
            .requestJira(
              route`/rest/software/1.0/board/${boardId}/issue?fields=summary,status&maxResults=${PAGE_SIZE}`
            );

      if (!response.ok) {
        const body = await response.text();
        console.error('Board issue request failed:', response.status, body);
        return { error: `Could not load board issues (${response.status}).` };
      }

      const data = await response.json();
      issues.push(...(data.issues || []).map(mapIssue));
      nextPageToken = data.nextPageToken;
      pages += 1;
    } while (nextPageToken && pages < MAX_PAGES);

    return {
      boardId,
      total: issues.length,
      truncated: Boolean(nextPageToken),
      groups: groupByStatus(issues),
      issues,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error loading board issues';
    console.error('getBoardIssuesByStatus failed:', message);
    return { error: message };
  }
});

export const handler = resolver.getDefinitions();

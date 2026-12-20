import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';

const resolver = new Resolver();

const PAGE_SIZE = 50;
const MAX_PAGES = 20;
const GRAPH_PAGE_SIZE = 25;
const MAX_GRAPH_PAGES = 8;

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

// Convert a Teamwork Graph JiraWorkItem into the shape the board-action UI already uses.
const mapGraphWorkItem = (node) => {
  const status = node?.status;

  return {
    id: String(node?.id || ''),
    key: node?.key || '',
    summary: node?.summary || '',
    webUrl: node?.webUrl || '',
    assigneeName: node?.assignee?.name || 'Unassigned',
    statusName: status?.name || 'Unknown',
    statusCategoryKey: status?.statusCategory?.key || 'undefined',
  };
};

const extractWorkItems = (connection) =>
  (connection?.edges || [])
    .map((edge) => edge?.node)
    .filter((node) => node?.id)
    .map(mapGraphWorkItem);

// Shared Teamwork Graph caller. Forge posts this GraphQL document as the current user.
const queryTeamworkGraph = async (query, variables) => {
  const response = await api.asUser().requestTeamworkGraph(query, variables);
  const payload = await response.json();

  if (!response.ok || payload?.errors?.length) {
    const message = payload?.errors?.[0]?.message || 'Teamwork Graph query failed.';
    console.error('Teamwork Graph query failed:', response.status, payload);
    return { error: message };
  }

  return { data: payload?.data || {} };
};

// Curated queries cap `first` at 25, so this helper walks pageInfo until the graph is exhausted.
const paginateCuratedQuery = async ({ query, fieldName, variables }) => {
  const issues = [];
  let after;
  let pages = 0;
  let hasNextPage = false;

  do {
    const result = await queryTeamworkGraph(query, {
      ...variables,
      first: GRAPH_PAGE_SIZE,
      after: after || null,
    });

    if (result.error) {
      return result;
    }

    const connection = result.data?.[fieldName];
    issues.push(...extractWorkItems(connection));
    hasNextPage = Boolean(connection?.pageInfo?.hasNextPage);
    after = connection?.pageInfo?.endCursor;
    pages += 1;
  } while (hasNextPage && after && pages < MAX_GRAPH_PAGES);

  return {
    issues,
    truncated: Boolean(hasNextPage),
  };
};

const SPACE_WORK_ITEMS_QUERY = `
  query MCPFirstTest_spaceWorkItems($spaceAri: ID!, $first: Int!, $after: String) {
    jiraSpaceWorkItems(spaceAri: $spaceAri, first: $first, after: $after) {
      edges {
        node {
          ... on JiraWorkItem {
            id
            key
            summary
            webUrl
            assignee {
              name
            }
            status {
              name
              statusCategory {
                key
              }
            }
          }
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

const USER_WORK_ITEMS_QUERY = `
  query MCPFirstTest_userWorkItems($userId: ID!, $first: Int!, $after: String) {
    atlassianUserWorkItems(userId: $userId, first: $first, after: $after, since: "P90D") {
      edges {
        node {
          ... on JiraWorkItem {
            id
            key
            summary
            webUrl
            assignee {
              name
            }
            status {
              name
              statusCategory {
                key
              }
            }
          }
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

const WORK_ITEM_HIERARCHY_QUERY = `
  query MCPFirstTest_workItemHierarchy($id: ID!, $first: Int!, $after: String) {
    jiraWorkItemHierarchy(id: $id, first: $first, after: $after) {
      edges {
        node {
          ... on JiraWorkItem {
            id
            key
            summary
            webUrl
            assignee {
              name
            }
            status {
              name
              statusCategory {
                key
              }
            }
          }
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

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

// Connectivity check for the Teamwork Graph API.
// The built-in echo query returns the same string that was sent, so a
// successful response proves this app can call TWG as the current user.
resolver.define('echoTeamworkGraph', async () => {
  try {
    // Teamwork Graph requires an operation name shaped as company_operation.
    const response = await api.asUser().requestTeamworkGraph(`
      query MCPFirstTest_echo {
        echo(myString: "Hello World!")
      }
    `);

    const payload = await response.json();

    if (!response.ok || payload?.errors?.length) {
      const message = payload?.errors?.[0]?.message || 'Teamwork Graph echo query failed.';
      console.error('Teamwork Graph echo failed:', response.status, payload);
      return { error: message };
    }

    const echo = payload?.data?.echo || '';

    if (echo !== 'Hello World!') {
      console.error('Teamwork Graph echo returned an unexpected value:', payload);
      return { error: 'Teamwork Graph echo query returned an unexpected value.' };
    }

    return { echo };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown Teamwork Graph error';
    console.error('echoTeamworkGraph failed:', message);
    return { error: message };
  }
});

// Consume path: load every work item in the current Jira space from Teamwork Graph,
// then group those graph objects by status for the board-action modal.
resolver.define('getSpaceWorkItemsFromGraph', async ({ payload, context }) => {
  try {
    const cloudId = String(context?.cloudId || '');
    const projectId = String(payload?.projectId || context?.extension?.project?.id || '');
    const projectKey = String(payload?.projectKey || context?.extension?.project?.key || '');

    if (!cloudId) {
      return { error: 'Cloud ID is missing from the Forge context.' };
    }

    if (!/^\d+$/.test(projectId)) {
      return { error: 'Project ID is missing from the current board context.' };
    }

    // Jira space ARIs keep the historic "project" resource name.
    const spaceAri = `ari:cloud:jira:${cloudId}:project/${projectId}`;
    const result = await paginateCuratedQuery({
      query: SPACE_WORK_ITEMS_QUERY,
      fieldName: 'jiraSpaceWorkItems',
      variables: { spaceAri },
    });

    if (result.error) {
      return result;
    }

    return {
      source: 'teamwork-graph',
      spaceAri,
      projectId,
      projectKey,
      total: result.issues.length,
      truncated: result.truncated,
      groups: groupByStatus(result.issues),
      issues: result.issues,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown Teamwork Graph error';
    console.error('getSpaceWorkItemsFromGraph failed:', message);
    return { error: message };
  }
});

// Consume path: load Jira work items related to the current user in the last 90 days.
resolver.define('getMyWorkItemsFromGraph', async ({ context }) => {
  try {
    const accountId = String(context?.accountId || '');

    if (!accountId) {
      return { error: 'Account ID is missing from the Forge context.' };
    }

    const userAri = `ari:cloud:identity::user/${accountId}`;
    const result = await paginateCuratedQuery({
      query: USER_WORK_ITEMS_QUERY,
      fieldName: 'atlassianUserWorkItems',
      variables: { userId: userAri },
    });

    if (result.error) {
      return result;
    }

    return {
      source: 'teamwork-graph',
      userAri,
      total: result.issues.length,
      truncated: result.truncated,
      issues: result.issues,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown Teamwork Graph error';
    console.error('getMyWorkItemsFromGraph failed:', message);
    return { error: message };
  }
});

// Consume path: traverse parent, child, blocking, and linked work items for one graph node.
resolver.define('getRelatedWorkItemsFromGraph', async ({ payload }) => {
  try {
    const workItemId = String(payload?.workItemId || '');

    if (!workItemId.startsWith('ari:cloud:jira:') || !workItemId.includes(':issue/')) {
      return { error: 'A Jira work item ARI is required to load related graph work.' };
    }

    const result = await paginateCuratedQuery({
      query: WORK_ITEM_HIERARCHY_QUERY,
      fieldName: 'jiraWorkItemHierarchy',
      variables: { id: workItemId },
    });

    if (result.error) {
      return result;
    }

    return {
      source: 'teamwork-graph',
      workItemId,
      total: result.issues.length,
      truncated: result.truncated,
      issues: result.issues,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown Teamwork Graph error';
    console.error('getRelatedWorkItemsFromGraph failed:', message);
    return { error: message };
  }
});

export const handler = resolver.getDefinitions();

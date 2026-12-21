import {
  closeWorkItem,
  createWorkItem,
  getIngestedWorkItems,
  getSpaceWorkItemsFromGraph,
} from './resolvers/jira-board-action';

// This single-site POC is installed on ssahq-geeks and the TES project.
// MCP tools have no Jira board context, so these defaults keep the tools usable
// when an agent omits the project identifiers.
const DEFAULT_SITE_URL = 'https://ssahq-geeks.atlassian.net';
const DEFAULT_PROJECT_KEY = 'TES';
const DEFAULT_PROJECT_ID = '10033';

// Read the Atlassian cloud ID from the action payload or the Forge install ARI.
const readCloudId = (payload, context) => {
  const payloadCloudId = String(payload?.context?.cloudId || '');

  if (payloadCloudId) {
    return payloadCloudId;
  }

  const installContext = String(context?.installContext || '');
  const siteMatch = installContext.match(/site\/([0-9a-f-]+)/i);

  return siteMatch?.[1] || '';
};

// Prefer a Jira URL from the action context, then fall back to the known site.
const readSiteUrl = (payload) => {
  const jiraUrl = String(payload?.context?.jira?.url || '');

  try {
    return jiraUrl ? new URL(jiraUrl).origin : DEFAULT_SITE_URL;
  } catch (error) {
    return DEFAULT_SITE_URL;
  }
};

const readProjectKey = (payload) =>
  String(payload?.projectKey || payload?.context?.jira?.projectKey || DEFAULT_PROJECT_KEY).trim();

const readProjectId = (payload) =>
  String(payload?.projectId || payload?.context?.jira?.projectId || DEFAULT_PROJECT_ID).trim();

// MCP tool: list Demo Tracker items that were ingested into Teamwork Graph.
export const listIngestedWork = async (payload) => {
  const result = await getIngestedWorkItems();
  const statusFilter = String(payload?.statusFilter || '').trim().toLowerCase();

  if (result?.error || !statusFilter) {
    return result;
  }

  const issues = (result.issues || []).filter(
    (issue) => String(issue.statusName || '').toLowerCase() === statusFilter
  );

  return {
    ...result,
    total: issues.length,
    issues,
  };
};

// MCP tool: create a story, task, or feature after Demo Tracker is connected.
export const createWork = async (payload, context) =>
  createWorkItem({
    payload: {
      summary: payload?.summary,
      description: payload?.description,
      level: payload?.level,
      projectKey: readProjectKey(payload),
      location: readSiteUrl(payload),
    },
    context: {
      ...context,
      extension: {
        project: {
          key: readProjectKey(payload),
        },
        location: readSiteUrl(payload),
      },
    },
  });

// MCP tool: close a Demo Tracker item and its mapped TES issue when one exists.
export const closeWork = async (payload) =>
  closeWorkItem({
    payload: {
      externalId: payload?.externalId,
    },
  });

// MCP tool: list TES work items from Teamwork Graph.
export const listSpaceWork = async (payload, context) =>
  getSpaceWorkItemsFromGraph({
    payload: {
      projectId: readProjectId(payload),
      projectKey: readProjectKey(payload),
    },
    context: {
      ...context,
      cloudId: readCloudId(payload, context),
      extension: {
        project: {
          id: readProjectId(payload),
          key: readProjectKey(payload),
        },
      },
    },
  });

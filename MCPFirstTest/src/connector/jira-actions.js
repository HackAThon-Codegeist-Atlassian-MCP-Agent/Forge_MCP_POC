import api, { route } from '@forge/api';
import { WORK_ITEM_LEVELS } from './demo-tracker';

const toAdf = (text) => ({
  type: 'doc',
  version: 1,
  content: [
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: text || ' ',
        },
      ],
    },
  ],
});

const readJiraError = async (response, fallback) => {
  try {
    const payload = await response.json();
    const fieldError = payload?.errors && Object.values(payload.errors)[0];
    return payload?.errorMessages?.[0] || fieldError || fallback;
  } catch (error) {
    return fallback;
  }
};

// Create the matching TES issue as the signed-in user after the graph write succeeds.
export const createJiraWorkItem = async ({ projectKey, summary, description, level }) => {
  const levelConfig = WORK_ITEM_LEVELS[level];

  if (!projectKey) {
    return { error: 'Project key is required to create work.' };
  }

  if (!levelConfig) {
    return { error: 'Choose story, task, or feature before creating work.' };
  }

  const response = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fields: {
        project: { key: projectKey },
        summary,
        issuetype: { name: levelConfig.issueTypeName },
        description: toAdf(description || summary),
      },
    }),
  });

  if (!response.ok) {
    const message = await readJiraError(
      response,
      `Could not create the Jira ${levelConfig.label.toLowerCase()} (${response.status}).`
    );
    console.error('createJiraWorkItem failed:', response.status, message);
    return { error: message };
  }

  const created = await response.json();

  return {
    id: created.id,
    key: created.key,
  };
};

const findDoneTransition = (transitions) =>
  (transitions || []).find((transition) => {
    const statusName = String(transition?.to?.name || '').toLowerCase();
    const categoryKey = String(transition?.to?.statusCategory?.key || '').toLowerCase();
    return categoryKey === 'done' || statusName === 'done';
  });

// Close a mapped Jira issue by taking the first available Done transition.
export const closeJiraWorkItem = async (issueKey) => {
  if (!issueKey) {
    return { skipped: true };
  }

  const transitionsResponse = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${issueKey}/transitions`);

  if (!transitionsResponse.ok) {
    const message = await readJiraError(
      transitionsResponse,
      `Could not load transitions for ${issueKey} (${transitionsResponse.status}).`
    );
    console.error('closeJiraWorkItem transitions failed:', transitionsResponse.status, message);
    return { error: message };
  }

  const transitionsPayload = await transitionsResponse.json();
  const doneTransition = findDoneTransition(transitionsPayload?.transitions);

  if (!doneTransition?.id) {
    return { error: `No Done transition is available for ${issueKey}.` };
  }

  const closeResponse = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/transitions`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      transition: { id: doneTransition.id },
    }),
  });

  if (!closeResponse.ok) {
    const message = await readJiraError(
      closeResponse,
      `Could not close ${issueKey} (${closeResponse.status}).`
    );
    console.error('closeJiraWorkItem failed:', closeResponse.status, message);
    return { error: message };
  }

  return { key: issueKey, closed: true };
};

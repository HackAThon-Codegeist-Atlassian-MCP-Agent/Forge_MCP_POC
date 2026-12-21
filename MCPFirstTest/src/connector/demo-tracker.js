import { graph } from '@forge/teamwork-graph';
import { kvs } from '@forge/kvs';

export const DEMO_TRACKER_OBJECT_TYPE = 'atlassian:work-item';
export const CONNECTION_ID_KEY = 'demo-tracker:connectionId';
export const LAST_INGEST_KEY = 'demo-tracker:lastIngest';
export const USER_ITEMS_KEY = 'demo-tracker:userItems';
export const NEXT_USER_ITEM_KEY = 'demo-tracker:nextUserItem';

// Sample source data for the hackathon connector. These records stand in for an
// external tracker so the app can ingest work items without calling a third-party API.
export const DEMO_TRACKER_ITEMS = [
  {
    id: 'DEMO-1',
    displayName: 'Implement graph connector',
    description: 'Ingest demo tracker work items into Teamwork Graph.',
    status: 'In Progress',
    subtype: 'TASK',
    url: 'https://example.com/demo-tracker/DEMO-1',
  },
  {
    id: 'DEMO-2',
    displayName: 'Review ingested work items',
    description: 'Confirm the board action can read connector data back from the graph.',
    status: 'To Do',
    subtype: 'STORY',
    url: 'https://example.com/demo-tracker/DEMO-2',
  },
  {
    id: 'DEMO-3',
    displayName: 'Document Teamwork Graph demo',
    description: 'Capture the consume and ingest paths for the hackathon walkthrough.',
    status: 'Done',
    subtype: 'TASK',
    url: 'https://example.com/demo-tracker/DEMO-3',
  },
];

// Board-action levels map onto Teamwork Graph subtypes and TES issue types.
export const WORK_ITEM_LEVELS = {
  story: { subtype: 'STORY', issueTypeName: 'Story', label: 'Story' },
  task: { subtype: 'TASK', issueTypeName: 'Task', label: 'Task' },
  feature: { subtype: 'EPIC', issueTypeName: 'Epic', label: 'Feature' },
};

// Map one demo tracker record onto the Teamwork Graph work-item schema.
export const toWorkItemObject = (item, updateSequenceNumber) => {
  const timestamp = new Date().toISOString();

  return {
    schemaVersion: '2.0',
    id: item.id,
    updateSequenceNumber,
    displayName: item.displayName,
    description: item.description,
    url: item.url,
    createdAt: timestamp,
    lastUpdatedAt: timestamp,
    // Demo data is site-public, so every user in this Atlassian workspace can see it.
    permissions: [
      {
        accessControls: [
          {
            principals: [{ type: 'ATLASSIAN_WORKSPACE' }],
          },
        ],
      },
    ],
    'atlassian:work-item': {
      status: item.status,
      subtype: item.subtype,
      workItemProject: {
        id: 'demo-tracker',
        name: 'Demo Tracker',
      },
    },
  };
};

export const ingestItems = async (connectionId, items) => {
  const updateSequenceNumber = Date.now();
  const objects = (items || []).map((item) => toWorkItemObject(item, updateSequenceNumber));

  if (!objects.length) {
    return {
      success: true,
      acceptedCount: 0,
      rejectedCount: 0,
    };
  }

  const response = await graph.setObjects({
    connectionId,
    objects,
  });

  const rejected = response?.results?.rejected || [];
  const accepted = response?.results?.accepted || [];

  // A bulk ingest can succeed overall and still reject individual objects.
  if (!response?.success || rejected.length > 0) {
    console.error('[connector] setObjects failed', {
      connectionId,
      acceptedCount: accepted.length,
      rejectedCount: rejected.length,
      rejected,
      error: response?.error,
    });

    return {
      success: false,
      acceptedCount: accepted.length,
      rejectedCount: rejected.length,
      error: response?.error || 'Teamwork Graph rejected one or more demo tracker work items.',
    };
  }

  console.log(`[connector] Batch 1: ${accepted.length || objects.length} accepted, 0 rejected`);

  return {
    success: true,
    acceptedCount: accepted.length || objects.length,
    rejectedCount: 0,
  };
};

export const getUserItems = async () => {
  const items = await kvs.get(USER_ITEMS_KEY);
  return Array.isArray(items) ? items : [];
};

export const saveUserItems = async (items) => {
  await kvs.set(USER_ITEMS_KEY, items || []);
};

export const allocateUserItemId = async () => {
  const nextNumber = Number((await kvs.get(NEXT_USER_ITEM_KEY)) || 4);
  await kvs.set(NEXT_USER_ITEM_KEY, nextNumber + 1);
  return `DEMO-${nextNumber}`;
};

export const clearUserItemState = async () => {
  await kvs.delete(USER_ITEMS_KEY);
  await kvs.delete(NEXT_USER_ITEM_KEY);
};

// Re-ingest the seed records plus any items the user created after Connect.
export const ingestDemoTrackerItems = async (connectionId) => {
  const userItems = await getUserItems();
  return ingestItems(connectionId, [...DEMO_TRACKER_ITEMS, ...userItems]);
};

export const getDemoTrackerItem = async (connectionId, externalId) => {
  const response = await graph.getObjectByExternalId({
    connectionId,
    objectType: DEMO_TRACKER_OBJECT_TYPE,
    externalId,
  });

  if (!response?.success || !response.object) {
    return null;
  }

  const workItem =
    response.object['atlassian:work-item'] ||
    response.object.properties?.['atlassian:work-item'] ||
    {};
  const statusName =
    workItem.status ||
    response.object.status ||
    response.object.properties?.status ||
    'Unknown';

  return {
    id: response.object.id || externalId,
    key: externalId,
    summary: response.object.displayName || response.object.name || '',
    description: response.object.description || '',
    statusName,
    subtype: workItem.subtype || response.object.subtype || '',
    url: response.object.url || '',
  };
};

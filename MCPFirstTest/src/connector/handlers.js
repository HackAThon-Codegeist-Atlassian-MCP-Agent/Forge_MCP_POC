import { kvs } from '@forge/kvs';
import {
  CONNECTION_ID_KEY,
  LAST_INGEST_KEY,
  clearUserItemState,
  ingestDemoTrackerItems,
} from './demo-tracker';

// Forge passes the connector request as the first argument, not under event.payload.
export const onConnectionChangeHandler = async (request) => {
  const action = request?.action;
  const connectionId = request?.connectionId;

  if (!connectionId) {
    console.error('[connector] onConnectionChange missing connectionId', request);
    return { success: false, message: 'connectionId is required.' };
  }

  try {
    if (action === 'DELETED') {
      // Atlassian removes the ingested graph objects. This app only clears local state.
      await kvs.delete(CONNECTION_ID_KEY);
      await kvs.delete(LAST_INGEST_KEY);
      await clearUserItemState();
      console.log('[connector] Connection deleted; local connector state cleared.');
      return { success: true };
    }

    await kvs.set(CONNECTION_ID_KEY, connectionId);
    const ingestResult = await ingestDemoTrackerItems(connectionId);
    await kvs.set(LAST_INGEST_KEY, {
      connectionId,
      action,
      ingestedAt: new Date().toISOString(),
      ...ingestResult,
    });

    if (!ingestResult.success) {
      return {
        success: false,
        message: ingestResult.error,
      };
    }

    console.log(`[connector] Fetched ${ingestResult.acceptedCount} items`);
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown connector error';
    console.error('[connector] onConnectionChange failed:', message);
    return { success: false, message };
  }
};

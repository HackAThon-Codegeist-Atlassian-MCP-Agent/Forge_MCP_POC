import React, { useEffect, useMemo, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Button,
  DynamicTable,
  EmptyState,
  Form,
  FormFooter,
  FormHeader,
  Heading,
  Inline,
  Label,
  Link,
  LoadingButton,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  Textfield,
  useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const ALL_STATUSES = 'all';

const WORK_LEVEL_OPTIONS = [
  { label: 'Story', value: 'story' },
  { label: 'Task', value: 'task' },
  { label: 'Feature', value: 'feature' },
];

const statusAppearance = (statusCategoryKey) => {
  if (statusCategoryKey === 'done') {
    return 'success';
  }

  if (statusCategoryKey === 'indeterminate') {
    return 'inprogress';
  }

  return 'default';
};

const issueKeyCell = (issue) => {
  if (issue.webUrl) {
    return (
      <Link href={issue.webUrl} openNewTab>
        {issue.key || issue.id}
      </Link>
    );
  }

  return issue.key || issue.id;
};

const boardIssueRows = (issues) =>
  (issues || []).map((issue) => ({
    key: issue.id || issue.key,
    cells: [
      { key: `${issue.key}-key`, content: issue.key },
      { key: `${issue.key}-summary`, content: issue.summary },
      {
        key: `${issue.key}-status`,
        content: (
          <Lozenge appearance={statusAppearance(issue.statusCategoryKey)}>{issue.statusName}</Lozenge>
        ),
      },
    ],
  }));

const graphWorkItemRows = (issues) =>
  (issues || []).map((issue) => ({
    key: issue.id || issue.key,
    cells: [
      { key: `${issue.id}-key`, content: issueKeyCell(issue) },
      { key: `${issue.id}-summary`, content: issue.summary },
      { key: `${issue.id}-assignee`, content: issue.assigneeName || 'Unassigned' },
      {
        key: `${issue.id}-status`,
        content: (
          <Lozenge appearance={statusAppearance(issue.statusCategoryKey)}>{issue.statusName}</Lozenge>
        ),
      },
    ],
  }));

const statusSummaryRows = (groups) =>
  (groups || []).map((group) => ({
    key: group.statusName,
    cells: [
      {
        key: group.statusName,
        content: (
          <Lozenge appearance={statusAppearance(group.statusCategoryKey)}>{group.statusName}</Lozenge>
        ),
      },
      {
        key: `${group.statusName}-count`,
        content: <Badge max={false}>{group.count}</Badge>,
      },
    ],
  }));

const statusFilterOptions = (groups) => [
  { label: 'All statuses', value: ALL_STATUSES },
  ...(groups || []).map((group) => ({
    label: `${group.statusName} (${group.count})`,
    value: group.statusName,
  })),
];

const filterIssuesByStatus = (issues, selectedStatus) => {
  if (selectedStatus === ALL_STATUSES) {
    return issues || [];
  }

  return (issues || []).filter((issue) => issue.statusName === selectedStatus);
};

const App = () => {
  const context = useProductContext();
  const boardId = context?.extension?.board?.id;
  const projectId = context?.extension?.project?.id;
  const projectKey = context?.extension?.project?.key;
  const [loading, setLoading] = useState(true);
  const [boardData, setBoardData] = useState(null);
  const [boardError, setBoardError] = useState('');
  const [echo, setEcho] = useState('');
  const [echoError, setEchoError] = useState('');
  const [spaceData, setSpaceData] = useState(null);
  const [spaceError, setSpaceError] = useState('');
  const [myWork, setMyWork] = useState(null);
  const [myWorkError, setMyWorkError] = useState('');
  const [boardStatus, setBoardStatus] = useState(ALL_STATUSES);
  const [graphStatus, setGraphStatus] = useState(ALL_STATUSES);
  const [selectedWorkItemId, setSelectedWorkItemId] = useState('');
  const [relatedWork, setRelatedWork] = useState(null);
  const [relatedError, setRelatedError] = useState('');
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [ingestedWork, setIngestedWork] = useState(null);
  const [ingestedError, setIngestedError] = useState('');
  const [workLevel, setWorkLevel] = useState('story');
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [creatingWork, setCreatingWork] = useState(false);
  const [closingItemId, setClosingItemId] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!context) {
      return;
    }

    const loadBoardAction = async () => {
      setLoading(true);
      setBoardError('');
      setEcho('');
      setEchoError('');
      setSpaceError('');
      setMyWorkError('');
      setBoardData(null);
      setSpaceData(null);
      setMyWork(null);
      setRelatedWork(null);
      setRelatedError('');
      setSelectedWorkItemId('');
      setBoardStatus(ALL_STATUSES);
      setGraphStatus(ALL_STATUSES);
      setIngestedWork(null);
      setIngestedError('');
      setActionMessage('');
      setActionError('');

      try {
        // Load the original Jira board call, Teamwork Graph queries, and ingested
        // connector work together so the user can switch tabs without waiting.
        const [boardResult, echoResult, spaceResult, myWorkResult, ingestedResult] =
          await Promise.all([
            invoke('getBoardIssuesByStatus', { boardId }),
            invoke('echoTeamworkGraph'),
            invoke('getSpaceWorkItemsFromGraph', { projectId, projectKey }),
            invoke('getMyWorkItemsFromGraph'),
            invoke('getIngestedWorkItems'),
          ]);

        if (echoResult?.error) {
          setEchoError(echoResult.error);
        } else {
          setEcho(echoResult?.echo || '');
        }

        if (boardResult?.error) {
          setBoardError(boardResult.error);
        } else {
          setBoardData(boardResult);
        }

        if (spaceResult?.error) {
          setSpaceError(spaceResult.error);
        } else {
          setSpaceData(spaceResult);
        }

        if (myWorkResult?.error) {
          setMyWorkError(myWorkResult.error);
        } else {
          setMyWork(myWorkResult);
        }

        if (ingestedResult?.error) {
          setIngestedError(ingestedResult.error);
        } else {
          setIngestedWork(ingestedResult);
        }
      } catch (invokeError) {
        const message =
          invokeError instanceof Error ? invokeError.message : 'Failed to load issues by status.';
        console.error('Failed to load issues by status:', invokeError);
        setBoardError(message);
        setSpaceError(message);
      } finally {
        setLoading(false);
      }
    };

    loadBoardAction();
  }, [boardId, context, projectId, projectKey]);

  useEffect(() => {
    if (!selectedWorkItemId) {
      setRelatedWork(null);
      setRelatedError('');
      return;
    }

    const loadRelatedWork = async () => {
      setRelatedLoading(true);
      setRelatedError('');
      setRelatedWork(null);

      try {
        const result = await invoke('getRelatedWorkItemsFromGraph', {
          workItemId: selectedWorkItemId,
        });

        if (result?.error) {
          setRelatedError(result.error);
          return;
        }

        setRelatedWork(result);
      } catch (invokeError) {
        const message =
          invokeError instanceof Error
            ? invokeError.message
            : 'Failed to load related Teamwork Graph work.';
        console.error('Failed to load related Teamwork Graph work:', invokeError);
        setRelatedError(message);
      } finally {
        setRelatedLoading(false);
      }
    };

    loadRelatedWork();
  }, [selectedWorkItemId]);

  const boardGroups = boardData?.groups || [];
  const boardIssues = boardData?.issues || [];
  const graphGroups = spaceData?.groups || [];
  const graphIssues = spaceData?.issues || [];

  const boardStatusOptions = useMemo(() => statusFilterOptions(boardGroups), [boardGroups]);
  const graphStatusOptions = useMemo(() => statusFilterOptions(graphGroups), [graphGroups]);
  const visibleBoardIssues = useMemo(
    () => filterIssuesByStatus(boardIssues, boardStatus),
    [boardIssues, boardStatus]
  );
  const visibleGraphIssues = useMemo(
    () => filterIssuesByStatus(graphIssues, graphStatus),
    [graphIssues, graphStatus]
  );
  const relatedOptions = useMemo(
    () =>
      graphIssues.map((issue) => ({
        label: `${issue.key} ${issue.summary}`.trim(),
        value: issue.id,
      })),
    [graphIssues]
  );

  const refreshIngestedWork = async () => {
    const ingestedResult = await invoke('getIngestedWorkItems');

    if (ingestedResult?.error) {
      setIngestedError(ingestedResult.error);
      return;
    }

    setIngestedError('');
    setIngestedWork(ingestedResult);
  };

  const onCreateWork = async () => {
    setCreatingWork(true);
    setActionError('');
    setActionMessage('');

    try {
      const result = await invoke('createWorkItem', {
        summary: String(summary || '').trim(),
        description: String(description || '').trim(),
        level: workLevel,
        projectKey,
        location: context?.extension?.location || '',
      });

      if (result?.error) {
        setActionError(result.error);
        await refreshIngestedWork();
        return;
      }

      setSummary('');
      setDescription('');
      setActionMessage(
        `Created ${result?.item?.id || 'work item'}${
          result?.item?.jiraKey ? ` and ${result.item.jiraKey}` : ''
        }.`
      );
      await refreshIngestedWork();
    } catch (invokeError) {
      const message =
        invokeError instanceof Error ? invokeError.message : 'Failed to create the work item.';
      console.error('Failed to create the work item:', invokeError);
      setActionError(message);
    } finally {
      setCreatingWork(false);
    }
  };

  const onCloseWork = async (externalId) => {
    setClosingItemId(externalId);
    setActionError('');
    setActionMessage('');

    try {
      const result = await invoke('closeWorkItem', { externalId });

      if (result?.error) {
        setActionError(result.error);
        await refreshIngestedWork();
        return;
      }

      setActionMessage(
        `Closed ${externalId}${result?.jiraKey ? ` and ${result.jiraKey}` : ''}.`
      );
      await refreshIngestedWork();
    } catch (invokeError) {
      const message =
        invokeError instanceof Error ? invokeError.message : 'Failed to close the work item.';
      console.error('Failed to close the work item:', invokeError);
      setActionError(message);
    } finally {
      setClosingItemId('');
    }
  };

  const echoMessage = echoError ? (
    <SectionMessage appearance="error" title="Teamwork Graph echo failed">
      <Text>{echoError}</Text>
    </SectionMessage>
  ) : echo ? (
    <SectionMessage appearance="success" title="Teamwork Graph connected">
      <Text>Echo query returned: {echo}</Text>
    </SectionMessage>
  ) : null;

  if (!context || loading) {
    return <Spinner label="Loading issues by status" size="medium" />;
  }

  return (
    <Stack space="space.200">
      <Heading as="h2" size="medium">
        Issues by status
      </Heading>
      <Text>Choose the original Jira board call, Teamwork Graph queries, or ingested connector work.</Text>
      <Tabs id="issues-by-status-source">
        <TabList>
          <Tab>Jira board</Tab>
          <Tab>Teamwork Graph</Tab>
          <Tab>Ingested work</Tab>
        </TabList>
        <TabPanel>
          <Stack space="space.200">
            {echoMessage}
            {boardError ? (
              <SectionMessage appearance="error" title="Unable to load issues">
                <Text>{boardError}</Text>
              </SectionMessage>
            ) : null}
            {!boardError && !boardIssues.length ? (
              <EmptyState
                header="No issues on this board"
                description="This board has no issues that you can view."
              />
            ) : null}
            {!boardError && boardIssues.length ? (
              <>
                <Text>
                  {boardData.total} issue{boardData.total === 1 ? '' : 's'} on this board, grouped by
                  status from the Jira board API.
                </Text>
                {boardData.truncated ? (
                  <SectionMessage appearance="warning" title="Partial results">
                    <Text>Only the first {boardData.total} issues were loaded.</Text>
                  </SectionMessage>
                ) : null}
                <DynamicTable
                  label="Issue counts by status"
                  head={{
                    cells: [
                      { key: 'status', content: 'Status', isSortable: true },
                      { key: 'count', content: 'Count', isSortable: true },
                    ],
                  }}
                  rows={statusSummaryRows(boardGroups)}
                />
                <Stack space="space.100">
                  <Label labelFor="board-status-filter">Filter issues</Label>
                  <Select
                    id="board-status-filter"
                    options={boardStatusOptions}
                    value={
                      boardStatusOptions.find((option) => option.value === boardStatus) ||
                      boardStatusOptions[0]
                    }
                    onChange={(option) => setBoardStatus(option?.value || ALL_STATUSES)}
                  />
                </Stack>
                <DynamicTable
                  label="Board issues"
                  rowsPerPage={10}
                  defaultSortKey="status"
                  head={{
                    cells: [
                      { key: 'key', content: 'Key', isSortable: true, width: 15 },
                      { key: 'summary', content: 'Summary', isSortable: true },
                      { key: 'status', content: 'Status', isSortable: true, width: 20 },
                    ],
                  }}
                  rows={boardIssueRows(visibleBoardIssues)}
                  emptyView="No issues match this status."
                />
                <Inline space="space.100">
                  {boardGroups.map((group) => (
                    <Inline key={group.statusName} space="space.050">
                      <Lozenge appearance={statusAppearance(group.statusCategoryKey)}>
                        {group.statusName}
                      </Lozenge>
                      <Badge max={false}>{group.count}</Badge>
                    </Inline>
                  ))}
                </Inline>
              </>
            ) : null}
          </Stack>
        </TabPanel>
        <TabPanel>
          <Stack space="space.200">
            {spaceError ? (
              <SectionMessage appearance="error" title="Unable to load Teamwork Graph work">
                <Text>{spaceError}</Text>
              </SectionMessage>
            ) : (
              <SectionMessage appearance="success" title="Teamwork Graph data loaded">
                <Text>
                  Loaded {spaceData?.total || 0} work item{spaceData?.total === 1 ? '' : 's'} from
                  the {projectKey || 'current'} Jira space through the Teamwork Graph API.
                </Text>
              </SectionMessage>
            )}
            <Tabs id="teamwork-graph-work">
              <TabList>
                <Tab>Space work</Tab>
                <Tab>My work</Tab>
                <Tab>Related work</Tab>
              </TabList>
              <TabPanel>
                <Stack space="space.200">
                  <Heading as="h3" size="small">
                    Space work by status
                  </Heading>
                  <Text>
                    These work items come from Teamwork Graph for this Jira space, grouped by status.
                  </Text>
                  {spaceData?.truncated ? (
                    <SectionMessage appearance="warning" title="Partial results">
                      <Text>Only the first {spaceData.total} graph work items were loaded.</Text>
                    </SectionMessage>
                  ) : null}
                  {!spaceError && !graphIssues.length ? (
                    <EmptyState
                      header="No graph work items"
                      description="Teamwork Graph returned no work items for this Jira space."
                    />
                  ) : null}
                  {!spaceError && graphIssues.length ? (
                    <>
                      <DynamicTable
                        label="Graph work item counts by status"
                        head={{
                          cells: [
                            { key: 'status', content: 'Status', isSortable: true },
                            { key: 'count', content: 'Count', isSortable: true },
                          ],
                        }}
                        rows={statusSummaryRows(graphGroups)}
                      />
                      <Stack space="space.100">
                        <Label labelFor="graph-status-filter">Filter work items</Label>
                        <Select
                          id="graph-status-filter"
                          options={graphStatusOptions}
                          value={
                            graphStatusOptions.find((option) => option.value === graphStatus) ||
                            graphStatusOptions[0]
                          }
                          onChange={(option) => setGraphStatus(option?.value || ALL_STATUSES)}
                        />
                      </Stack>
                      <DynamicTable
                        label="Space work items"
                        rowsPerPage={10}
                        defaultSortKey="status"
                        head={{
                          cells: [
                            { key: 'key', content: 'Key', isSortable: true, width: 15 },
                            { key: 'summary', content: 'Summary', isSortable: true },
                            { key: 'assignee', content: 'Assignee', isSortable: true, width: 20 },
                            { key: 'status', content: 'Status', isSortable: true, width: 20 },
                          ],
                        }}
                        rows={graphWorkItemRows(visibleGraphIssues)}
                        emptyView="No work items match this status."
                      />
                      <Inline space="space.100">
                        {graphGroups.map((group) => (
                          <Inline key={group.statusName} space="space.050">
                            <Lozenge appearance={statusAppearance(group.statusCategoryKey)}>
                              {group.statusName}
                            </Lozenge>
                            <Badge max={false}>{group.count}</Badge>
                          </Inline>
                        ))}
                      </Inline>
                    </>
                  ) : null}
                </Stack>
              </TabPanel>
              <TabPanel>
                <Stack space="space.200">
                  <Heading as="h3" size="small">
                    My work
                  </Heading>
                  <Text>
                    Work items assigned to you, or that you created, reported, updated, or viewed in
                    the last 90 days.
                  </Text>
                  {myWorkError ? (
                    <SectionMessage appearance="error" title="Unable to load my work">
                      <Text>{myWorkError}</Text>
                    </SectionMessage>
                  ) : null}
                  {myWork?.truncated ? (
                    <SectionMessage appearance="warning" title="Partial results">
                      <Text>Only the first {myWork.total} related work items were loaded.</Text>
                    </SectionMessage>
                  ) : null}
                  {!myWorkError && !(myWork?.issues || []).length ? (
                    <EmptyState
                      header="No related work"
                      description="Teamwork Graph returned no work items for your account in the last 90 days."
                    />
                  ) : null}
                  {(myWork?.issues || []).length ? (
                    <DynamicTable
                      label="My Teamwork Graph work items"
                      rowsPerPage={10}
                      defaultSortKey="status"
                      head={{
                        cells: [
                          { key: 'key', content: 'Key', isSortable: true, width: 15 },
                          { key: 'summary', content: 'Summary', isSortable: true },
                          { key: 'assignee', content: 'Assignee', isSortable: true, width: 20 },
                          { key: 'status', content: 'Status', isSortable: true, width: 20 },
                        ],
                      }}
                      rows={graphWorkItemRows(myWork.issues)}
                    />
                  ) : null}
                </Stack>
              </TabPanel>
              <TabPanel>
                <Stack space="space.200">
                  <Heading as="h3" size="small">
                    Related work
                  </Heading>
                  <Text>
                    Choose a space work item to traverse parent, child, blocking, and linked items in
                    Teamwork Graph.
                  </Text>
                  {!graphIssues.length ? (
                    <EmptyState
                      header="No work items to relate"
                      description="Load space work items first, then pick one to see related graph work."
                    />
                  ) : (
                    <Stack space="space.100">
                      <Label labelFor="related-work-item">Work item</Label>
                      <Select
                        id="related-work-item"
                        options={relatedOptions}
                        value={relatedOptions.find((option) => option.value === selectedWorkItemId)}
                        onChange={(option) => setSelectedWorkItemId(option?.value || '')}
                        placeholder="Select a work item"
                      />
                    </Stack>
                  )}
                  {relatedLoading ? <Spinner label="Loading related work" size="medium" /> : null}
                  {relatedError ? (
                    <SectionMessage appearance="error" title="Unable to load related work">
                      <Text>{relatedError}</Text>
                    </SectionMessage>
                  ) : null}
                  {relatedWork && !relatedWork.issues.length ? (
                    <EmptyState
                      header="No related work"
                      description="Teamwork Graph found no parent, child, blocking, or linked work items."
                    />
                  ) : null}
                  {relatedWork?.issues?.length ? (
                    <DynamicTable
                      label="Related Teamwork Graph work items"
                      rowsPerPage={10}
                      defaultSortKey="status"
                      head={{
                        cells: [
                          { key: 'key', content: 'Key', isSortable: true, width: 15 },
                          { key: 'summary', content: 'Summary', isSortable: true },
                          { key: 'assignee', content: 'Assignee', isSortable: true, width: 20 },
                          { key: 'status', content: 'Status', isSortable: true, width: 20 },
                        ],
                      }}
                      rows={graphWorkItemRows(relatedWork.issues)}
                    />
                  ) : null}
                </Stack>
              </TabPanel>
            </Tabs>
          </Stack>
        </TabPanel>
        <TabPanel>
          <Stack space="space.200">
            <Heading as="h3" size="small">
              Ingested work
            </Heading>
            <Text>
              These work items were written into Teamwork Graph by the Demo Tracker connector, then
              read back by external ID. After Connect, you can create or close work from this tab.
            </Text>
            {ingestedError ? (
              <SectionMessage appearance="error" title="Unable to load ingested work">
                <Text>{ingestedError}</Text>
              </SectionMessage>
            ) : null}
            {actionError ? (
              <SectionMessage appearance="error" title="Work item action failed">
                <Text>{actionError}</Text>
              </SectionMessage>
            ) : null}
            {actionMessage ? (
              <SectionMessage appearance="success" title="Work item updated">
                <Text>{actionMessage}</Text>
              </SectionMessage>
            ) : null}
            {!ingestedError && !ingestedWork?.connected ? (
              <EmptyState
                header="Connector is not connected"
                description="Connect Demo Tracker in Atlassian Administration, then reopen this board action."
              />
            ) : null}
            {ingestedWork?.connected ? (
              <Form onSubmit={onCreateWork}>
                <FormHeader
                  title="Create work after Connect"
                  description="This writes a new Demo Tracker item into Teamwork Graph and creates the matching TES issue."
                />
                <Stack space="space.100">
                  <Label labelFor="work-level">Level</Label>
                  <Select
                    id="work-level"
                    options={WORK_LEVEL_OPTIONS}
                    value={
                      WORK_LEVEL_OPTIONS.find((option) => option.value === workLevel) ||
                      WORK_LEVEL_OPTIONS[0]
                    }
                    onChange={(option) => setWorkLevel(option?.value || 'story')}
                  />
                </Stack>
                <Stack space="space.100">
                  <Label labelFor="work-summary">Summary</Label>
                  <Textfield
                    id="work-summary"
                    value={summary}
                    onChange={(event) => setSummary(event?.target?.value || '')}
                    placeholder="Add login page"
                    isRequired
                  />
                </Stack>
                <Stack space="space.100">
                  <Label labelFor="work-description">Description</Label>
                  <TextArea
                    id="work-description"
                    value={description}
                    onChange={(event) => setDescription(event?.target?.value || '')}
                    placeholder="Optional details for the graph item and Jira issue"
                  />
                </Stack>
                <FormFooter>
                  <LoadingButton appearance="primary" type="submit" isLoading={creatingWork}>
                    Create work
                  </LoadingButton>
                </FormFooter>
              </Form>
            ) : null}
            {!ingestedError && ingestedWork?.connected && !(ingestedWork.issues || []).length ? (
              <EmptyState
                header="No ingested work items"
                description="The connector is connected, but Teamwork Graph returned none of the demo tracker items yet."
              />
            ) : null}
            {(ingestedWork?.issues || []).length ? (
              <DynamicTable
                label="Ingested Demo Tracker work items"
                rowsPerPage={10}
                defaultSortKey="status"
                head={{
                  cells: [
                    { key: 'key', content: 'Key', isSortable: true, width: 12 },
                    { key: 'summary', content: 'Summary', isSortable: true },
                    { key: 'jira', content: 'Jira', isSortable: true, width: 12 },
                    { key: 'status', content: 'Status', isSortable: true, width: 14 },
                    { key: 'actions', content: 'Actions', width: 14 },
                  ],
                }}
                rows={(ingestedWork.issues || []).map((issue) => ({
                  key: issue.id || issue.key,
                  cells: [
                    {
                      key: `${issue.key}-key`,
                      content: issue.url ? (
                        <Link href={issue.url} openNewTab>
                          {issue.key}
                        </Link>
                      ) : (
                        issue.key
                      ),
                    },
                    { key: `${issue.key}-summary`, content: issue.summary },
                    {
                      key: `${issue.key}-jira`,
                      content: issue.jiraKey ? (
                        issue.jiraUrl ? (
                          <Link href={issue.jiraUrl} openNewTab>
                            {issue.jiraKey}
                          </Link>
                        ) : (
                          issue.jiraKey
                        )
                      ) : (
                        '—'
                      ),
                    },
                    {
                      key: `${issue.key}-status`,
                      content: <Lozenge>{issue.statusName}</Lozenge>,
                    },
                    {
                      key: `${issue.key}-actions`,
                      content:
                        issue.statusName === 'Done' ? (
                          'Closed'
                        ) : (
                          <Button
                            onClick={() => onCloseWork(issue.key)}
                            isDisabled={Boolean(closingItemId)}
                          >
                            {closingItemId === issue.key ? 'Closing...' : 'Close'}
                          </Button>
                        ),
                    },
                  ],
                }))}
              />
            ) : null}
          </Stack>
        </TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

import React, { useEffect, useMemo, useState } from 'react';
import ForgeReconciler, {
  Badge,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const ALL_STATUSES = 'all';

const statusAppearance = (statusCategoryKey) => {
  if (statusCategoryKey === 'done') {
    return 'success';
  }

  if (statusCategoryKey === 'indeterminate') {
    return 'inprogress';
  }

  return 'default';
};

const App = () => {
  const context = useProductContext();
  const boardId = context?.extension?.board?.id;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState(ALL_STATUSES);

  useEffect(() => {
    if (!context) {
      return;
    }

    const loadIssues = async () => {
      setLoading(true);
      setError('');

      try {
        const result = await invoke('getBoardIssuesByStatus', { boardId });

        if (result?.error) {
          setData(null);
          setError(result.error);
          return;
        }

        setData(result);
      } catch (invokeError) {
        const message =
          invokeError instanceof Error ? invokeError.message : 'Failed to load board issues.';
        console.error('Failed to load board issues:', invokeError);
        setData(null);
        setError(message);
      } finally {
        setLoading(false);
      }
    };

    loadIssues();
  }, [boardId, context]);

  const groups = data?.groups || [];
  const issues = data?.issues || [];

  const statusOptions = useMemo(
    () => [
      { label: 'All statuses', value: ALL_STATUSES },
      ...groups.map((group) => ({
        label: `${group.statusName} (${group.count})`,
        value: group.statusName,
      })),
    ],
    [groups]
  );

  const visibleIssues = useMemo(() => {
    if (selectedStatus === ALL_STATUSES) {
      return issues;
    }

    return issues.filter((issue) => issue.statusName === selectedStatus);
  }, [issues, selectedStatus]);

  const summaryRows = groups.map((group) => ({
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

  const issueRows = visibleIssues.map((issue) => ({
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

  if (!context || loading) {
    return <Spinner label="Loading board issues" size="medium" />;
  }

  if (error) {
    return (
      <SectionMessage appearance="error" title="Unable to load issues">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  if (!issues.length) {
    return (
      <EmptyState
        header="No issues on this board"
        description="This board has no issues that you can view."
      />
    );
  }

  return (
    <Stack space="space.200">
      <Heading as="h2" size="medium">
        Issues by status
      </Heading>
      <Text>
        {data.total} issue{data.total === 1 ? '' : 's'} on this board, grouped by status.
      </Text>
      {data.truncated ? (
        <SectionMessage appearance="warning" title="Partial results">
          <Text>Only the first {data.total} issues were loaded.</Text>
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
        rows={summaryRows}
      />
      <Stack space="space.100">
        <Label labelFor="status-filter">Filter issues</Label>
        <Select
          id="status-filter"
          options={statusOptions}
          value={statusOptions.find((option) => option.value === selectedStatus) || statusOptions[0]}
          onChange={(option) => setSelectedStatus(option?.value || ALL_STATUSES)}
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
        rows={issueRows}
        emptyView="No issues match this status."
      />
      <Inline space="space.100">
        {(groups || []).map((group) => (
          <Inline key={group.statusName} space="space.050">
            <Lozenge appearance={statusAppearance(group.statusCategoryKey)}>{group.statusName}</Lozenge>
            <Badge max={false}>{group.count}</Badge>
          </Inline>
        ))}
      </Inline>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Policies: the catalogue of policy documents and, per document version, the rules read from it shown
// beside the document: as a graph of tables, as the tables themselves with the clause behind each rule,
// and as worked examples. The maker's and checker's decisions are made here too; they are the tasks of
// the version's case on the engine, so the Inbox shows the same work.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Link,
  Paper,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography
} from '@mui/material';
import type { EngineTask, PolicyExampleResult, PolicyStatus, PolicySummary, PolicyTable, PolicyVersion, PolicyVersionView } from '@orchestration/client';
import { client } from '../client';
import { useProject, useProjectPath } from '../project/ProjectContext';
import { PolicyGraph, PolicyRulesEditor } from './PolicyGraph';
import { DmnDecisionTree } from '@orchestration/dmn-tree';

const STATUS: Record<PolicyStatus, { label: string; color: 'default' | 'info' | 'warning' | 'success' | 'error' }> = {
  EXTRACTING: { label: 'Reading the document', color: 'info' },
  MAKER_REVIEW: { label: 'With the maker', color: 'warning' },
  CHECKER_REVIEW: { label: 'Awaiting approval', color: 'warning' },
  APPROVED: { label: 'Approved, deploying', color: 'info' },
  DEPLOYED: { label: 'In force', color: 'success' },
  SUPERSEDED: { label: 'Superseded', color: 'default' },
  WITHDRAWN: { label: 'Withdrawn', color: 'default' }
};

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function StatusChip({ status }: { status: PolicyStatus }) {
  return <Chip size="small" label={STATUS[status].label} color={STATUS[status].color} data-testid={`policy-status-${status}`} />;
}

/* ------------------------------ catalogue ------------------------------ */

export function PoliciesPage() {
  const { policyKey, versionId } = useParams();
  return policyKey ? <PolicyDetail policyKey={policyKey} versionId={versionId ?? null} /> : <PolicyCatalogue />;
}

function PolicyCatalogue() {
  const path = useProjectPath();
  const [policies, setPolicies] = useState<PolicySummary[] | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    client.policies
      .list()
      .then(setPolicies)
      .catch((e) => setError(message(e)));
  }, []);
  useEffect(load, [load]);

  if (policies === undefined && !error) return <Loading />;
  if (policies === null) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="info">
          The policy catalogue needs the platform to run on Camunda: start it with <code>.\scripts\dev.ps1 restart engine -Engine camunda</code> (see docs/camunda.md).
        </Alert>
      </Box>
    );
  }
  const list = policies ?? [];
  const count = (test: (p: PolicySummary) => boolean) => list.filter(test).length;
  const tiles = [
    { label: 'Policies', value: list.length },
    { label: 'In force', value: count((p) => p.deployed !== null) },
    { label: 'With a maker', value: count((p) => p.latest?.status === 'MAKER_REVIEW' || p.latest?.status === 'EXTRACTING') },
    { label: 'Awaiting approval', value: count((p) => p.latest?.status === 'CHECKER_REVIEW') }
  ];
  return (
    <Box sx={{ p: 3, overflow: 'auto', flexGrow: 1 }}>
      <Stack direction="row" sx={{ alignItems: 'center', mb: 2 }}>
        <Box sx={{ flexGrow: 1 }}>
          <Typography variant="h5">Policies</Typography>
          <Typography variant="body2" color="text.secondary">
            Policy documents and the rules tables in force for each. A new document version is read into tables, reviewed by a maker, approved by a second person and then deployed.
          </Typography>
        </Box>
        <Button variant="contained" onClick={() => setAdding(true)} data-testid="policy-add">
          Add a policy
        </Button>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      <Stack direction="row" spacing={2} sx={{ mb: 2, flexWrap: 'wrap' }}>
        {tiles.map((tile) => (
          <Paper key={tile.label} variant="outlined" sx={{ px: 2, py: 1.5, minWidth: 150 }}>
            <Typography variant="h4">{tile.value}</Typography>
            <Typography variant="body2" color="text.secondary">
              {tile.label}
            </Typography>
          </Paper>
        ))}
      </Stack>
      <Paper variant="outlined">
        <Table size="small" data-testid="policy-catalogue">
          <TableHead>
            <TableRow>
              <TableCell>Policy</TableCell>
              <TableCell>Reference</TableCell>
              <TableCell>Owner</TableCell>
              <TableCell>In force</TableCell>
              <TableCell>Latest document</TableCell>
              <TableCell>Status</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {list.length === 0 && (
              <TableRow>
                <TableCell colSpan={6}>
                  <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
                    No policy yet. Add one with its PDF; sample documents are in usecases/policy-to-rules/policies.
                  </Typography>
                </TableCell>
              </TableRow>
            )}
            {list.map(({ policy, latest, deployed, versions }) => (
              <TableRow key={policy.key} hover>
                <TableCell>
                  <Link component={RouterLink} to={path(`policies/${policy.key}`)} underline="hover">
                    {policy.title}
                  </Link>
                </TableCell>
                <TableCell>{policy.reference}</TableCell>
                <TableCell>{policy.owner}</TableCell>
                <TableCell>{deployed ? `v${deployed.version}${deployed.effectiveDate ? `, effective ${deployed.effectiveDate}` : ''}` : 'Nothing yet'}</TableCell>
                <TableCell>{latest ? `v${latest.version} of ${versions}, added ${when(latest.uploadedAt)}` : 'No document'}</TableCell>
                <TableCell>{latest && <StatusChip status={latest.status} />}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>
      {adding && <AddDocumentDialog onClose={() => setAdding(false)} />}
    </Box>
  );
}

/** A new policy with its first document, or (with `policyKey`) the next document version of an existing one */
function AddDocumentDialog({ policyKey, policyTitle, onClose }: { policyKey?: string; policyTitle?: string; onClose: () => void }) {
  const navigate = useNavigate();
  const path = useProjectPath();
  const { persona } = useProject();
  const [title, setTitle] = useState('');
  const [reference, setReference] = useState('');
  const [owner, setOwner] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const anonymous = persona.groups.length === 0;

  const add = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const key = policyKey ?? (await client.policies.create({ title, reference, owner })).key;
      const stored = await client.files.upload(file);
      const version = await client.policies.addVersion(key, stored.fileId, note);
      navigate(path(`policies/${key}/${version.id}`));
      onClose();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{policyKey ? `New document version of ${policyTitle}` : 'Add a policy'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {anonymous && <Alert severity="warning">Choose a person at the top right first: whoever adds the document is its maker.</Alert>}
          {error && <Alert severity="error">{error}</Alert>}
          {!policyKey && (
            <>
              <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} required slotProps={{ htmlInput: { 'data-testid': 'policy-title' } }} />
              <Stack direction="row" spacing={2}>
                <TextField label="Reference" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="NCM-MKT-014" fullWidth />
                <TextField label="Owner" value={owner} onChange={(e) => setOwner(e.target.value)} fullWidth />
              </Stack>
            </>
          )}
          <Button component="label" variant="outlined">
            {file ? file.name : 'Choose the policy document (PDF)'}
            <input type="file" hidden accept="application/pdf,.pdf" data-testid="policy-file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Button>
          <TextField label={policyKey ? 'What changed in this version' : 'Note'} value={note} onChange={(e) => setNote(e.target.value)} multiline minRows={2} />
          <Typography variant="caption" color="text.secondary">
            The document is read into rules tables; you then review them against it and submit them for approval by someone else.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="contained" onClick={add} disabled={busy || anonymous || !file || (!policyKey && !title.trim())} data-testid="policy-add-confirm">
          {busy ? 'Adding' : 'Add and read the document'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/* ------------------------------ one policy, one version ------------------------------ */

function PolicyDetail({ policyKey, versionId }: { policyKey: string; versionId: string | null }) {
  const path = useProjectPath();
  const navigate = useNavigate();
  const { persona } = useProject();
  const [versions, setVersions] = useState<PolicyVersion[] | null>(null);
  const [view, setView] = useState<PolicyVersionView | null>(null);
  const [task, setTask] = useState<EngineTask | null>(null);
  const [tab, setTab] = useState<'graph' | 'tree' | 'tables' | 'examples' | 'history'>('graph');
  const [results, setResults] = useState<PolicyExampleResult[] | null>(null);
  const [selected, setSelected] = useState<PolicyExampleResult | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const current = versionId ?? versions?.[0]?.id ?? null;

  const load = useCallback(async () => {
    try {
      const detail = await client.policies.get(policyKey);
      setVersions(detail.versions);
      const id = versionId ?? detail.versions[0]?.id;
      if (!id) return setView(null);
      const loaded = await client.policies.version(id);
      setView(loaded);
      const open = loaded.version.caseId ? (await client.tasks.all('policyToRules')).find((t) => t.processInstanceId === loaded.version.caseId) : undefined;
      setTask(open ?? null);
    } catch (e) {
      setError(message(e));
    }
  }, [policyKey, versionId]);

  useEffect(() => {
    setResults(null);
    setSelected(null);
    void load();
  }, [load]);

  // a document being read or rules being deployed finish on their own: look again until they have
  const moving = view?.version.status === 'EXTRACTING' || view?.version.status === 'APPROVED';
  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => void load(), 2000);
    return () => clearInterval(timer);
  }, [moving, load]);

  const run = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await work();
      if (done) setNotice(done);
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const runExamples = () =>
    run(async () => {
      const answers = await client.policies.runExamples(view!.version.id);
      setResults(answers);
      setSelected(null);
      setTab('examples');
    });

  const openTable = (tableId: string) => {
    setTab('tables');
    setFocus(tableId);
  };

  if (!versions) return error ? <Alert severity="error">{error}</Alert> : <Loading />;
  const version = view?.version;
  const policy = view?.policy;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, height: 'calc(100vh - 48px)' }}>
      <Box sx={{ px: 3, pt: 2, pb: 1 }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Typography variant="body2">
              <Link component={RouterLink} to={path('policies')} underline="hover">
                Policies
              </Link>
            </Typography>
            <Typography variant="h5" noWrap>
              {policy?.title ?? policyKey} {policy?.reference && <Typography component="span" color="text.secondary">({policy.reference})</Typography>}
            </Typography>
          </Box>
          <Button variant="outlined" onClick={() => setAdding(true)} data-testid="policy-new-version">
            Add a new document version
          </Button>
        </Stack>
        <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: 'center', flexWrap: 'wrap' }} data-testid="policy-versions">
          <Typography variant="body2" color="text.secondary">
            Document versions:
          </Typography>
          {versions.map((v) => (
            <Tooltip key={v.id} title={`${STATUS[v.status].label}${v.changeNote ? `: ${v.changeNote}` : ''}`}>
              <Chip
                label={`v${v.version}${v.documentVersion ? ` (document ${v.documentVersion})` : ''} · ${STATUS[v.status].label}`}
                color={v.id === current ? 'primary' : 'default'}
                variant={v.id === current ? 'filled' : 'outlined'}
                onClick={() => navigate(path(`policies/${policyKey}/${v.id}`))}
                data-testid={`policy-version-${v.version}`}
              />
            </Tooltip>
          ))}
          {versions.length === 0 && <Typography variant="body2">No document yet.</Typography>}
        </Stack>
      </Box>
      {error && (
        <Alert severity="error" onClose={() => setError(null)} sx={{ mx: 3 }} data-testid="policy-error">
          {error}
        </Alert>
      )}
      {notice && (
        <Alert severity="success" onClose={() => setNotice(null)} sx={{ mx: 3 }}>
          {notice}
        </Alert>
      )}
      {view && version && (
        <>
          <DecisionBar view={view} task={task} personaId={persona.id} personaGroups={persona.groups} busy={busy} run={run} onEdit={() => setEditing(true)} onRunExamples={runExamples} />
          <Divider />
          <Box sx={{ display: 'flex', flexGrow: 1, minHeight: 0 }}>
            <Box sx={{ width: '42%', minWidth: 320, borderRight: 1, borderColor: 'divider', display: 'flex', flexDirection: 'column' }}>
              <Typography variant="caption" color="text.secondary" sx={{ px: 1.5, py: 0.5 }}>
                {version.fileName} · version {version.version}
                {version.effectiveDate ? ` · effective ${version.effectiveDate}` : ''}
              </Typography>
              <Box component="iframe" title="Policy document" src={client.policies.documentUrl(version)} data-testid="policy-document" sx={{ flexGrow: 1, border: 0, width: '100%' }} />
            </Box>
            <Box sx={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
              <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ borderBottom: 1, borderColor: 'divider', minHeight: 40 }}>
                <Tab value="graph" label="Relationships" data-testid="policy-tab-graph" />
                <Tab value="tree" label="Decision tree" data-testid="policy-tab-tree" />
                <Tab value="tables" label={`Tables${view.rules ? ` (${view.rules.tables.length})` : ''}`} data-testid="policy-tab-tables" />
                <Tab value="examples" label={`Examples${view.extraction ? ` (${view.extraction.tests.length})` : ''}`} data-testid="policy-tab-examples" />
                <Tab value="history" label="Version record" data-testid="policy-tab-history" />
              </Tabs>
              <Box sx={{ flexGrow: 1, minHeight: 0, overflow: 'auto' }}>
                {!view.rules || !view.xml ? (
                  <Box sx={{ p: 2 }}>
                    {version.status === 'EXTRACTING' ? (
                      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                        <CircularProgress size={18} />
                        <Typography>Reading the document into rules tables. This page updates when it is done.</Typography>
                      </Stack>
                    ) : tab === 'history' ? (
                      <VersionRecord view={view} />
                    ) : (
                      <Alert severity="warning">{version.error ?? 'This version has no rules.'}</Alert>
                    )}
                  </Box>
                ) : tab === 'graph' ? (
                  <PolicyGraph xml={view.xml} onOpenTable={openTable} />
                ) : tab === 'tree' ? (
                  <Box data-testid="policy-tree" sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                    {selected && (
                      <Alert severity={selected.passed ? 'success' : 'error'} sx={{ borderRadius: 0 }} onClose={() => setSelected(null)}>
                        Example "{selected.name}": the path it took through each table is drawn in blue.
                      </Alert>
                    )}
                    <Box sx={{ flexGrow: 1, minHeight: 0 }}>
                      <DmnDecisionTree xml={view.xml} decisionId={focus ?? undefined} onDecisionChange={setFocus} highlight={selected?.matchedRules} changes={ruleChanges(view)} />
                    </Box>
                  </Box>
                ) : tab === 'tables' ? (
                  <TablesView view={view} focus={focus} selected={selected} />
                ) : tab === 'examples' ? (
                  <ExamplesView view={view} results={results} selected={selected} busy={busy} onRun={runExamples} onSelect={(r, where) => { setSelected(r); setTab(where); setFocus(r.decision); }} />
                ) : (
                  <VersionRecord view={view} />
                )}
              </Box>
            </Box>
          </Box>
          {editing && view.xml && (
            <PolicyRulesEditor
              xml={view.xml}
              title={`${view.policy.title} v${version.version}`}
              onClose={() => setEditing(false)}
              onSave={async (xml) => {
                await client.policies.saveRules(version.id, xml);
                setResults(null);
                setNotice('Rules saved. Run the examples before submitting.');
                await load();
              }}
            />
          )}
        </>
      )}
      {adding && <AddDocumentDialog policyKey={policyKey} policyTitle={policy?.title ?? policyKey} onClose={() => setAdding(false)} />}
    </Box>
  );
}

/** Where the version stands and what the person looking may do about it: the maker's and the checker's decision */
function DecisionBar(props: {
  view: PolicyVersionView;
  task: EngineTask | null;
  personaId: string;
  personaGroups: string[];
  busy: boolean;
  run: (work: () => Promise<unknown>, done?: string) => Promise<void>;
  onEdit: () => void;
  onRunExamples: () => void;
}) {
  const { view, task, personaId, personaGroups, busy, run, onEdit, onRunExamples } = props;
  const { version } = view;
  const [comment, setComment] = useState('');
  const everyone = personaGroups.length === 0;
  const makerStep = task?.taskDefinitionKey === 'makerReview';
  const checkerStep = task?.taskDefinitionKey === 'checkerReview';
  const mayMake = makerStep && (everyone || task?.assignee === personaId || personaGroups.includes('POLICY_MAKER'));
  const mayCheck = checkerStep && (everyone || personaGroups.includes('POLICY_CHECKER'));
  const complete = (values: Record<string, unknown>, done: string) => run(() => client.tasks.complete(task!.id, values), done);

  return (
    <Stack direction="row" spacing={1.5} sx={{ px: 3, py: 1, alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }} data-testid="policy-decision-bar">
      <StatusChip status={version.status} />
      <Typography variant="body2" color="text.secondary" sx={{ flexGrow: 1, minWidth: 200 }}>
        {version.status === 'MAKER_REVIEW' && (version.reviewComment ? `Returned by ${version.checker}: ${version.reviewComment}` : `With ${version.maker ?? 'the maker'}: compare the tables with the document, correct them, run the examples, then submit.`)}
        {version.status === 'CHECKER_REVIEW' && `Submitted by ${version.maker} on ${when(version.submittedAt)}. Someone else approves; approving deploys exactly these rules.`}
        {version.status === 'DEPLOYED' && `Approved by ${version.checker}, prepared by ${version.maker}; in force since ${when(version.deployedAt)}.`}
        {version.status === 'SUPERSEDED' && `Was in force from ${when(version.deployedAt)}; a later version replaced it.`}
        {version.status === 'WITHDRAWN' && 'Withdrawn by the maker; nothing was deployed.'}
        {version.status === 'APPROVED' && (version.error ?? 'Approved; being deployed.')}
        {version.status === 'EXTRACTING' && 'The document is being read.'}
      </Typography>
      {view.rules && (
        <Button size="small" onClick={onRunExamples} disabled={busy} data-testid="policy-run-examples">
          Run the examples
        </Button>
      )}
      {mayMake && (
        <>
          <Button size="small" onClick={onEdit} disabled={busy || !view.xml} data-testid="policy-edit-rules">
            Edit the rules
          </Button>
          <Button size="small" onClick={() => run(() => client.policies.readAgain(version.id), 'The document was read again.')} disabled={busy}>
            Read the document again
          </Button>
          <Button size="small" color="inherit" onClick={() => complete({ makerDecision: 'WITHDRAW' }, 'Version withdrawn.')} disabled={busy}>
            Withdraw
          </Button>
          <Button size="small" variant="contained" onClick={() => complete({ makerDecision: 'SUBMIT' }, 'Submitted for approval.')} disabled={busy || !view.xml} data-testid="policy-submit">
            Submit for approval
          </Button>
        </>
      )}
      {mayCheck && (
        <>
          <TextField size="small" placeholder="What should change (needed to return)" value={comment} onChange={(e) => setComment(e.target.value)} sx={{ minWidth: 280 }} slotProps={{ htmlInput: { 'data-testid': 'policy-review-comment' } }} />
          <Button size="small" onClick={() => complete({ checkerDecision: 'RETURN', reviewComment: comment }, 'Returned to the maker.')} disabled={busy} data-testid="policy-return">
            Return to the maker
          </Button>
          <Button size="small" variant="contained" color="success" onClick={() => complete({ checkerDecision: 'APPROVE', reviewComment: comment }, 'Approved. The rules are being deployed.')} disabled={busy} data-testid="policy-approve">
            Approve and deploy
          </Button>
        </>
      )}
      {(makerStep || checkerStep) && !mayMake && !mayCheck && (
        <Typography variant="body2" color="text.secondary">
          {makerStep ? 'Waiting for the maker.' : 'Waiting for a policy rule checker.'}
        </Typography>
      )}
    </Stack>
  );
}

/** Per table and rule number, what changed against the version compared with: the marks the tree draws */
function ruleChanges(view: PolicyVersionView): Record<string, Record<number, 'ADDED' | 'CHANGED'>> {
  const changes: Record<string, Record<number, 'ADDED' | 'CHANGED'>> = {};
  for (const table of view.rules?.tables ?? []) {
    for (const rule of table.rules) if (rule.change) (changes[table.id] ??= {})[rule.number] = rule.change;
  }
  return changes;
}

/* ------------------------------ tables ------------------------------ */

// tints, so the rule's text stays as readable as its neighbours'
const CHANGE_COLOR = { ADDED: 'rgba(46, 125, 50, 0.16)', CHANGED: 'rgba(237, 108, 2, 0.18)' } as const;

function TablesView({ view, focus, selected }: { view: PolicyVersionView; focus: string | null; selected: PolicyExampleResult | null }) {
  const refs = useRef<Record<string, HTMLDivElement | null>>({});
  const tables = view.rules!.tables;
  const names = useMemo(() => Object.fromEntries([...tables.map((t) => [t.id, t.name]), ...view.rules!.facts.map((f) => [f.id, f.name])]), [tables, view.rules]);
  useEffect(() => {
    if (focus) refs.current[focus]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focus]);
  const changed = tables.filter((t) => t.change).length;

  return (
    <Stack spacing={2} sx={{ p: 2 }} data-testid="policy-tables">
      {view.comparedWith !== null && (
        <Alert severity={changed ? 'warning' : 'info'} data-testid="policy-diff-summary">
          Compared with version {view.comparedWith}: {changed ? `${changed} of ${tables.length} tables differ. New rules are marked green, changed rules amber, removed rules are listed under their table.` : 'the tables are the same.'}
        </Alert>
      )}
      {selected && (
        <Alert severity={selected.passed ? 'success' : 'error'}>
          Example "{selected.name}": the rules that decided it are outlined below.
        </Alert>
      )}
      {tables.map((table) => (
        <Paper key={table.id} variant="outlined" ref={(node: HTMLDivElement | null) => { refs.current[table.id] = node; }} data-testid={`policy-table-${table.id}`} sx={{ p: 1.5, borderColor: table.id === focus ? 'primary.main' : undefined }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 0.5 }}>
            <Typography variant="subtitle1">{table.name}</Typography>
            {table.change && <Chip size="small" label={table.change === 'ADDED' ? 'New table' : 'Changed'} color={table.change === 'ADDED' ? 'success' : 'warning'} />}
            <Chip size="small" variant="outlined" label={table.hitPolicy === 'FIRST' ? 'First matching rule applies' : `Hit policy ${table.hitPolicy}`} />
            {table.versionTag && <Chip size="small" variant="outlined" label={table.versionTag} />}
          </Stack>
          <Typography variant="caption" color="text.secondary">
            {table.description}
            {table.requires.length > 0 && ` · uses the answer of: ${table.requires.map((id) => names[id] ?? id).join(', ')}`}
            {table.reads.length > 0 && ` · reads: ${table.reads.map((id) => names[id] ?? id).join(', ')}`}
          </Typography>
          <RulesTable table={table} matched={selected?.matchedRules[table.id] ?? []} />
        </Paper>
      ))}
    </Stack>
  );
}

function RulesTable({ table, matched }: { table: PolicyTable; matched: number[] }) {
  const cell = { fontFamily: 'monospace', fontSize: 12.5, whiteSpace: 'nowrap' as const };
  return (
    <Box sx={{ overflowX: 'auto', mt: 1 }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Clause</TableCell>
            {table.inputs.map((column, i) => (
              <TableCell key={`i${i}`} sx={{ bgcolor: 'action.hover' }}>
                <Tooltip title={`${column.expression} (${column.type})`}>
                  <span>{column.label}</span>
                </Tooltip>
              </TableCell>
            ))}
            {table.outputs.map((column, i) => (
              <TableCell key={`o${i}`} sx={{ fontWeight: 600 }}>
                {column.label}
              </TableCell>
            ))}
            <TableCell>Note</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {table.rules.map((rule) => (
            <TableRow key={rule.number} data-testid={`policy-rule-${table.id}-${rule.number}`} data-change={rule.change ?? undefined} sx={{ bgcolor: rule.change ? CHANGE_COLOR[rule.change] : undefined, outline: matched.includes(rule.number) ? '2px solid' : undefined, outlineColor: 'primary.main', outlineOffset: -2 }}>
              <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{rule.clause ? `§${rule.clause}` : `#${rule.number}`}</TableCell>
              {rule.when.map((test, i) => (
                <TableCell key={`i${i}`} sx={{ ...cell, color: test === '-' ? 'text.disabled' : undefined }}>
                  {test === '-' ? 'any' : test}
                </TableCell>
              ))}
              {rule.then.map((value, i) => (
                <TableCell key={`o${i}`} sx={{ ...cell, fontWeight: 600 }}>
                  {value}
                </TableCell>
              ))}
              <TableCell sx={{ fontSize: 12.5 }}>{rule.change === 'ADDED' ? 'New in this version. ' : rule.change === 'CHANGED' ? 'Changed in this version. ' : ''}{rule.note}</TableCell>
            </TableRow>
          ))}
          {table.removed.map((rule) => (
            <TableRow key={`removed-${rule.number}`} sx={{ textDecoration: 'line-through', color: 'text.disabled' }}>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{rule.clause ? `§${rule.clause}` : `#${rule.number}`}</TableCell>
              {rule.when.map((test, i) => (
                <TableCell key={`i${i}`} sx={cell}>{test}</TableCell>
              ))}
              {rule.then.map((value, i) => (
                <TableCell key={`o${i}`} sx={cell}>{value}</TableCell>
              ))}
              <TableCell sx={{ fontSize: 12.5, textDecoration: 'none' }}>Removed in this version</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}

/* ------------------------------ examples ------------------------------ */

const show = (values: Record<string, unknown>) => Object.entries(values).map(([name, value]) => `${name} = ${typeof value === 'string' ? value : JSON.stringify(value)}`).join(', ');

function ExamplesView(props: { view: PolicyVersionView; results: PolicyExampleResult[] | null; selected: PolicyExampleResult | null; busy: boolean; onRun: () => void; onSelect: (result: PolicyExampleResult, where: 'tables' | 'tree') => void }) {
  const { view, results, busy, onRun, onSelect } = props;
  const examples = view.extraction?.tests ?? [];
  const tables = view.rules!.tables;
  const passed = results?.filter((r) => r.passed).length ?? 0;
  /** "Booking entity §5.2(f)": which clause of which table decided */
  const decidedBy = (result: PolicyExampleResult) =>
    Object.entries(result.matchedRules)
      .map(([tableId, rules]) => {
        const table = tables.find((t) => t.id === tableId);
        return `${table?.name ?? tableId} ${rules.map((n) => { const rule = table?.rules.find((r) => r.number === n); return rule?.clause ? `§${rule.clause}` : `#${n}`; }).join(', ') || 'no rule'}`;
      })
      .join(' → ');

  return (
    <Stack spacing={1.5} sx={{ p: 2 }} data-testid="policy-examples">
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <Typography variant="body2" color="text.secondary" sx={{ flexGrow: 1 }}>
          Worked examples of what the tables must answer. They are run on the engine against the rules as they stand, deployed or not; submitting needs all of them to pass.
        </Typography>
        <Button variant="outlined" size="small" onClick={onRun} disabled={busy}>
          Run the examples
        </Button>
      </Stack>
      {results && (
        <Alert severity={passed === results.length ? 'success' : 'error'} data-testid="policy-examples-summary">
          {passed} of {results.length} examples come out as expected.
        </Alert>
      )}
      {(results ?? examples).map((example, i) => {
        const result = results?.[i];
        return (
          <Paper key={i} variant="outlined" sx={{ p: 1.5, borderLeft: 4, borderLeftColor: result ? (result.passed ? 'success.main' : 'error.main') : 'divider' }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
                {example.name}
              </Typography>
              <Chip size="small" variant="outlined" label={tables.find((t) => t.id === example.decision)?.name ?? example.decision} />
              {result && (
                <>
                  <Button size="small" onClick={() => onSelect(result, 'tree')}>
                    Show in the tree
                  </Button>
                  <Button size="small" onClick={() => onSelect(result, 'tables')}>
                    Show the rules
                  </Button>
                </>
              )}
            </Stack>
            <Typography variant="body2" sx={{ fontFamily: 'monospace', fontSize: 12.5 }}>
              given {show(example.inputs)}
            </Typography>
            <Typography variant="body2" sx={{ fontFamily: 'monospace', fontSize: 12.5 }}>
              expect {show(example.expected)}
              {result && !result.passed && ` · got ${result.error ?? (show(result.actual) || 'no answer')}`}
            </Typography>
            {result && (
              <Typography variant="caption" color="text.secondary">
                Decided by: {decidedBy(result)}
              </Typography>
            )}
          </Paper>
        );
      })}
      {examples.length === 0 && <Alert severity="warning">This version has no examples.</Alert>}
    </Stack>
  );
}

/* ------------------------------ record ------------------------------ */

function VersionRecord({ view }: { view: PolicyVersionView }) {
  const { version, extraction } = view;
  const deployed: { id: string; name: string; engineVersion: number }[] = version.deployed ? JSON.parse(version.deployed) : [];
  const rows: [string, string | null][] = [
    ['Document', `${version.fileName} (version ${version.version}${version.documentVersion ? `, printed version ${version.documentVersion}` : ''})`],
    ['Document fingerprint (SHA-256)', version.fileHash],
    ['Effective date', version.effectiveDate],
    ['What changed', version.changeNote],
    ['Added by', `${version.uploadedBy ?? ''} on ${when(version.uploadedAt)}`],
    ['Read by', extraction ? (extraction.extractor === 'sample' ? 'Sample rules (no language model configured)' : extraction.extractor) : null],
    ['Maker', version.maker ? `${version.maker}${version.submittedAt ? `, submitted ${when(version.submittedAt)}` : ''}` : null],
    ['Checker', version.checker ? `${version.checker}, decided ${when(version.decidedAt)}` : null],
    ['Review comment', version.reviewComment],
    ['Deployed', version.deployedAt ? `${when(version.deployedAt)}, deployment ${version.deploymentId}` : null],
    ['Tables on the engine', deployed.length ? deployed.map((d) => `${d.name} (${d.id}) engine version ${d.engineVersion}`).join('; ') : null],
    ['Review case', version.caseId]
  ];
  return (
    <Box sx={{ p: 2 }} data-testid="policy-record">
      {extraction?.summary && (
        <Typography variant="body2" sx={{ mb: 1.5 }}>
          {extraction.summary}
        </Typography>
      )}
      <Table size="small">
        <TableBody>
          {rows
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <TableRow key={label}>
                <TableCell sx={{ width: 240, color: 'text.secondary' }}>{label}</TableCell>
                <TableCell sx={{ wordBreak: 'break-all' }}>{value}</TableCell>
              </TableRow>
            ))}
        </TableBody>
      </Table>
      {extraction && extraction.inputs.length > 0 && (
        <>
          <Typography variant="subtitle2" sx={{ mt: 2, mb: 0.5 }}>
            Facts the rules are given
          </Typography>
          <Table size="small">
            <TableBody>
              {extraction.inputs.map((input) => (
                <TableRow key={input.name}>
                  <TableCell sx={{ width: 240, fontFamily: 'monospace', fontSize: 12.5 }}>
                    {input.name} ({input.type})
                  </TableCell>
                  <TableCell>{input.description ?? input.label}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </Box>
  );
}

function Loading() {
  return (
    <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
      <CircularProgress />
    </Box>
  );
}

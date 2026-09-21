import { useEffect, useRef, useState } from 'react';
import { Box, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import DmnModeler from 'dmn-js/lib/Modeler';
import 'dmn-js/dist/assets/diagram-js.css';
import 'dmn-js/dist/assets/dmn-js-shared.css';
import 'dmn-js/dist/assets/dmn-js-drd.css';
import 'dmn-js/dist/assets/dmn-js-decision-table.css';
import 'dmn-js/dist/assets/dmn-js-decision-table-controls.css';
import 'dmn-js/dist/assets/dmn-js-literal-expression.css';
import 'dmn-js/dist/assets/dmn-font/css/dmn-embedded.css';
import { EditorFrame } from './EditorFrame';
import { deployDecision, latestSource, testDecision, type DecisionTestCase, type DecisionTestResult } from '../api/models';
import approvalAuthorityXml from '../../../usecases/credit-approval-routing/dmn/approval-authority.dmn?raw';
import approvalAuthorityCases from '../../../usecases/credit-approval-routing/tests/approval-authority.tests.json';

const DECISION_KEY = 'approvalAuthority';
const FILE_NAME = 'approval-authority.dmn';

export function RulesEditor() {
  const container = useRef<HTMLDivElement>(null);
  const modeler = useRef<DmnModeler | null>(null);
  const [results, setResults] = useState<DecisionTestResult[] | null>(null);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);

  useEffect(() => {
    const instance = new DmnModeler({ container: container.current! });
    modeler.current = instance;
    // Reopen what was last deployed, or the use case's starting file
    latestSource('DMN', DECISION_KEY)
      .catch(() => null)
      .then((xml) => instance.importXML(xml ?? approvalAuthorityXml))
      .then(() => {
        // Open the table itself rather than the (empty) requirements diagram
        const table = instance.getViews().find((view) => view.type === 'decisionTable');
        if (table) {
          instance.open(table);
        }
      });
    return () => instance.destroy();
  }, []);

  const currentXml = async () => (await modeler.current!.saveXML({ format: true })).xml;

  const runTests = async () => {
    setTesting(true);
    setTestError(null);
    try {
      setResults(await testDecision(await currentXml(), approvalAuthorityCases as DecisionTestCase[]));
    } catch (e) {
      setResults(null);
      setTestError(e instanceof Error ? e.message : String(e));
    } finally {
      setTesting(false);
    }
  };

  const deploy = async () => {
    const { model, changes } = await deployDecision(FILE_NAME, await currentXml());
    return `Deployed version ${model.version}. New requests use it immediately; ${changes.length} cell(s) were translated for the engine.`;
  };

  const passed = results?.filter((r) => r.passed).length ?? 0;

  return (
    <EditorFrame
      title="Approval Authority Rules"
      hint={'Each row is a rule, checked top to bottom. Lists like "BB","B" and ranges like [1..5] are fine. Run the tests, then deploy.'}
      onDeploy={deploy}
      actions={
        <Button variant="outlined" onClick={runTests} disabled={testing}>
          {testing ? 'Running…' : `Run tests (${approvalAuthorityCases.length})`}
        </Button>
      }
      footer={
        (results || testError) && (
          <Paper variant="outlined" sx={{ p: 1.5, maxHeight: 220, overflow: 'auto' }}>
            {testError && (
              <Typography color="error" variant="body2">
                {testError}
              </Typography>
            )}
            {results && (
              <Stack spacing={0.75}>
                <Typography variant="subtitle2">
                  {passed} of {results.length} test cases pass
                </Typography>
                {results.map((r) => (
                  <Stack key={r.name} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <Chip size="small" color={r.passed ? 'success' : 'error'} label={r.passed ? 'pass' : 'fail'} />
                    <Typography variant="body2" sx={{ flexGrow: 1 }}>
                      {r.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
                      {r.error ?? JSON.stringify(r.actual)}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            )}
          </Paper>
        )
      }
    >
      <Box ref={container} sx={{ height: '100%', overflow: 'auto' }} />
    </EditorFrame>
  );
}

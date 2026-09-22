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
import { ModelPicker } from './ModelPicker';
import { deployDecision, latestSource, testDecision, type DecisionTestResult } from '../api/models';
import { ALL_DECISIONS, type DecisionModel } from '../usecases/catalog';

interface RulesEditorProps {
  /** Rules table to open first (for example when coming from a rules task in the process editor) */
  initialKey?: string;
}

export function RulesEditor({ initialKey }: RulesEditorProps) {
  const container = useRef<HTMLDivElement>(null);
  const modeler = useRef<DmnModeler | null>(null);
  const [model, setModel] = useState<DecisionModel>(ALL_DECISIONS.find((d) => d.key === initialKey) ?? ALL_DECISIONS[0]);
  const [results, setResults] = useState<DecisionTestResult[] | null>(null);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);

  useEffect(() => {
    const instance = new DmnModeler({ container: container.current! });
    modeler.current = instance;
    return () => instance.destroy();
  }, []);

  useEffect(() => {
    const instance = modeler.current!;
    let cancelled = false;
    setResults(null);
    setTestError(null);
    // Reopen what was last deployed, or the use case's starting file
    latestSource('DMN', model.key)
      .catch(() => null)
      .then((xml) => (cancelled ? null : instance.importXML(xml ?? model.xml)))
      .then((result) => {
        if (!result) return;
        // Open the table itself rather than the (empty) requirements diagram
        const table = instance.getViews().find((view) => view.type === 'decisionTable');
        if (table) {
          instance.open(table);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [model]);

  const currentXml = async () => (await modeler.current!.saveXML({ format: true })).xml;

  const runTests = async () => {
    setTesting(true);
    setTestError(null);
    try {
      setResults(await testDecision(await currentXml(), model.tests));
    } catch (e) {
      setResults(null);
      setTestError(e instanceof Error ? e.message : String(e));
    } finally {
      setTesting(false);
    }
  };

  const deploy = async () => {
    const { model: deployed, changes } = await deployDecision(model.fileName, await currentXml());
    return `Deployed version ${deployed.version}. New cases use it immediately; ${changes.length} cell(s) were translated for the engine.`;
  };

  const passed = results?.filter((r) => r.passed).length ?? 0;

  return (
    <EditorFrame
      title={model.name}
      hint={model.hint + ' Lists like "BB","B" and ranges like [1..5] are fine. Run the tests, then deploy.'}
      onDeploy={deploy}
      actions={
        <>
          <ModelPicker label="Rules table" models={ALL_DECISIONS} value={model} onChange={setModel} />
          <Button variant="outlined" onClick={runTests} disabled={testing}>
            {testing ? 'Running…' : `Run tests (${model.tests.length})`}
          </Button>
        </>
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

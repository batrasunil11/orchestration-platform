// The rules file of a policy as a graph (which table feeds which, and the facts each reads), and the
// editor a maker corrects the tables in. Both are dmn-js on the same DMN file the engine runs.
import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import DmnModeler from 'dmn-js/lib/Modeler';
import DmnViewer from 'dmn-js/lib/NavigatedViewer';
import 'dmn-js/dist/assets/diagram-js.css';
import 'dmn-js/dist/assets/dmn-js-shared.css';
import 'dmn-js/dist/assets/dmn-js-drd.css';
import 'dmn-js/dist/assets/dmn-js-decision-table.css';
import 'dmn-js/dist/assets/dmn-js-decision-table-controls.css';
import 'dmn-js/dist/assets/dmn-js-literal-expression.css';
import 'dmn-js/dist/assets/dmn-font/css/dmn-embedded.css';

interface GraphProps {
  xml: string;
  /** A table in the graph was clicked */
  onOpenTable: (tableId: string) => void;
}

/** Read-only graph: decisions as boxes, facts as rounded boxes, arrows from what is needed to what needs it */
export function PolicyGraph({ xml, onOpenTable }: GraphProps) {
  const container = useRef<HTMLDivElement>(null);
  const open = useRef(onOpenTable);
  open.current = onOpenTable;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const viewer = new DmnViewer({ container: container.current! });
    let gone = false;
    viewer
      .importXML(xml)
      .then(async () => {
        if (gone) return;
        const drd = viewer.getViews().find((view) => view.type === 'drd');
        if (drd) await viewer.open(drd);
        const active = viewer.getActiveViewer();
        // fit once the panel has its size; a panel still being laid out has none to fit into
        const fit = () => {
          const box = container.current?.getBoundingClientRect();
          if (gone || !box || box.width < 50 || box.height < 50) return;
          active?.get<{ zoom: (level: string, center?: string) => void }>('canvas').zoom('fit-viewport', 'auto');
        };
        requestAnimationFrame(fit);
        active?.get<{ on: (event: string, handler: (e: { element: { id: string; type: string } }) => void) => void }>('eventBus').on('element.click', (e) => {
          if (e.element.type === 'dmn:Decision') open.current(e.element.id);
        });
      })
      .catch((e: Error) => !gone && setError(e.message));
    return () => {
      gone = true;
      viewer.destroy();
    };
  }, [xml]);

  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {error && <Alert severity="error">The rules file could not be drawn: {error}</Alert>}
      <Typography variant="caption" color="text.secondary" sx={{ px: 1, pt: 0.5 }}>
        Arrows run from what a table needs to the table that needs it; the final answer is at the top. Click a table to read its rules.
      </Typography>
      <Box ref={container} data-testid="policy-graph" sx={{ flexGrow: 1, minHeight: 360, '& .dmn-drd-container': { height: '100%' }, '& .drill-down-overlay, & .dmn-definitions': { display: 'none' } }} />
    </Box>
  );
}

interface EditorProps {
  xml: string;
  title: string;
  onClose: () => void;
  /** Saves the edited file; rejects with the reason when the platform refuses it */
  onSave: (xml: string) => Promise<void>;
}

/** The full editor: the graph, and each table by double-clicking it (or through the overview on the left) */
export function PolicyRulesEditor({ xml, title, onClose, onSave }: EditorProps) {
  const container = useRef<HTMLDivElement>(null);
  const modeler = useRef<DmnModeler | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // the dialog's content is mounted a tick after the dialog opens: attach once the container exists
  const attach = (node: HTMLDivElement | null) => {
    (container as { current: HTMLDivElement | null }).current = node;
    if (!node || modeler.current) return;
    const instance = new DmnModeler({ container: node });
    modeler.current = instance;
    instance
      .importXML(xml)
      .then(async () => {
        const table = instance.getViews().find((view) => view.type === 'decisionTable');
        if (table) await instance.open(table);
      })
      .catch((e: Error) => setError(e.message));
  };

  useEffect(
    () => () => {
      modeler.current?.destroy();
      modeler.current = null;
    },
    []
  );

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const { xml: edited } = await modeler.current!.saveXML({ format: true });
      await onSave(edited);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open fullScreen onClose={onClose}>
      <DialogTitle>Edit the rules of {title}</DialogTitle>
      <DialogContent dividers sx={{ p: 0, display: 'flex', flexDirection: 'column' }}>
        {error && <Alert severity="error">{error}</Alert>}
        <Alert severity="info" sx={{ borderRadius: 0 }}>
          Switch between tables with the view tabs below the table. Keep the clause in each rule's annotation (for example §5.2(b)): it is how reviewers trace a rule to the document.
        </Alert>
        <Box ref={attach} data-testid="policy-rules-editor" sx={{ flexGrow: 1, minHeight: 0, '& .dmn-js-parent': { height: '100%' } }} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          Discard changes
        </Button>
        <Button variant="contained" onClick={save} disabled={busy} data-testid="policy-rules-save">
          Save rules
        </Button>
      </DialogActions>
    </Dialog>
  );
}

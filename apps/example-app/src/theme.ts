// The look of the application. To use a design system that wraps MUI, replace this theme with the one it
// exports (or wrap <App /> in its provider in main.tsx): the platform's forms and dashboards are plain MUI
// components and follow whatever theme is around them.
import { createTheme } from '@mui/material/styles';

export const theme = createTheme({
  palette: {
    primary: { main: '#1f4e79' },
    secondary: { main: '#c8102e' },
    background: { default: '#f5f7fa' }
  },
  shape: { borderRadius: 6 },
  typography: { fontFamily: 'Roboto, system-ui, sans-serif', h6: { fontWeight: 600 } },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiPaper: { defaultProps: { elevation: 0 } }
  }
});

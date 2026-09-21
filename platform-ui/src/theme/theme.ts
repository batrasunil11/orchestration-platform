import { createTheme } from '@mui/material/styles';

// The only place the look and feel is defined. Swap this file for the
// organisation's MUI design-system theme and the rest of the UI follows.
export const theme = createTheme({
  palette: {
    primary: { main: '#005daa' },
    secondary: { main: '#ffd200' },
    background: { default: '#f5f6f8' }
  },
  shape: { borderRadius: 6 },
  typography: { fontSize: 14 }
});

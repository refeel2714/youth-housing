import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { initAccount } from './account/store';
import { TabLayout } from './components/Layout';
import { Calendar } from './pages/Calendar';
import { ComplexDetail } from './pages/ComplexDetail';
import { Diagnose } from './pages/Diagnose';
import { DiagnoseResult } from './pages/DiagnoseResult';
import { NoticeDetail } from './pages/NoticeDetail';
import { Privacy, Terms } from './pages/Legal';
import { NoticeList } from './pages/NoticeList';
import { Settings } from './pages/Settings';
import { Watch } from './pages/Watch';
import './styles.css';

initAccount();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route element={<TabLayout />}>
          <Route path="/" element={<Calendar />} />
          <Route path="/notices" element={<NoticeList />} />
          <Route path="/watch" element={<Watch />} />
          <Route path="/diagnose" element={<Diagnose />} />
          <Route path="/diagnose/result" element={<DiagnoseResult />} />
        </Route>
        <Route path="/notices/:id" element={<NoticeDetail />} />
        <Route path="/complexes/:id" element={<ComplexDetail />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);

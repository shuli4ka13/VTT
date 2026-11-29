import { Route, Routes, Navigate } from 'react-router';
import { Catalog, ModuleCardPage } from '../screens/catalog/catalog.tsx';

export default function CatalogApp() {
  return (
    <Routes>
      <Route index element={<Catalog />} />
      <Route path=":author/:name" element={<ModuleCardPage />} />
      <Route path="*" element={<Navigate to="/play/modules" replace />} />
    </Routes>
  );
}

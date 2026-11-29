import { Route, Routes, Navigate } from 'react-router';
import { Workshop } from '../screens/workshop/workshop.tsx';
import { ModuleForm } from '../screens/workshop/module-form.tsx';

export default function WorkshopApp() {
  return (
    <Routes>
      <Route index element={<Workshop />} />
      <Route path=":author/:name" element={<ModuleForm />} />
      <Route path="*" element={<Navigate to="/author/modules" replace />} />
    </Routes>
  );
}

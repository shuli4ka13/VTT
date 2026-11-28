import { useEffect } from 'react';
import { Route, Routes, Navigate, useNavigate } from 'react-router';
import { SheetScreen } from '../screens/play/sheet.tsx';
import { TableScreen } from '../screens/play/table.tsx';
import { listenToRoom, useRoom } from '../store/room.ts';
import { PendingBar } from '../screens/play/pending-bar.tsx';

export default function PlayApp() {

  useEffect(() => { listenToRoom(); }, []);
  const filling = useRoom(s => s.filling);
  const solo = useRoom(s => s.room?.solo === true);
  const home = solo ? 'sheet' : 'table';
  const go = useNavigate();
  useEffect(() => { if (filling) go('/play/sheet'); }, [filling, go]);

  return (
    <>
      <PendingBar />
      <Routes>
        <Route index element={<Navigate to={home} replace />} />
        <Route path="sheet" element={<SheetScreen />} />
        <Route path="table" element={solo ? <Navigate to="/play/sheet" replace /> : <TableScreen />} />
        <Route path="*" element={<Navigate to={home} replace />} />
      </Routes>
    </>
  );
}

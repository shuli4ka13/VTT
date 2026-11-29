import { useEffect, useRef } from 'react';
import { Route, Routes, Navigate, useNavigate } from 'react-router';
import { SheetScreen } from '../screens/play/sheet.tsx';
import { TableScreen } from '../screens/play/table.tsx';
import { listenToRoom, useRoom } from '../store/room.ts';
import { PendingBar } from '../screens/play/pending-bar.tsx';
import { AimProvider } from '../screens/play/aim.tsx';
import { BottomBar } from '../screens/play/bar.tsx';
import { useNarrow } from '../ui/narrow.ts';

export default function PlayApp() {

  useEffect(() => { listenToRoom(); }, []);
  const filling = useRoom(s => s.filling);
  const room = useRoom(s => s.room);
  const solo = room?.solo === true;
  const home = solo ? 'sheet' : 'table';
  const go = useNavigate();
  const narrow = useNarrow();
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => { if (filling) goRef.current('/play/sheet'); }, [filling]);

  return (
    <AimProvider>
      <PendingBar />
      <Routes>
        <Route index element={<Navigate to={home} replace />} />
        <Route path="sheet" element={<SheetScreen />} />
        <Route path="table" element={solo ? <Navigate to="/play/sheet" replace /> : <TableScreen />} />
        <Route path="*" element={<Navigate to={home} replace />} />
      </Routes>
      {narrow && room && !solo ? <BottomBar room={room} /> : null}
    </AimProvider>
  );
}

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from './store/authStore';
import { Layout } from './components/Layout';
import { ToastContainer } from './components/Toast';
import { useToastStore } from './components/Toast';
import { connectAdminSocket, disconnectAdminSocket } from './realtime/socket';
import { LoginEntry } from '../../UacLogin';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Users from './pages/Users';
import UserDetail from './pages/UserDetail';
import Tasks from './pages/Tasks';
import Groups from './pages/Groups';
import Announcements from './pages/Announcements';
import Logs from './pages/Logs';
import Settings from './pages/Settings';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((state) => state.token);
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function AdminRealtimeBridge() {
  const token = useAuthStore((state) => state.token);
  const addToast = useToastStore((state) => state.addToast);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!token) {
      disconnectAdminSocket();
      return;
    }

    const socket = connectAdminSocket(token);
    if (!socket) return;

    const handleAnnouncement = (payload: { title?: string }) => {
      if (payload?.title) {
        addToast(`实时公告：${payload.title}`, 'info');
      }
      queryClient.invalidateQueries({ queryKey: ['announcements'] });
    };

    socket.on('announcement:published', handleAnnouncement);

    return () => {
      socket.off('announcement:published', handleAnnouncement);
    };
  }, [token, addToast, queryClient]);

  return null;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename="/console">
        <Routes>
          <Route path="/login" element={<LoginEntry target="admin"><Login /></LoginEntry>} />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AdminRealtimeBridge />
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="users" element={<Users />} />
            <Route path="users/:id" element={<UserDetail />} />
            <Route path="tasks" element={<Tasks />} />
            <Route path="groups" element={<Groups />} />
            <Route path="announcements" element={<Announcements />} />
            <Route path="logs" element={<Logs />} />
            <Route path="settings" element={<Settings />} />
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
      <ToastContainer />
    </QueryClientProvider>
  );
}

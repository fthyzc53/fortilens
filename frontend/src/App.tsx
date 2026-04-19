import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from './store/authStore'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Reports from './pages/Reports'
import Security from './pages/Security'
import Logs from './pages/Logs'
import Devices from './pages/Devices'
import AlertRules from './pages/AlertRules'
import Users from './pages/Users'
import TrafficAnalysis from './pages/TrafficAnalysis'
import VPNMonitor from './pages/VPNMonitor'
import PolicyAnalysis from './pages/PolicyAnalysis'
import AppControl from './pages/AppControl'
import WebFilter from './pages/WebFilter'
import HostDetail from './pages/HostDetail'
import GeoThreatMap from './pages/GeoThreatMap'
import UserDetail from './pages/UserDetail'
import IOCScanner from './pages/IOCScanner'
import ComplianceReports from './pages/ComplianceReports'
import TopDomains from './pages/TopDomains'
import LiveDashboard from './pages/LiveDashboard'

function PrivateRoute({ children, adminOnly = false }: { children: React.ReactNode; adminOnly?: boolean }) {
  const { accessToken, role } = useAuthStore()
  if (!accessToken) return <Navigate to="/login" replace />
  if (adminOnly && role !== 'admin') return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/*" element={
          <PrivateRoute>
            <Layout>
              <Routes>
                <Route path="/"            element={<Dashboard />} />
                <Route path="/reports"     element={<Reports />} />
                <Route path="/security"    element={<Security />} />
                <Route path="/traffic"     element={<TrafficAnalysis />} />
                <Route path="/vpn"         element={<VPNMonitor />} />
                <Route path="/policy"      element={<PolicyAnalysis />} />
                <Route path="/app-control" element={<AppControl />} />
                <Route path="/web-filter"  element={<WebFilter />} />
                <Route path="/geo"         element={<GeoThreatMap />} />
                <Route path="/logs"        element={<Logs />} />
                <Route path="/host/:ip"    element={<HostDetail />} />
                <Route path="/user/:username" element={<UserDetail />} />
                <Route path="/ioc"         element={<IOCScanner />} />
                <Route path="/domains"    element={<TopDomains />} />
                <Route path="/compliance" element={<ComplianceReports />} />
                <Route path="/live"       element={<LiveDashboard />} />
                <Route path="/devices"     element={<PrivateRoute adminOnly><Devices /></PrivateRoute>} />
                <Route path="/alerts"      element={<PrivateRoute adminOnly><AlertRules /></PrivateRoute>} />
                <Route path="/users"       element={<PrivateRoute adminOnly><Users /></PrivateRoute>} />
              </Routes>
            </Layout>
          </PrivateRoute>
        } />
      </Routes>
    </BrowserRouter>
  )
}

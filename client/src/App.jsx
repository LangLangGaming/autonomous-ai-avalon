import { useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import { Activity, Database, Radio } from 'lucide-react'

function App() {
  const [health, setHealth] = useState(null)
  const [socketStatus, setSocketStatus] = useState('connecting')

  useEffect(() => {
    fetch('/api/health')
      .then((response) => response.json())
      .then(setHealth)
      .catch(() => setHealth({ status: 'error' }))

    const socket = io()
    socket.on('connect', () => setSocketStatus('connected'))
    socket.on('disconnect', () => setSocketStatus('disconnected'))
    socket.on('foundation:status', () => setSocketStatus('connected'))
    return () => socket.disconnect()
  }, [])

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-3xl items-center px-6">
        <section className="w-full rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-2xl">
          <div className="mb-8 flex items-center gap-3">
            <Activity className="text-cyan-400" aria-hidden="true" />
            <h1 className="text-2xl font-semibold">Avalon Development Foundation</h1>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <StatusCard icon={Radio} label="Socket.IO" value={socketStatus} />
            <StatusCard icon={Database} label="Backend" value={health?.status === 'ok' ? 'connected' : health?.status === 'error' ? 'error' : 'checking'} />
          </div>
          <pre className="mt-6 overflow-auto rounded-lg bg-slate-950 p-4 text-sm text-cyan-300">
            {JSON.stringify(health, null, 2)}
          </pre>
        </section>
      </div>
    </main>
  )
}

function StatusCard({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
      <Icon className="text-slate-400" aria-hidden="true" />
      <div>
        <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
        <div className="font-medium capitalize">{value}</div>
      </div>
    </div>
  )
}

export default App

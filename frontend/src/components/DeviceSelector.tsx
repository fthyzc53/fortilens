import { useEffect, useState } from 'react'
import { Monitor, ChevronDown } from 'lucide-react'
import api from '../api/client'
import { useDeviceStore } from '../store/deviceStore'

interface Device {
  device_id: string
  display_name: string
  location: string | null
  online: boolean
  ha_role: 'primary' | 'secondary' | null
}

export default function DeviceSelector() {
  const [devices, setDevices] = useState<Device[]>([])
  const { selectedDevice, setDevice } = useDeviceStore()

  useEffect(() => {
    api.get('/devices').then(r => setDevices(r.data)).catch(() => {})
  }, [])

  const grouped: Record<string, Device[]> = {}
  const ungrouped: Device[] = []
  for (const d of devices) {
    if (d.location) {
      grouped[d.location] = grouped[d.location] ?? []
      grouped[d.location].push(d)
    } else {
      ungrouped.push(d)
    }
  }
  const locations = Object.keys(grouped).sort()

  return (
    <div className="relative flex items-center">
      <Monitor size={14} className="absolute left-3 text-ink-400 pointer-events-none" />
      <select
        value={selectedDevice ?? ''}
        onChange={e => setDevice(e.target.value || null)}
        className="appearance-none bg-slate-50 border border-slate-200 text-sm text-ink-200 rounded-lg pl-9 pr-9 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#DC2626]/40 focus:border-[#DC2626] hover:bg-slate-100 transition-colors cursor-pointer min-w-[200px]"
      >
        <option value=''>Tüm Cihazlar</option>
        {locations.map(loc => (
          <optgroup key={loc} label={loc}>
            {grouped[loc].map(d => (
              <option key={d.device_id} value={d.device_id}>
                {d.online ? '●' : '○'} {d.display_name}
                {d.ha_role === 'primary' ? ' [Active]' : d.ha_role === 'secondary' ? ' [Standby]' : ''}
              </option>
            ))}
          </optgroup>
        ))}
        {ungrouped.map(d => (
          <option key={d.device_id} value={d.device_id}>
            {d.online ? '●' : '○'} {d.display_name}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="absolute right-3 text-ink-400 pointer-events-none" />
    </div>
  )
}

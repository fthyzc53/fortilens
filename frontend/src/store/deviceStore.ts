import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface DeviceState {
  selectedDevice: string | null   // null = tüm cihazlar
  setDevice: (id: string | null) => void
}

export const useDeviceStore = create<DeviceState>()(
  persist(
    (set) => ({
      selectedDevice: null,
      setDevice: (selectedDevice) => set({ selectedDevice }),
    }),
    { name: 'fortilens-device' }
  )
)

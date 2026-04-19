import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface AuthState {
  accessToken: string | null
  refreshToken: string | null
  role: string | null
  username: string | null
  setTokens: (access: string, refresh: string, role: string) => void
  setUsername: (username: string) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      role: null,
      username: null,
      setTokens: (accessToken, refreshToken, role) => set({ accessToken, refreshToken, role }),
      setUsername: (username) => set({ username }),
      logout: () => set({ accessToken: null, refreshToken: null, role: null, username: null }),
    }),
    { name: 'fortilens-auth' }
  )
)

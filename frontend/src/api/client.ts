import axios from 'axios'
import { useAuthStore } from '../store/authStore'
import { useDeviceStore } from '../store/deviceStore'

const api = axios.create({ baseURL: '/api' })

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken
  if (token) config.headers.Authorization = `Bearer ${token}`

  // Cihaz filtresi — GET isteklerine device_id ekle (/devices ve /auth hariç)
  const url = config.url ?? ''
  if (config.method === 'get' && !url.startsWith('/devices') && !url.startsWith('/auth')) {
    const selectedDevice = useDeviceStore.getState().selectedDevice
    if (selectedDevice) {
      config.params = { ...config.params, device_id: selectedDevice }
    }
  }

  return config
})

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    if (err.response?.status === 401) {
      const { refreshToken, setTokens, logout } = useAuthStore.getState()
      if (refreshToken) {
        try {
          const res = await axios.post('/api/auth/refresh', { refresh_token: refreshToken })
          setTokens(res.data.access_token, res.data.refresh_token, res.data.role)
          err.config.headers.Authorization = `Bearer ${res.data.access_token}`
          return api(err.config)
        } catch {
          logout()
        }
      } else {
        logout()
      }
    }
    return Promise.reject(err)
  }
)

export default api

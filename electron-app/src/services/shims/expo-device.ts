const Device = {
  isDevice: true,
  brand: 'Microsoft',
  manufacturer: 'Microsoft Corporation',
  modelName: 'Windows PC',
  osName: 'Windows',
  osVersion: '10.0',
  osBuildId: '',
  osInternalBuildId: '',
  deviceName: '',
  deviceYearClass: 0,
  totalMemory: 0,
  supportedCpuArchitectures: [],
  isRootedExperimentalAsync: async () => false,
  getDeviceTypeAsync: async () => 1,
  getDeviceType: () => 1,
  DeviceType: { DESKTOP: 1, PHONE: 2, TABLET: 3 },
}

export default Device
export { Device }
export const isDevice = Device.isDevice

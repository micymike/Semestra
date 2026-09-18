import { Platform } from 'react-native';

const PROD_URL = 'https://api.semestra.co.ke';

const DEV_URL = Platform.OS === 'web'
  ? 'http://localhost:3001'
  : 'http://192.168.1.100:3001';

export const BACKEND_URL = __DEV__ ? DEV_URL : PROD_URL;
export const FILE_EXTRACTION_URL = BACKEND_URL;

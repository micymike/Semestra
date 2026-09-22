import { storage } from './storage';

export interface InviteLinkData {
  code: string;
  source: 'playstore' | 'direct' | 'manual';
}

export class InviteLinkHandler {
  static async saveInviteCode(code: string, source: 'playstore' | 'direct' | 'manual' = 'manual'): Promise<void> {
    try {
      const inviteData: InviteLinkData = {
        code: code.toUpperCase(),
        source
      };
      
      await storage.saveData('pending_invite_code', inviteData);
    } catch (error) {
      console.error('Error saving invite code:', error);
    }
  }

  static async getPendingInviteCode(): Promise<InviteLinkData | null> {
    try {
      const data = await storage.getData<InviteLinkData>('pending_invite_code');
      return data;
    } catch (error) {
      console.error('Error getting pending invite code:', error);
      return null;
    }
  }

  static async clearPendingInviteCode(): Promise<void> {
    try {
      await storage.saveData('pending_invite_code', null);
    } catch (error) {
      console.error('Error clearing pending invite code:', error);
    }
  }

  static generateInviteMessage(code: string): string {
    const playStoreLink = 'https://play.google.com/store/apps/details?id=com.semestra.app';
    
    return `Join my class on Semestra!\n\n1. Download the app: ${playStoreLink}\n2. Login and use class code: ${code}\n\nSee you in class!`;
  }

  static parseInviteFromUrl(url: string): string | null {
    // Handle custom URL schemes like semestra://join/A13U
    if (url.includes('semestra://join/')) {
      const code = url.split('semestra://join/')[1]?.toUpperCase();
      return code || null;
    }
    
    // Handle universal links like https://semestra.app/join/A13U
    if (url.includes('/join/')) {
      const code = url.split('/join/')[1]?.toUpperCase();
      return code || null;
    }
    
    return null;
  }
}

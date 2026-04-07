import { Linking } from 'react-native';
import { supabase } from './supabase-client';

/**
 * Handles OAuth deep links for Google Sign-In
 */
export class OAuthHandler {
  private static instance: OAuthHandler;
  private urlListener: any = null;

  private constructor() {}

  static getInstance(): OAuthHandler {
    if (!OAuthHandler.instance) {
      OAuthHandler.instance = new OAuthHandler();
    }
    return OAuthHandler.instance;
  }

  /**
   * Initialize deep linking for OAuth callbacks
   */
  initialize() {
    // Handle initial URL if app was opened from OAuth
    this.handleInitialUrl();

    // Listen for future OAuth URLs
    this.urlListener = Linking.addEventListener('url', this.handleUrl.bind(this));
  }

  /**
   * Cleanup listeners
   */
  cleanup() {
    if (this.urlListener) {
      this.urlListener.remove();
    }
  }

  /**
   * Handle URL when app opens from OAuth
   */
  private async handleInitialUrl() {
    try {
      const url = await Linking.getInitialURL();
      if (url) {
        await this.handleUrl({ url });
      }
    } catch (error) {
      console.warn('[OAuth] Failed to get initial URL:', error);
    }
  }

  /**
   * Process OAuth callback URL
   */
  private async handleUrl(event: { url: string }) {
    const { url } = event;
    console.log('[OAuth] Received URL:', url);

    if (url.startsWith('semestra://auth')) {
      try {
        // 1. Extract the tokens from the URL hash (#)
        // Supabase's getSession() might not catch the URL automatically on all platforms
        const accessToken = this.getQueryParam(url, 'access_token');
        const refreshToken = this.getQueryParam(url, 'refresh_token');

        if (accessToken && refreshToken) {
          const { data, error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

          if (error) throw error;
          
          console.log('[OAuth] Session successfully established');
        } else {
          console.warn('[OAuth] No tokens found in URL');
        }
      } catch (error) {
        console.error('[OAuth] Processing error:', error);
      }
    }
  }

  /**
   * Helper to extract params from the URL hash
   */
  private getQueryParam(url: string, param: string): string {
    const regex = new RegExp(`[#&]${param}=([^&]*)`);
    const match = url.match(regex);
    return match ? decodeURIComponent(match[1]) : '';
  }
}

export const oauthHandler = OAuthHandler.getInstance();

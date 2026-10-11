class WebPaywallManager {
  private visible = false;
  private listeners: ((visible: boolean) => void)[] = [];
  private resolver: ((result: boolean) => void) | null = null;

  show(): Promise<boolean> {
    return new Promise((resolve) => {
      this.resolver = resolve;
      this.visible = true;
      this.notify();
    });
  }

  hide(result: boolean) {
    this.visible = false;
    this.notify();
    if (this.resolver) {
      this.resolver(result);
      this.resolver = null;
    }
  }

  subscribe(listener: (visible: boolean) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    this.listeners.forEach((l) => l(this.visible));
  }
}

export const webPaywallManager = new WebPaywallManager();
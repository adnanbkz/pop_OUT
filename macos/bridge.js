// Adapt the desktop window's existing commands to the bundled WebKit view.
(() => {
  const handlers = new Map();
  const invoke = (command, args = {}) => window.webkit.messageHandlers.desktop.postMessage({ command, args });
  const appWindow = {
    setTitle: title => invoke('title', { title }),
    requestUserAttention: attention => invoke('attention', { wanted: attention !== null }),
    onCloseRequested: async handler => handlers.set('close', handler),
  };
  window.__TAURI__ = {
    core: { invoke },
    event: { listen: async (name, handler) => handlers.set(name, handler) },
    window: { getCurrentWindow: () => appWindow },
  };
  window.desktopEvent = (name, payload) => handlers.get(name)?.({ payload });
})();

// Dormant Contract 43 postMessage bridge (`{ m3: 1 }`) for embedding inside 3miz's TablePage iframe.
// Remains completely inactive unless `?host=<origin>` is supplied (standalone play is unchanged).
// Note: authoritative server command routing awaits P5 (3miz server implementation & Chess ownership).

export function parseHostOrigin(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.origin || url.origin === 'null') return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function createHostLink({
  hostOrigin = null,
  targetWindow = globalThis.window,
  parentWindow = globalThis.window?.parent,
  handlers = {}
} = {}) {
  const origin = parseHostOrigin(hostOrigin);
  if (!origin || !targetWindow?.addEventListener || !parentWindow?.postMessage) {
    return {
      active: false,
      origin: null,
      get serverOffsetMs() { return 0; },
      cmd: () => null,
      endShown: () => false,
      endAction: () => false,
      leave: () => false,
      toast: () => false,
      haptic: () => false,
      requestFullscreen: () => false,
      voiceJoin: () => false,
      destroy: () => {}
    };
  }

  let reqId = 0;
  let serverOffsetMs = 0;

  const post = (msg) => {
    parentWindow.postMessage({ m3: 1, ...msg }, origin);
    return true;
  };

  const onMessage = (event) => {
    // CS-20: strictly accept messages only from parentWindow and the pinned host origin.
    if (event.source !== parentWindow || event.origin !== origin) return;
    const m = event.data;
    if (!m || m.m3 !== 1 || typeof m.type !== 'string') return;

    switch (m.type) {
      case 'init':
        if (Number.isFinite(m.server_offset_ms)) serverOffsetMs = m.server_offset_ms;
        handlers.onInit?.({
          table_id: m.table_id ?? null,
          game_version: m.game_version ?? null,
          replay: Boolean(m.replay),
          me: m.me ?? null,
          participants: Array.isArray(m.participants) ? m.participants : [],
          modes: Array.isArray(m.modes) ? m.modes : [],
          options: m.options ?? {},
          customization: m.customization ?? {},
          packs: Array.isArray(m.packs) ? m.packs : [],
          locale: m.locale === 'fa' || m.locale === 'en' ? m.locale : null,
          dir: m.dir === 'rtl' || m.dir === 'ltr' ? m.dir : null,
          theme: m.theme && typeof m.theme === 'object' ? m.theme : null,
          reduced_motion: typeof m.reduced_motion === 'boolean' ? m.reduced_motion : null,
          sound: typeof m.sound === 'boolean' ? m.sound : null,
          showcase: m.showcase === true,
          server_offset_ms: serverOffsetMs
        });
        post({ type: 'ready', shows_end: true, end_ui: true });
        break;
      case 'state':
        handlers.onState?.(m.env);
        break;
      case 'ack':
        handlers.onAck?.(m);
        break;
      case 'cmd_sent':
        handlers.onCmdSent?.(m.req_id, m.cid);
        break;
      case 'cmd_failed':
        // Defensive listener matching @3miz/game-client/iframe (TablePage snapshot never emits it).
        handlers.onCmdFailed?.(m.req_id, m.code);
        break;
      case 'view_changed':
        handlers.onViewChanged?.(m.view ?? null);
        break;
      case 'participants':
        handlers.onParticipants?.(Array.isArray(m.participants) ? m.participants : []);
        break;
      case 'audio':
        handlers.onAudio?.({ duck: m.duck === true });
        break;
      case 'visibility':
        handlers.onVisibility?.(typeof m.visible === 'boolean' ? m.visible : !m.hidden);
        break;
      case 'resize':
        handlers.onResize?.({ width: m.width, height: m.height });
        break;
      case 'end_actions':
        handlers.onEndActions?.({
          rematch: m.rematch === 'start' || m.rematch === 'join' ? m.rematch : null,
          replay: m.replay === true,
          offer: m.offer && typeof m.offer.sku === 'string' ? m.offer : null,
          new_game: m.new_game === true
        });
        break;
      case 'voice':
        handlers.onVoice?.({
          available: m.available === true,
          in_call: m.in_call === true,
          can_speak: typeof m.can_speak === 'boolean' ? m.can_speak : null,
          members: Array.isArray(m.members) ? m.members.filter((x) => typeof x === 'string') : [],
          speaking: Array.isArray(m.speaking) ? m.speaking.filter((x) => typeof x === 'string') : [],
          muted: m.muted === true
        });
        break;
    }
  };

  targetWindow.addEventListener('message', onMessage);
  post({ type: 'loaded' });

  return {
    active: true,
    origin,
    get serverOffsetMs() { return serverOffsetMs; },
    cmd(cmdType, payload = {}) {
      const id = ++reqId;
      // Wire protocol uses `cmd_type` (TablePage.tsx & iframe.ts), NOT `type`.
      post({ type: 'cmd', cmd_type: cmdType, payload, req_id: id });
      return id;
    },
    endShown: () => post({ type: 'end_shown' }),
    endAction: (action) => post({ type: 'end_action', action }),
    leave: () => post({ type: 'leave' }),
    toast: (textFa, textEn, kind = 'info') => post({ type: 'toast', text_fa: textFa, text_en: textEn, kind }),
    haptic: (kind = 'tap') => post({ type: 'haptic', kind }),
    requestFullscreen: () => post({ type: 'request_fullscreen' }),
    voiceJoin: () => post({ type: 'voice_join' }),
    destroy() {
      targetWindow.removeEventListener?.('message', onMessage);
    }
  };
}

import { studyMemberPath, studyRequest } from './collaborative-study-api';
import { CollaborativeRoom, NO_EFFECT, StudyEffect, StudyMediaOptions } from './collaborative-study-types';
import { StudyEffectProcessor, isEffectActive } from './study-video-effects';

interface MediaResult { sessionId: string; sessionDescription: RTCSessionDescriptionInit; tracks: { mid: string; trackName: string }[] }
export async function gatherStudyIce(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>((resolve, reject) => {
    let settled: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      clearTimeout(timeout); if (settled) clearTimeout(settled);
      pc.removeEventListener('icegatheringstatechange', changed);
      pc.removeEventListener('icecandidate', candidate);
    };
    const changed = () => { if (pc.iceGatheringState === 'complete') { finish(); resolve(); } };
    const candidate = (event: RTCPeerConnectionIceEvent) => {
      const type = event.candidate?.type;
      const usable = type === 'relay' || (type === 'srflx' && pc.getConfiguration().iceTransportPolicy !== 'relay');
      // Gather a short additional batch after a usable route arrives, without
      // waiting for every unreachable fallback server to time out.
      if (usable && !settled) settled = setTimeout(() => { finish(); resolve(); }, 1000);
    };
    const timeout = setTimeout(() => {
      // Some TURN fallback addresses can remain pending after usable candidates
      // arrive. Non-trickle signaling can proceed with the gathered candidates.
      const candidates = (pc.localDescription?.sdp || '').split(/\r?\n/).filter(line => line.startsWith('a=candidate:'));
      const usable = pc.getConfiguration().iceTransportPolicy === 'relay'
        ? candidates.some(line => / typ relay(?: |$)/.test(line)) : candidates.length > 0;
      finish();
      if (usable) resolve();
      else reject(new Error('Network setup timed out. Try a different network.'));
    }, 12000);
    pc.addEventListener('icegatheringstatechange', changed);
    pc.addEventListener('icecandidate', candidate); changed();
  });
}
async function waitStudyConnected(pc: RTCPeerConnection) {
  if (pc.connectionState === 'connected') return;
  await new Promise<void>((resolve, reject) => {
    const finish = () => { clearTimeout(timeout); pc.removeEventListener('connectionstatechange', changed); };
    const changed = () => {
      if (pc.connectionState === 'connected') { finish(); resolve(); }
      else if (['failed', 'closed'].includes(pc.connectionState)) { finish(); reject(new Error('Video could not connect. Please reconnect.')); }
    };
    const timeout = setTimeout(() => { finish(); reject(new Error('Video connection timed out. Please reconnect.')); }, 20000);
    pc.addEventListener('connectionstatechange', changed); changed();
  });
}
/** Browser-only, built-in WebRTC. Each subscriber has its own serialized SDP exchange. */
export class BrowserStudyMedia {
  private publisher?: RTCPeerConnection;
  private receivers = new Map<string, { pc: RTCPeerConnection; publicationId: string; stream: MediaStream }>();
  private stream?: MediaStream;
  private iceServers: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];
  private syncing = false;
  private disposed = false;
  private publishing = false;
  private initialized = false;
  private hasServerMedia = false;
  private generation = 0;
  private effect: StudyEffect = NO_EFFECT;
  private processor = new StudyEffectProcessor();
  constructor(private roomId: string, private memberId: string, private onLocal: (stream: MediaStream | null) => void, private onRemote: (memberId: string, stream: MediaStream | null) => void, private onError: (message: string) => void) {}
  private path(suffix: string) { return studyMemberPath(this.roomId, this.memberId, suffix); }
  private async request<T>(suffix: string, body: unknown = {}): Promise<T> {
    if (this.disposed) throw new Error('Study call has closed.');
    return studyRequest<T>(this.path(suffix), body);
  }
  async initialize() {
    const result = await this.request<{ iceServers: RTCIceServer[] }>('/media/ice');
    this.iceServers = result.iceServers;
    this.initialized = true;
  }
  private peer() {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, bundlePolicy: 'max-bundle' });
    pc.addEventListener('connectionstatechange', () => { if (!this.disposed && pc.connectionState === 'failed') this.onError('Video connection was lost. Use Reconnect to try again.'); });
    return pc;
  }
  private closePeers() {
    this.processor.stop();
    this.publisher?.close(); this.publisher = undefined;
    this.stream?.getTracks().forEach(t => t.stop()); this.stream = undefined; this.onLocal(null);
    this.receivers.forEach(({ pc }, id) => { pc.close(); this.onRemote(id, null); }); this.receivers.clear();
  }
  async start(options: StudyMediaOptions) {
    if (this.publishing || this.disposed) return;
    this.publishing = true; const generation = ++this.generation;
    try {
      this.closePeers();
      if (this.hasServerMedia) await this.request('/media-reset');
      this.hasServerMedia = false;
      if (!options.camera && !options.microphone) return;
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera and microphone require a secure supported browser.');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: options.camera ? { width: { ideal: 640, max: 640 }, height: { ideal: 360, max: 360 }, frameRate: { ideal: 15, max: 15 } } : false,
        audio: options.microphone ? { echoCancellation: true, noiseSuppression: true } : false,
      });
      if (this.disposed || generation !== this.generation) { stream.getTracks().forEach(t => t.stop()); return; }
      this.stream = stream; this.onLocal(stream);
      const pc = this.peer(); this.publisher = pc;
      let outgoing = stream.getTracks();
      const cameraTrack = stream.getVideoTracks()[0];
      if (cameraTrack && isEffectActive(this.effect)) {
        try {
          const processed = await this.processor.prepare(cameraTrack, this.effect) as unknown as MediaStreamTrack;
          if (this.disposed || generation !== this.generation) { stream.getTracks().forEach(t => t.stop()); return; }
          outgoing = outgoing.map(t => (t === cameraTrack ? processed : t));
          this.onLocal(new MediaStream([...outgoing]));
        } catch {
          this.onError('Video effects are unavailable right now. Using your plain camera.');
        }
      }
      const transceivers = outgoing.map(track => pc.addTransceiver(track, { direction: 'sendonly' }));
      await pc.setLocalDescription(await pc.createOffer()); await gatherStudyIce(pc);
      if (this.disposed) return;
      this.hasServerMedia = true;
      const result = await this.request<MediaResult>('/media/publish', {
        sessionDescription: pc.localDescription!.toJSON(),
        tracks: transceivers.map(t => ({ mid: t.mid, trackName: t.sender.track?.kind === 'video' ? 'camera' : 'microphone' })),
      });
      if (this.disposed) return;
      await pc.setRemoteDescription(result.sessionDescription);
      for (const t of transceivers) {
        const params = t.sender.getParameters();
        if (params.encodings?.length) {
          params.encodings.forEach(e => { e.maxBitrate = t.sender.track?.kind === 'video' ? 400000 : 32000; });
          await t.sender.setParameters(params);
        }
      }
      await waitStudyConnected(pc);
      if (!this.disposed) await this.request('/media/ready');
    } catch (error) {
      this.closePeers();
      throw error;
    } finally { this.publishing = false; }
  }
  async toggle(kind: 'video' | 'audio', options: StudyMediaOptions) {
    const track = this.stream?.getTracks().find(t => t.kind === kind);
    if (track) {
      track.enabled = kind === 'video' ? options.camera : options.microphone;
      // The published track is the processed one: mirror mutes onto it.
      if (kind === 'video') {
        const output = this.processor.outputTrack;
        if (output) output.enabled = track.enabled;
      }
    }
    else await this.start(options);
  }
  async setEffect(next: StudyEffect) {
    if (this.disposed) return;
    const previous = this.effect;
    this.effect = next;
    const sender = this.publisher?.getSenders().find(s => s.track && s.track.kind === 'video');
    const camera = this.stream?.getVideoTracks()[0];
    try {
      if (!isEffectActive(next)) {
        if (this.processor.active) {
          await this.processor.disable(sender, camera);
          if (this.stream) this.onLocal(this.stream);
        }
      } else if (this.processor.active) {
        this.processor.retarget(next);
      } else {
        // Stored above; applied when the camera starts.
        if (!sender || !camera) return;
        await this.processor.enable(camera, sender, next);
        const output = this.processor.outputTrack;
        if (output && this.stream) this.onLocal(new MediaStream([output as unknown as MediaStreamTrack, ...this.stream.getAudioTracks()]));
      }
    } catch (error) {
      this.effect = previous;
      throw error;
    }
  }
  async sync(room: CollaborativeRoom) {
    if (this.disposed || !this.initialized || this.syncing || this.publishing) return;
    this.syncing = true; const generation = this.generation;
    try {
      const sources = room.members.filter(m => m.id !== this.memberId && m.publicationId);
      for (const [id, receiver] of this.receivers) {
        if (!sources.some(m => m.id === id && m.publicationId === receiver.publicationId)) {
          receiver.pc.close(); this.receivers.delete(id); this.onRemote(id, null);
        }
      }
      for (const source of sources) {
        if (this.disposed || generation !== this.generation) break;
        if (this.receivers.has(source.id)) continue;
        const pc = this.peer(), stream = new MediaStream();
        this.receivers.set(source.id, { pc, stream, publicationId: source.publicationId! });
        pc.ontrack = event => {
          if (this.disposed || pc.connectionState === 'closed') return;
          stream.addTrack(event.track); this.onRemote(source.id, stream);
        };
        try {
          this.hasServerMedia = true;
          const result = await this.request<MediaResult>('/media/subscribe', { sourceId: source.id });
          if (this.disposed || generation !== this.generation) { pc.close(); break; }
          await pc.setRemoteDescription(result.sessionDescription);
          await pc.setLocalDescription(await pc.createAnswer()); await gatherStudyIce(pc);
          await this.request('/media/answer', { sessionId: result.sessionId, sessionDescription: pc.localDescription!.toJSON() });
          await waitStudyConnected(pc);
        } catch (error) {
          pc.close(); this.receivers.delete(source.id); this.onRemote(source.id, null);
          if (!this.disposed) this.onError(error instanceof Error ? error.message : 'Could not receive video.');
          break;
        }
      }
    } finally { this.syncing = false; }
  }
  stop() { this.disposed = true; ++this.generation; this.closePeers(); this.processor.dispose(); }
}

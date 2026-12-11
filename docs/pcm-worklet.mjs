// Streaming mono linear-PCM capture. Alibaba's input format is signed
// PCM16 little-endian at 16 kHz, not the device's native sample rate.
export const CAPTURE_RATE = 16000;
export const FRAME_SAMPLES = 320;

/**
 * Weighted box downsampler with fractional phase carried across render quanta.
 * A 48 kHz device contributes three samples per output; 44.1 kHz can't be
 * rounded to a fixed integer stride. A box filter is a modest low pass, not a
 * high-fidelity or anti-aliasing reference DSP chain.
 */
export class Pcm16Resampler {
  constructor(inputRate, onFrame, frameSamples = FRAME_SAMPLES) {
    if (!Number.isFinite(inputRate) || inputRate < CAPTURE_RATE || inputRate > 192000 ||
      !Number.isInteger(frameSamples) || frameSamples < 1 || frameSamples > CAPTURE_RATE ||
      typeof onFrame !== 'function') throw new RangeError('Unsupported PCM capture configuration.');
    this.ratio = inputRate / CAPTURE_RATE;
    this.onFrame = onFrame;
    this.frameSamples = frameSamples;
    this.reset();
  }

  reset() {
    this.fill = 0;
    this.sum = 0;
    this.cursor = 0;
    this.buffer = new ArrayBuffer(this.frameSamples * 2);
    this.view = new DataView(this.buffer);
  }

  write(inputChannels) {
    const first = inputChannels[0];
    if (!first?.length) return;
    const channels = inputChannels.length;
    // Browser implementations can ignore channelCount=1; mix to mono.
    // All channels in one render quantum have the same number of samples.
    for (let i = 0; i < first.length; i++) {
      let sample = 0;
      for (let ch = 0; ch < channels; ch++) sample += inputChannels[ch][i] || 0;
      sample /= channels;
      let residual = 1;
      while (residual > 1e-9) {
        const amount = Math.min(residual, this.ratio - this.fill);
        this.sum += amount * sample;
        this.fill += amount;
        residual -= amount;
        if (this.fill + 1e-9 >= this.ratio) {
          this.output(this.sum / this.ratio);
          this.fill = this.sum = 0;
        }
      }
    }
  }

  output(value) {
    const clipped = Math.max(-1,Math.min(1,value));
    this.view.setInt16(this.cursor * 2,Math.round(clipped * (clipped < 0 ? 32768 : 32767)),true);
    if (++this.cursor === this.frameSamples) {
      const frame = this.buffer;
      this.cursor = 0;
      this.buffer = new ArrayBuffer(this.frameSamples * 2);
      this.view = new DataView(this.buffer);
      this.onFrame(frame);
    }
  }
}

if (typeof AudioWorkletProcessor !== 'undefined' && typeof registerProcessor === 'function') {
  class RealtimeCapture extends AudioWorkletProcessor {
    constructor() {
      super();
      this.active = false;
      this.generation = 0;
      this.resampler = new Pcm16Resampler(sampleRate,frame => this.port.postMessage({
        generation:this.generation,frame,
      },[frame]));
      this.port.onmessage = event => {
        if (event.data?.type !== 'gate' || !Number.isSafeInteger(event.data.generation)) return;
        this.active = event.data.open === true;
        this.generation = event.data.generation;
        this.resampler.reset();
      };
    }
    process(inputs) {
      if (this.active && inputs[0]?.length) this.resampler.write(inputs[0]);
      // The uninitialized (zero) output is intentional. Never monitor raw mic.
      return true;
    }
  }
  registerProcessor('fair-realtime-capture', RealtimeCapture);
}

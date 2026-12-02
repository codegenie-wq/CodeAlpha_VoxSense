class StudioRecorder extends AudioWorkletProcessor {
  constructor() {
    super()
    this.chunk = new Float32Array(4096)
    this.used = 0
    this.running = true
    this.port.onmessage = () => {
      this.flush()
      this.running = false
      this.port.postMessage(null)
    }
  }
  flush() {
    if (this.used) {
      const block = this.chunk.slice(0, this.used)
      this.port.postMessage(block, [block.buffer])
      this.used = 0
    }
  }
  process(inputs) {
    if (!this.running) return false
    const mono = inputs[0]?.[0]
    if (mono) {
      for (const sample of mono) {
        this.chunk[this.used++] = sample
        if (this.used === this.chunk.length) this.flush()
      }
    }
    return true
  }
}
registerProcessor('studio-recorder', StudioRecorder)

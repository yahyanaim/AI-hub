// A mono input at the AudioContext rate, reduced to Whisper's 16 kHz.
class MeetingSamples extends AudioWorkletProcessor {
  constructor() {
    super()
    this.block = new Float32Array(16000 * 12)
    this.used = 0
    this.sum = this.count = this.phase = 0
    this.enabled = false
    this.port.onmessage = ({ data }) => {
      this.enabled = data === 'resume'
      if (data === 'stop') {
        if (this.used) this.port.postMessage(this.block.slice(0, this.used))
        this.port.postMessage(null)
      }
    }
  }
  process(inputs) {
    if (this.enabled && inputs[0]?.[0]) {
      for (const value of inputs[0][0]) {
        this.sum += value
        this.count++
        this.phase += 16000
        if (this.phase >= sampleRate) {
          this.phase -= sampleRate
          this.block[this.used++] = this.sum / this.count
          this.sum = this.count = 0
          if (this.used === this.block.length) {
            this.port.postMessage(this.block, [this.block.buffer])
            this.block = new Float32Array(16000 * 12)
            this.used = 0
          }
        }
      }
    }
    return true
  }
}
registerProcessor('meeting-samples', MeetingSamples)
